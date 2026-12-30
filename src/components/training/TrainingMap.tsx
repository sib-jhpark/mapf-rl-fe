import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Quality } from "./quality.ts";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import {
  adaptTrajectory,
  type TrainingFrame,
  type TrainingProgress,
  type Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { defaultApiClient } from "../../services/api/client.ts";
import {
  advanceReplay,
  inspection,
  nextFrameTime,
  poseAt,
  type Display,
} from "./playback.ts";
import { openPlan } from "./trainingPlan.ts";
import { distributionPreview } from "./centerDemo.ts";
import { centerCount, centerZones } from "./centerLayout.ts";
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
  training: ReactNode;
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
  return distributionPreview(adaptTrajectory(await response.json(), "preview"));
}

export function TrainingMap({
  progress,
  wantMotion,
  active,
  live,
  empty,
  runId,
  replayGeneration,
  training,
  context,
}: Props) {
  const ko = useAppConfig().language === "ko";
  const [source, setSource] = useState<Source>(active ? "live" : "preview");
  const [loadedRun, setLoadedRun] = useState(runId);
  const [generation, setGeneration] = useState(0);
  const [clip, setClip] = useState<Trajectory>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [renderer, setRenderer] = useState<View | "WebGL 2">("3D");
  const mode = renderer === "2D" ? "2D" : "3D";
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
  const [speed, setSpeed] = useState(1);
  const [ids, setIds] = useState(false);
  const [clean, setClean] = useState(false);
  const [low, setLow] = useState(false);
  const [sample, setSample] = useState<TrainingFrame>();
  const [fps, setFps] = useState(0);
  const [backend, setBackend] = useState("");
  const display = useRef<Display>();
  const [quality, setQuality] = useState<Quality>("auto");
  // A canvas bound to a lost WebGPU device cannot acquire a WebGL context.
  const canvas = useMemo(() => document.createElement("canvas"), [renderer]);
  const pins = useMemo(() => document.createElement("div"), [canvas]);
  const observerHost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parent = observerHost.current;
    canvas.className =
      "h-full w-full block " +
      (mode === "3D"
        ? "cursor-grab active:cursor-grabbing"
        : "cursor-crosshair");
    canvas.setAttribute("aria-label", ko ? "AMR 시뮬레이션" : "AMR simulation");
    pins.className = "amr-pins";
    pins.setAttribute("aria-hidden", "true");
    parent!.append(canvas, pins);
    return () => {
      canvas.remove();
      pins.remove();
    };
  }, [canvas, pins, ko, mode]);
  const elapsed = useRef(0);
  const playing = source !== "live";
  const packet = useMemo(
    () =>
      playing || frozen ? null : livePacket(runId, progress, context, live),
    [playing, frozen, runId, progress, context, live],
  );
  const shown =
    frozen ??
    (packet && hudView && sameScene(packet, hudView.packet)
      ? hudView
      : undefined);
  const current = playing ? sample : (shown?.frame ?? packet?.frame);
  const slot = current?.robots[selected] ? selected : 0;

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
  // Run identity scopes the recording and live cursor, not the graphics
  // device. Keep the canvas, quality, frame limit and HUD across runs.
  useLayoutEffect(() => {
    if (loadedRun === runId) return;
    setLoadedRun(runId);
    if (active || source !== "preview") load(active ? "live" : "preview");
  }, [loadedRun, runId, active, source]);
  const replayRun = source === "replay" ? loadedRun : undefined;
  useEffect(() => {
    if (source === "live") return;
    const c = new AbortController();
    const request =
      source === "preview"
        ? preview(c.signal)
        : defaultApiClient.trainingReplay(replayRun!, generation, c.signal);
    request
      .then((value) => {
        if (c.signal.aborted) return;
        if (source === "preview") setSelected(centerZones[0].roller);
        setClip(value);
        setSample(poseAt(value, 0));
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [source, replayRun, generation, retry]);

  // A single presentation clock across both views. Keep per-frame motion off
  // React's render path. Never synthesize motion between disjoint packets.
  const camera = useMemo(
    () => ({ ids, clean, low, quality, cap }),
    [ids, clean, low, quality, cap],
  );
  const settings = useRef({
    camera,
    clip,
    speed,
    selected,
    follow,
    paused,
    cap,
    packet,
    frozen,
    playing,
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
      camera,
      clip,
      speed,
      selected: switched ? 0 : selected,
      follow: !switched && follow,
      paused,
      cap,
      packet,
      frozen,
      playing,
    };
    if (wantMotion) wantMotion.current = inView.current && !playing && !frozen;
    // Incoming packets respect the same frame deadline as animation.
    if (
      !packet ||
      !prior.packet ||
      switched ||
      prior.camera !== camera ||
      prior.selected !== selected ||
      prior.follow !== follow ||
      prior.cap !== cap
    )
      refresh.current = true;
    wake.current?.();
  }, [
    camera,
    clip,
    speed,
    selected,
    follow,
    paused,
    cap,
    packet,
    frozen,
    playback,
    playing,
    wantMotion,
  ]);

  useEffect(() => {
    if (progress?.frame) counts.current.received++;
  }, [progress?.frame]);

  const selectRobot = useCallback((i: number, track = true) => {
    setSelected(i);
    if (track) {
      setFollow(true);
      setLow(true);
    }
  }, []);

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
      if (wantMotion)
        wantMotion.current =
          inView.current &&
          !settings.current.playing &&
          !settings.current.frozen;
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
      if (signal.aborted) return;
      cancelAnimationFrame(raf);
      if (renderer === "3D" && display.current?.backend === "WebGPU") {
        setRenderer("WebGL 2");
        return;
      }
      setFailed(true);
      setRenderer("2D");
    };
    function animate(time: number) {
      raf = 0;
      if (signal.aborted) return;
      const view = display.current;
      if (!view || !visible || document.hidden) {
        last = 0;
        return;
      }
      const { clip, packet, frozen, cap, selected, follow, paused, speed } =
        settings.current;
      const next = nextFrameTime(time, due, cap, refresh.current);
      if (next === undefined) {
        requestDraw();
        return;
      }
      due = next;
      const delta = last ? time - last : 0;
      if (clip && !paused && last) {
        // Hidden tabs clear 'last'. A dropped visible frame should not
        // turn 1x playback into slow motion.
        elapsed.current = advanceReplay(clip, elapsed.current, delta, speed);
        if (elapsed.current >= clip.tickMs * clip.periodTicks) {
          setPaused(true);
        }
      }
      const viewNow =
        frozen ??
        (packet
          ? playback.draw(packet, resumed.current ? Infinity : delta)
          : undefined);
      resumed.current = false;
      const moving = clip
        ? !paused
        : !!(packet && viewNow && needsLiveDraw(viewNow, packet));
      last = moving ? time : 0;
      const pose = clip ? poseAt(clip, elapsed.current) : viewNow?.frame;
      if (!pose) {
        refresh.current = false;
        return;
      }
      try {
        view.draw(pose, pose.robots[selected] ? selected : 0, follow, {
          ...settings.current.camera,
          moving,
          stopped: clip ? paused : !!frozen,
        });
      } catch (e) {
        if (mode === "3D") {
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
          setSample((previous) =>
            previous?.tick === pose.tick ? previous : pose,
          );
        } else if (viewNow && !frozen && !settings.current.camera.clean) {
          setHudView((previous) =>
            previous?.frame === viewNow.frame &&
            previous.packet === viewNow.packet
              ? previous
              : viewNow,
          );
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
          setFps(Math.round((10000 * (draws + 1)) / (time - windowStart)) / 10);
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
            selectRobot,
            renderer === "WebGL 2",
          )
        : openPlan(el, signal, selectRobot, requestDraw);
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
  }, [mode, renderer, canvas, pins, playback, wantMotion, selectRobot]);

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
    setLow(true);
    setPaused(false);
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
    ? [`물류센터 시연 · ${centerCount}대`, "실시간", "DEV 재생"]
    : [`${centerCount} AMR demo`, "Live", "DEV replay"];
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
  const placeholder = (
    <div
      role={error ? "alert" : "status"}
      className="absolute inset-0 bg-[#393935] flex gap-3 items-center justify-center text-center px-5 text-stone-200"
    >
      {error ? (
        <>
          {ko ? "기록을 불러올 수 없습니다." : "Recording unavailable."}
          <button
            type="button"
            className="oh-retry"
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
    if (view !== mode) setRenderer(view);
    setFailed(false);
  }
  return (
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
      }}
      backend={backend}
      cap={cap}
      transport={{
        stopped,
        fps,
        speed,
        setSpeed,
        pause,
        seek(tick) {
          setPaused(true);
          seek(tick);
        },
        live:
          !playing && shownPacket?.updatedAt
            ? {
                counts,
                packetTime: shownPacket.updatedAt,
                skipped: shown?.skipped ?? 0,
              }
            : undefined,
      }}
      follow={follow}
      source={sourceName}
      context={!playing ? (shownPacket?.context ?? context) : sourceName}
      surface={
        <>
          <div ref={observerHost} className="amr-viewport" />
          {(!current || !backend) && placeholder}
        </>
      }
      notice={
        failed && (
          <div role="alert" className="oh-fallback">
            {ko
              ? "3D를 열 수 없어 2D로 전환했습니다."
              : "3D unavailable. Using 2D."}
            <button type="button" onClick={() => changeView("3D")}>
              {ko ? "재시도" : "Retry"}
            </button>
            <button
              type="button"
              aria-label={ko ? "알림 닫기" : "Dismiss"}
              onClick={() => setFailed(false)}
            >
              ×
            </button>
          </div>
        )
      }
      select={selectRobot}
      toggleFollow={() => {
        setFollow(!follow);
        setLow(!follow);
      }}
      jump={jump}
      fit={() => {
        setFollow(false);
        setLow(false);
        if (!follow) display.current?.fit();
      }}
      reset={() => display.current?.fit()}
      view={changeView}
      rate={rate}
      training={training}
      quality={quality}
      setQuality={setQuality}
      sources={
        <div className="oh-sources">
          {(["preview", "live", "replay"] as const).map((s, i) => (
            <button
              type="button"
              key={s}
              disabled={s === "replay" && replayGeneration == null}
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
              className="oh-generation"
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
      }
    />
  );
}
