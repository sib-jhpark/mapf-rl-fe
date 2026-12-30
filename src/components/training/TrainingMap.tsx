import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Focus, Pause, Play, RotateCcw, ScanEye } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import {
  adaptTrajectory,
  type TrainingFrame,
  type TrainingProgress,
  type Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { defaultApiClient } from "../../services/api/client.ts";
import { inspection, nextFrameTime, poseAt, type Display } from "./playback.ts";
import { openPlan } from "./trainingPlan.ts";
import {
  LivePlayback,
  livePacket,
  needsLiveDraw,
  sameScene,
  type LiveView,
} from "./livePlayback.ts";

import { ObserverHud } from "./ObserverHud.tsx";

type Source = "preview" | "live" | "replay";
type View = "2D" | "3D";
type Props = {
  progress?: TrainingProgress | null;
  wantMotion?: { current: boolean };
  initialObserver?: boolean;
  context?: string;
  active: boolean;
  live: boolean;
  empty: string;
  runId?: string;
  replayGeneration: number | null;
};
async function preview(signal: AbortSignal) {
  const response = await fetch("/models/preview-24.json", { signal });
  if (!response.ok) throw new Error("Warehouse preview unavailable");
  return adaptTrajectory(await response.json(), "preview");
}

const toggle =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 hover:bg-white/10 aria-pressed:bg-white aria-pressed:text-slate-950 disabled:opacity-40 font-semibold";
const field =
  "rounded-lg bg-slate-800 text-cyan-200 border border-white/20 px-2 py-1.5";
const label =
  "pointer-events-none rounded-lg border border-white/15 bg-slate-950/85 px-2.5 py-1.5 text-white shadow-sm";

// Update the meter independently of the fleet list. Packet time is wall time,
// while ticks are simulated time. The meter counts actual draws, even at idle.
function LiveReadout({
  ko, counts, packetTime, skipped, stopped,
}: {
  ko: boolean;
  counts: { current: { drawn: number; received: number } };
  packetTime: string;
  skipped: number;
  stopped: boolean;
}) {
  const [rates, setRates] = useState<{ text: string }>();
  useEffect(() => {
    if (stopped) return;
    let { drawn, received } = counts.current;
    let start = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const scale = 1000 / Math.max(1, now - start);
      const totals = counts.current;
      const fps = Math.round((totals.drawn - drawn) * scale);
      const hz = ((totals.received - received) * scale).toFixed(1);
      setRates({ text: fps + " fps · " + hz + " Hz" });
      drawn = totals.drawn;
      received = totals.received;
      start = now;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counts, stopped]);
  const age = Math.max(0, Date.now() - Date.parse(packetTime));
  return (
    <span
      className="oh-meter"
      title={ko
        ? "그리기 빈도 · 위치 수신 빈도 · 표시 중인 패킷의 발행 후 경과 시간 · 장면 내 건너뛴 tick"
        : "Draws · position packets · age of displayed packet · skipped ticks in this scene"}
    >
      {stopped
        ? new Date(packetTime).toISOString().slice(11, 23) + " UTC"
        : (rates?.text || "— fps · — Hz") + " · " + (age / 1000).toFixed(1) + " s"}
      {skipped > 0 && " · ↷ " + skipped}
    </span>
  );
}

export function TrainingMap({
  progress,
  wantMotion,
  active,
  live,
  empty,
  runId,
  replayGeneration,
  initialObserver = false,
  context,
}: Props) {
  const ko = useAppConfig().language === "ko";
  const [source, setSource] = useState<Source>(active ? "live" : "preview");
  const [generation, setGeneration] = useState(0);
  const [clip, setClip] = useState<Trajectory>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [mode, setMode] = useState<View>("3D");
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<LiveView | null>(null);
  const [hudView, setHudView] = useState<LiveView>();
  const presented = useRef<LiveView>();
  const playback = useMemo(() => new LivePlayback(), []);
  const counts = useRef({ drawn: 0, received: 0 });
  const [selected, setSelected] = useState(0);
  const [follow, setFollow] = useState(false);
  const [cap, setCap] = useState(60);
  const [ids, setIds] = useState(false);
  const [clean, setClean] = useState(false);
  const [low, setLow] = useState(false);
  const [sample, setSample] = useState<TrainingFrame>();
  const [fps, setFps] = useState(0);
  const [backend, setBackend] = useState("");
  const display = useRef<Display>();
  const [observing, setObserving] = useState(initialObserver);
  // The same canvas, renderer and presentation clock move into the modal.
  // Only switching between 2D and GPU needs a fresh rendering context.
  const canvas = useMemo(() => document.createElement("canvas"), [mode]);
  const pins = useMemo(() => document.createElement("div"), [canvas]);
  const inlineHost = useRef<HTMLDivElement>(null);
  const observerHost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parent = observing ? observerHost.current : inlineHost.current;
    canvas.className = "h-full w-full block cursor-grab active:cursor-grabbing";
    canvas.setAttribute("aria-label", ko ? "AMR 시뮬레이션" : "AMR simulation");
    pins.className = "amr-pins";
    pins.setAttribute("aria-hidden", "true");
    parent!.append(canvas, pins);
    return () => {
      canvas.remove();
      pins.remove();
    };
  }, [observing, canvas, pins, ko]);
  const elapsed = useRef(0);
  const playing = source !== "live";
  const packet = useMemo(
    () => playing || frozen ? null : livePacket(runId, progress, context, live),
    [playing, frozen, runId, progress, context, live],
  );
  const shown = frozen ?? (packet && hudView && sameScene(packet, hudView.packet)
    ? hudView
    : undefined);
  const current = playing ? sample : (shown?.frame ?? packet?.frame);
  const slot = current?.robots[selected] ? selected : 0;
  const robot = current?.robots[slot];

  function load(source: Source, generation = 0) {
    setFps(0);
    setSource(source);
    setGeneration(generation);
    setPaused(false);
    setFrozen(null);
    setHudView(undefined);
    setSelected(0);
    setFollow(false);
    setLow(false);
    setClip(undefined);
    setSample(undefined);
    setError(false);
    setRetry((i) => i + 1);
    elapsed.current = 0;
  }
  useEffect(() => {
    if (source === "live") return;
    const c = new AbortController();
    const request =
      source === "preview"
        ? preview(c.signal)
        : defaultApiClient.trainingReplay(runId!, generation, c.signal);
    request
      .then((value) => {
        if (c.signal.aborted) return;
        setClip(value);
        setSample(poseAt(value, 0));
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [source, runId, generation, retry]);

  // A single presentation clock across both views. Keep per-frame motion off
  // React's render path. Never synthesize motion between disjoint packets.
  const camera = useMemo(
    () => ({
      ids: observing && ids,
      clean: observing && clean,
      low: observing && low,
    }),
    [observing, ids, clean, low],
  );
  const settings = useRef({
    camera, clip, selected, follow, paused, cap, packet, frozen, playing,
  });
  const refresh = useRef(true);
  const resumed = useRef(false);
  const wake = useRef<() => void>();
  const inView = useRef(false);
  useLayoutEffect(() => {
    const prior = settings.current;
    const previous = prior.frozen?.packet ?? prior.packet;
    const next = frozen?.packet ?? packet;
    const switched = !!previous && (!next || !sameScene(previous, next));
    if (switched) {
      // Slot numbers are scoped to a single episode, even on the same floor.
      setSelected(0);
      setFollow(false);
      setLow(false);
      setHudView(undefined);
    }
    if (prior.frozen && !frozen) resumed.current = true;
    if (!next || switched || !previous) {
      playback.reset();
      presented.current = frozen ?? undefined;
    }
    settings.current = {
      camera, clip, selected: switched ? 0 : selected, follow: !switched && follow,
      paused, cap, packet, frozen, playing,
    };
    if (wantMotion) wantMotion.current = inView.current && !playing && !frozen;
    // Incoming packets respect the same frame deadline as animation.
    if (!packet || !prior.packet || switched || prior.camera !== camera ||
        prior.selected !== selected || prior.follow !== follow || prior.cap !== cap)
      refresh.current = true;
    wake.current?.();
  }, [camera, clip, selected, follow, paused, cap, packet, frozen, playback, playing, wantMotion]);

  useEffect(() => {
    if (progress?.frame) counts.current.received++;
  }, [progress?.frame]);

  useEffect(() => {
    const el = canvas;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let visible = false,
      raf = 0,
      last = 0,
      due = 0,
      reported = 0,
      windowStart = 0,
      draws = 0;
    // A paused or sample-driven monitor sleeps until the camera, canvas or
    // data changes. An offscreen monitor never keeps the playback loop alive.
    function requestDraw() {
      if (
        !raf &&
        visible &&
        display.current &&
        !signal.aborted &&
        !document.hidden
      )
        raf = requestAnimationFrame(animate);
    }
    wake.current = requestDraw;
    function syncVisibility() {
      last = due = windowStart = draws = 0;
      inView.current = visible && !document.hidden;
      if (wantMotion) wantMotion.current = inView.current &&
        !settings.current.playing && !settings.current.frozen;
      if (!inView.current) {
        resumed.current = true;
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        refresh.current = true;
        requestDraw();
      }
    }
    document.addEventListener("visibilitychange", syncVisibility, { signal });
    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      syncVisibility();
    });
    observer.observe(el);
    const fail = () => {
      if (!signal.aborted) {
        setFailed(true);
        setMode("2D");
      }
    };
    function animate(time: number) {
      raf = 0;
      if (signal.aborted) return;
      const view = display.current;
      if (!view || !visible || document.hidden) {
        last = 0;
        return;
      }
      const { clip, packet, frozen, cap, selected, follow, paused } =
        settings.current;
      const next = nextFrameTime(time, due, cap, refresh.current);
      if (next === undefined) {
        requestDraw();
        return;
      }
      due = next;
      const delta = last ? time - last : 0;
      if (clip && !paused && last) {
        elapsed.current += Math.min(150, time - last);
        const end = clip.tickMs * clip.periodTicks;
        if (clip.kind === "preview") elapsed.current %= end;
        else if (elapsed.current >= end) {
          elapsed.current = end;
          setPaused(true);
        }
      }
      const viewNow = frozen ?? (packet
        ? playback.draw(packet, resumed.current ? Infinity : delta)
        : undefined);
      resumed.current = false;
      const moving = clip ? !paused : !!(packet && viewNow && needsLiveDraw(viewNow, packet));
      last = moving ? time : 0;
      const pose = clip ? poseAt(clip, elapsed.current) : viewNow?.frame;
      if (!pose) {
        refresh.current = false;
        return;
      }
      try {
        view.draw(
          pose,
          pose.robots[selected] ? selected : 0,
          follow,
          settings.current.camera,
        );
      } catch (e) {
        if (mode === "3D") {
          cancelAnimationFrame(raf);
          fail();
          return;
        }
        throw e;
      }
      const prior = presented.current;
      if (viewNow) {
        counts.current.drawn++;
        presented.current = viewNow;
      }
      const settled = !moving && viewNow && prior?.frame !== viewNow.frame;
      if (time - reported >= 200 || refresh.current || settled) {
        if (clip) {
          setSample((previous) => previous?.tick === pose.tick ? previous : pose);
        } else if (viewNow && !frozen && !settings.current.camera.clean) {
          setHudView((previous) => previous?.frame === viewNow.frame &&
            previous.packet === viewNow.packet ? previous : viewNow);
        }
        reported = time;
      }
      refresh.current = false;
      if (moving) requestDraw();
      if (moving && clip) {
        if (!windowStart) {
          windowStart = time;
          draws = 0;
        } else if (time - windowStart >= 1000) {
          setFps(Math.round((1000 * (draws + 1)) / (time - windowStart)));
          windowStart = time;
          draws = 0;
        } else draws++;
      } else {
        draws = 0;
        windowStart = 0;
      }
    }
    async function open() {
      setBackend("");
      setFps(0);
      const module =
        mode === "3D" ? await import("./trainingScene.ts") : undefined;
      if (signal.aborted) return;
      const view = module
        ? await module.openTrainingScene(
            el,
            signal,
            fail,
            requestDraw,
            pins,
            (i, track) => {
              setSelected(i);
              if (track) setFollow(true);
            },
          )
        : openPlan(el, signal, setSelected, requestDraw);
      if (!view || signal.aborted) return;
      display.current = view;
      setBackend(view.backend);
      refresh.current = true;
      requestDraw();
    }
    void open().catch(fail);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      inView.current = false;
      if (wantMotion) wantMotion.current = false;
      wake.current = undefined;
      lifetime.abort();
      display.current = undefined;
    };
  }, [mode, canvas, pins, playback, wantMotion]);

  function seek(tick: number) {
    if (!clip) return;
    elapsed.current = tick * clip.tickMs;
    setSample(poseAt(clip, elapsed.current));
    refresh.current = true;
    wake.current?.();
  }
  function jump(kind: number) {
    if (!clip) return;
    const at = inspection(clip, kind);
    if (!at) return;
    seek(at.tick);
    setSelected(at.slot);
    setFollow(true);
    setPaused(false);
    display.current?.fit();
  }
  function pause() {
    if (!playing) {
      if (frozen) {
        setFrozen(null);
        setHudView(undefined);
      } else if (presented.current) {
        setFrozen(presented.current);
      }
      return;
    }
    if (paused && clip && elapsed.current >= clip.periodTicks * clip.tickMs)
      seek(0);
    setPaused(!paused);
    refresh.current = true;
  }
  const stopped = playing ? paused : !!frozen;
  const headings = ko
    ? ["24대 시연", "실시간", "DEV 재생"]
    : ["24 AMR demo", "Live", "DEV replay"];
  const loads = ko
    ? ["빈 차", "대차", "이동식 랙", "팔레트", "상자"]
    : ["Empty", "Cart", "Mobile rack", "Pallet", "Carton"];
  const cargo = current?.cargo?.find((p) => p[5] === slot);
  const carrying = current?.cartons?.includes(slot) ? 4 : (cargo?.[0] ?? 0);
  const transfer = current?.conveyors?.find((s) => s.slot === slot);
  let status = loads[carrying];
  if (transfer) {
    const t = transfer.elapsed!;
    const phase =
      t < 0
        ? 0
        : t < 5
          ? 1
          : t < 9
            ? 2
            : t < 15
              ? 3
              : t < 19
                ? 4
                : t < 24
                  ? 5
                  : 6;
    const steps = ko
      ? [
          "상자 진입",
          "집게 하강",
          "흡착 · 상승",
          "이송",
          "하강",
          "흡착 해제",
          "상자 출하",
        ]
      : [
          "Infeed",
          "Reach",
          "Grip & lift",
          "Transfer",
          "Lower",
          "Release",
          "Outfeed",
        ];
    status =
      (transfer.pick ? (ko ? "상차" : "Pick") : ko ? "하차" : "Place") +
      " · " +
      steps[phase];
  }
  const demo = source === "preview";
  const sourceName = demo
    ? ko
      ? "시연 · 학습 제외"
      : "Demo · excluded from training"
    : playing
      ? "DEV · G" + generation
      : frozen
        ? ko
          ? "고정 화면"
          : "Frozen"
        : live
          ? ko
            ? "실시간 표본"
            : "Live sample"
          : ko
            ? "마지막 표본"
            : "Last sample";
  const shownPacket = shown?.packet ?? packet;
  const meter = !playing && shownPacket?.updatedAt ? (
    <LiveReadout
      ko={ko}
      counts={counts}
      packetTime={shownPacket.updatedAt}
      skipped={shown?.skipped ?? 0}
      stopped={!!frozen}
    />
  ) : null;
  const placeholder = (
    <div className="absolute inset-0 bg-[#101923] flex gap-3 items-center justify-center text-center px-5 text-slate-300">
      {error ? (
        <>
          {ko ? "기록을 불러올 수 없습니다." : "Recording unavailable."}
          <button
            type="button"
            className={toggle}
            onClick={() => load(source, generation)}
          >
            {ko ? "재시도" : "Retry"}
          </button>
        </>
      ) : !playing && !current ? (
        empty
      ) : ko ? (
        "장면 준비 중…"
      ) : (
        "Preparing scene…"
      )}
    </div>
  );
  function rate() {
    setCap(cap === 60 ? 30 : 60);
    setFps(0);
  }
  function changeView(view: View) {
    setMode(view);
    setFailed(false);
  }
  return (
    <div className="min-w-0 rounded-2xl bg-[#101923] text-slate-100 text-xs overflow-hidden tabular-nums">
      {observing && (
        <ObserverHud
          ko={ko}
          frame={current}
          clip={clip}
          slot={slot}
          mode={mode}
          ids={ids}
          toggleIds={() => setIds((v) => !v)}
          clean={clean}
          setClean={setClean}
          low={low && follow}
          toggleLow={() => {
            setLow(!(low && follow));
            setFollow(true);
            display.current?.fit();
          }}
          backend={backend}
          cap={cap}
          fps={fps}
          stopped={stopped}
          follow={follow}
          source={sourceName}
          detail={
            status + (cargo ? " · " + Math.round(cargo[4] * 110) + " mm" : "")
          }
          context={!playing ? (shownPacket?.context ?? context) : sourceName}
          meter={meter}
          surface={
            <>
              <div ref={observerHost} className="amr-viewport" />
              {(!current || !backend) && placeholder}
              {failed && (
                <div
                  role="alert"
                  className="absolute bottom-2 left-3 bg-slate-950 px-2 py-1 text-amber-200"
                >
                  {ko
                    ? "3D 초기화 실패 · 2D 사용 중"
                    : "3D unavailable · using 2D"}
                </div>
              )}
            </>
          }
          select={(i) => {
            setSelected(i);
            setFollow(true);
          }}
          toggleFollow={() => {
            setFollow(!follow);
            setLow(false);
          }}
          jump={jump}
          seek={(t) => {
            setPaused(true);
            seek(t);
          }}
          pause={pause}
          fit={() => display.current?.fit()}
          view={changeView}
          rate={rate}
          close={() => {
            setObserving(false);
            setClean(false);
            setLow(false);
          }}
        />
      )}
      <div className="flex justify-between items-center gap-2 p-2 flex-wrap border-b border-white/10">
        <div className="flex flex-wrap gap-0.5">
          {(["preview", "live", "replay"] as const).map((s, i) => (
            <button
              type="button"
              key={s}
              disabled={s === "replay" && replayGeneration == null}
              className={toggle}
              aria-pressed={source === s}
              onClick={() => {
                if (s !== source)
                  load(s, s === "replay" ? replayGeneration! : 0);
              }}
            >
              {headings[i]}
            </button>
          ))}
          {source === "replay" && (
            <select
              className={field}
              aria-label={ko ? "재생 세대" : "Replay generation"}
              value={generation}
              onChange={(e) => load(source, Number(e.target.value))}
            >
              {Array.from({ length: (replayGeneration ?? 0) + 1 }, (_, i) => (
                <option value={i} key={i}>
                  {i === 0
                    ? ko
                      ? "초기 정책"
                      : "Initial policy"
                    : ko
                      ? i + "세대 후보"
                      : "Candidate " + i}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={
              toggle + " bg-cyan-400/10 text-cyan-200 border border-cyan-300/30"
            }
            aria-haspopup="dialog"
            onClick={() => setObserving(true)}
          >
            <ScanEye size={16} />
            {ko ? "관전 HUD" : "Observer HUD"}
          </button>
          <button
            type="button"
            className={toggle + " text-cyan-200"}
            onClick={rate}
            title={ko ? "목표 프레임 전환" : "Switch target frame rate"}
          >
            {cap} FPS
          </button>
          {(["2D", "3D"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={toggle}
              onClick={() => changeView(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      {failed && (
        <p role="alert" className="text-amber-200 p-3">
          {ko
            ? "3D를 사용할 수 없어 2D로 전환했습니다."
            : "3D unavailable. Showing 2D."}
        </p>
      )}
      <div className="relative h-[clamp(355px,54vh,660px)]">
        <div className="h-full w-full" ref={inlineHost} />
        {!current || !backend ? (
          placeholder
        ) : (
          <>
            <div className="absolute top-3 left-3 flex flex-wrap gap-1">
              <span className={label}>
                {sourceName}{frozen?.packet.context ? " · " + frozen.packet.context : ""}
              </span>
              <span className={label}>
                {backend}
                {playing && !paused && fps > 0 ? " · " + fps + " fps" : ""}
              </span>
            </div>
            <button
              type="button"
              className="absolute right-3 top-3 rounded-lg border border-white/15 bg-slate-950/85 p-2"
              aria-label={ko ? "시점 초기화" : "Reset view"}
              onClick={() => display.current?.fit()}
            >
              <RotateCcw size={15} />
            </button>
            {!observing && meter}
            {demo && (
              <div className="absolute bottom-3 left-3">
                <span className={label}>
                  AMR {String(slot + 1).padStart(2, "0")} · {status}
                  {cargo ? " · " + Math.round(cargo[4] * 110) + " mm" : ""}
                </span>
              </div>
            )}
          </>
        )}
      </div>
      {current && robot && (
        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="flex gap-3 items-center">
            <button
              type="button"
              className="p-2.5 rounded-full bg-white text-slate-900 hover:bg-cyan-200"
              aria-label={
                stopped
                  ? ko
                    ? "화면 재생"
                    : "Resume view"
                  : ko
                    ? "화면 일시정지"
                    : "Pause view"
              }
              onClick={pause}
            >
              {stopped ? <Play size={14} /> : <Pause size={14} />}
            </button>
            {playing ? (
              <input
                type="range"
                className="min-w-0 flex-1 accent-cyan-300"
                min={0}
                max={current.limit}
                step={0.1}
                aria-label={ko ? "재생 시점" : "Timeline"}
                value={current.tick}
                onChange={(e) => {
                  setPaused(true);
                  seek(Number(e.target.value));
                }}
              />
            ) : (
              <span className="flex-1 break-all">
                {current.kind} · {current.scene}
              </span>
            )}
            <span className="font-mono text-slate-300">
              {(current.tick / 10).toFixed(1)} / {current.limit / 10} s
            </span>
          </div>
          {demo && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {loads.slice(1).map((name, i) => (
                <button
                  type="button"
                  key={name}
                  onClick={() => jump(i + 1)}
                  className={toggle + " border border-white/15"}
                >
                  <span
                    className={
                      [
                        "text-cyan-300",
                        "text-violet-300",
                        "text-amber-300",
                        "text-orange-300",
                      ][i]
                    }
                  >
                    ◆
                  </span>
                  {i === 3
                    ? ko
                      ? "상자 픽앤플레이스"
                      : "Carton pick & place"
                    : name}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-x-3 gap-y-2 flex-wrap text-slate-300">
            <label className="flex gap-2 items-center">
              {ko
                ? "로봇 " + current.robots.length + "대"
                : current.robots.length + " robots"}
              <select
                className={field}
                value={slot}
                onChange={(e) => setSelected(Number(e.target.value))}
              >
                {current.robots.map((r, i) => (
                  <option key={i} value={i}>
                    #{i + 1}
                    {r.held ? " !" : ""}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={toggle + " bg-white/10"}
              aria-pressed={follow}
              onClick={() => setFollow(!follow)}
            >
              <Focus size={14} />
              {follow
                ? ko
                  ? "전체 지도"
                  : "Full map"
                : ko
                  ? "선택 로봇 확대"
                  : "Follow robot"}
            </button>
            <span>
              ({robot.x.toFixed(2)}, {robot.y.toFixed(2)}) m ·{" "}
              {["N", "E", "S", "W"][robot.heading]}
            </span>
            <span className="text-violet-200">
              ◎ {ko ? "목표" : "Goal"} ({robot.goal.join(", ")})
            </span>
            {!demo && (
              <>
                <span>
                  {ko ? "완료" : "Jobs"} {robot.jobs}
                </span>
                <span className="text-orange-200">
                  ! {ko ? "지원 대기" : "Held"}{" "}
                  {current.robots.filter((r) => r.held).length}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
