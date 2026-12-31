import {
  experimentSamples,
  replayReading,
  type Reading,
  type FrameSamples,
} from "./robotMotion.ts";
import { viewMemory } from "./viewMemory.ts";
import { trainingBounds } from "./geometry.ts";
import { planNodeAt } from "./planNode.ts";
import { Info } from "lucide-react";
import type { experimentViews } from "../training/experimentMap.ts";
import { fulfillmentPreview } from "../training/fulfillmentDemo.ts";
import { facilityLayout } from "./facilityLayout.ts";
import { starts } from "../../domain/map/fulfillment.ts";
import { drawPlanSample } from "../training/centerPaint.ts";
import { MapGuide } from "./MapGuide.tsx";
import type { FacilitySymbol } from "./drawMapNode.ts";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Quality } from "../training/quality.ts";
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
} from "../training/playback.ts";
import { openPlan } from "./mapPlan.ts";
import { PlanNodeInspector } from "../training/PlanNodeInspector.tsx";
import type { PlanNode } from "./planNode.ts";
import { sceneFactory, trainingViewport } from "./mapViewport.ts";
import { distributionPreview } from "../training/centerDemo.ts";
import { centerCount, centerZones } from "../training/centerLayout.ts";
import {
  LivePlayback,
  livePacket,
  needsLiveDraw,
  sameScene,
  type LiveView,
} from "../training/livePlayback.ts";

import { ObserverHud } from "../training/ObserverHud.tsx";

type Source = "fulfillment" | "preview" | "live" | "replay";
type InspectionView = "graph" | "list";
export type View = "2D" | "control" | "3D" | InspectionView;
import type { MapSnapshot, FleetMetrics } from "./mapSnapshot.ts";
type Props = {
  operations?: {
    graph: ReactNode;
    list: ReactNode;
    frame: MapSnapshot;
    metrics: FleetMetrics;
    readings: Reading[];
    robot?: import("../../domain/robot/types.ts").Robot;
    slot: number;
    sidebar: import("../training/PlanControls.tsx").OperationalRail;
    confirmation: ReactNode;
    inspect(id?: number): void;
    select(slot: number): void;
  };
  experiment?: {
    name: string;
    status: string;
    views: ReturnType<typeof experimentViews>;
    clip?: Trajectory;
    maximum?: number;
    phaseKey?: string;
  };
  progress?: TrainingProgress | null;
  wantMotion?: { current: boolean };
  mapActions: ReactNode;
  training: ReactNode;
  children: ReactNode;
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

export function MapViewport({
  operations,
  experiment,
  progress,
  wantMotion,
  active,
  live,
  empty,
  runId,
  replayGeneration,
  mapActions,
  training,
  children,
  context,
}: Props) {
  const { language, theme } = useAppConfig();
  const ko = language === "ko";
  const [source, setSource] = useState<Source>(
    experiment?.clip ? "replay" : experiment || active ? "live" : "fulfillment",
  );
  const [loadedRun, setLoadedRun] = useState(runId);
  const [generation, setGeneration] = useState(0);
  const [clip, setClip] = useState<Trajectory>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  // The legacy FC-100 fixtures predate the current aisles and handoff desks.
  const has2D = experiment?.views.classic ?? source !== "fulfillment";
  const has3D = experiment?.views.spatial ?? source !== "fulfillment";
  const [spatial, setSpatial] = useState(false);
  const [inspectionView, setInspectionView] = useState<InspectionView>();
  const [control, setControl] = useState(true);
  const [layers, setLayers] = useState({
    labels: true,
    goals: true,
    trails: false,
    edges: true,
  });
  const [zoom, setZoom] = useState(100);
  const [viewNotice, setViewNotice] = useState<{
    kind: "2D" | "3D" | "device" | "empty";
  }>();
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<LiveView | null>(null);
  const [hudView, setHudView] = useState<LiveView>();
  const presented = useRef<LiveView>();
  const playback = useMemo(() => new LivePlayback(), []);
  const counts = useRef({ drawn: 0, received: 0 });
  const [hovered, setHovered] = useState<FacilitySymbol>();
  const [node, setNode] = useState<PlanNode>();
  const [localSlot, setSelected] = useState(0);
  const selected = operations ? Math.max(operations.slot, 0) : localSlot;
  const operational = useRef(operations);
  useLayoutEffect(() => {
    operational.current = operations;
  });
  const liveFrame = operations?.frame;
  const [follow, setFollow] = useState(false);
  const [cap, setCap] = useState(30);
  const [speed, setSpeed] = useState(1);
  const [overlay, setOverlay] = useState(true);
  const [clean, setClean] = useState(false);
  const [low, setLow] = useState(false);
  const [sample, setSample] = useState<TrainingFrame>();
  const [fps, setFps] = useState(0);
  const [backend, setBackend] = useState("2D");
  const display = useRef<Display>();
  const [quality, setQuality] = useState<Quality>("balanced");
  const planCanvas = useRef<HTMLCanvasElement>(null);
  const sceneHost = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const playing = source !== "live";
  const packet = useMemo(
    () =>
      playing || frozen
        ? null
        : livePacket(
            experiment?.phaseKey
              ? JSON.stringify([runId, experiment.phaseKey])
              : runId,
            progress,
            context,
            live,
          ),
    [playing, frozen, runId, experiment?.phaseKey, progress, context, live],
  );
  const shown =
    frozen ??
    (packet && hudView && sameScene(packet, hudView.packet)
      ? hudView
      : undefined);
  const current =
    liveFrame ?? (playing ? sample : (shown?.frame ?? packet?.frame));
  const facilities = current && facilityLayout(current.free);
  const slot = current?.robots[selected] ? selected : 0;
  const savedView = current && viewMemory(current.free);
  useEffect(() => {
    if (!current || !savedView) return;
    setSpatial(has3D && !!savedView.spatial);
    if (savedView.layers) setLayers(savedView.layers);
    setControl(!has2D || (savedView.control ?? true));
    if (savedView.node !== undefined) {
      const b = trainingBounds(current.free),
        id = savedView.node;
      setNode(
        planNodeAt(b, current.free, false, {
          x: (id % b.widthCells) + 0.5,
          y: b.heightCells - 0.5 - Math.floor(id / b.widthCells),
        }),
      );
    }
  }, [savedView]);
  useEffect(() => {
    if (!savedView) return;
    savedView.layers = layers;
    savedView.control = control;
  }, [layers, control, savedView]);
  useLayoutEffect(() => {
    if (!has3D && spatial) setSpatial(false);
    if (operations?.slot === -1 && follow) {
      setFollow(false);
      setLow(false);
    }
  }, [has3D, spatial, operations?.slot, follow]);
  function inspectNode(n?: PlanNode) {
    operational.current?.inspect(n?.id);
    const f =
      operational.current?.frame.free ??
      settings.current.clip?.free ??
      settings.current.packet?.frame.free;
    const v = f && viewMemory(f);
    if (v) v.node = n?.id;
    setNode(n);
  }

  function load(source: Source, generation = 0) {
    setFps(0);
    setSource(source);
    setViewNotice(undefined);
    if (source === "fulfillment") {
      setSpatial(false);
      setControl(true);
    }
    setGeneration(generation);
    setPaused(false);
    setFrozen(null);
    setHudView(undefined);
    setNode(undefined);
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
    if (active || (source !== "preview" && source !== "fulfillment"))
      load(active || experiment ? "live" : "fulfillment");
  }, [loadedRun, runId, active, source, experiment]);
  const replayRun = source === "replay" ? loadedRun : undefined;
  useEffect(() => {
    if (source === "live") return;
    if (experiment?.clip) {
      setClip(experiment.clip);
      setSample(poseAt(experiment.clip, 0));
      return;
    }
    const c = new AbortController();
    const request =
      source === "fulfillment"
        ? Promise.resolve().then(() =>
            c.signal.aborted ? undefined : fulfillmentPreview(),
          )
        : source === "preview"
          ? preview(c.signal)
          : defaultApiClient.trainingReplay(replayRun!, generation, c.signal);
    request
      .then((value) => {
        if (c.signal.aborted || !value) return;
        if (source === "fulfillment")
          setSelected(starts.findIndex((r) => r.id === "G021"));
        if (source === "preview") setSelected(centerZones[0].roller);
        setClip(value);
        setSample(poseAt(value, 0));
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [source, replayRun, generation, retry, experiment?.clip]);

  // A single presentation clock across both views. Keep per-frame motion off
  // React's render path. Never synthesize motion between disjoint packets.
  const camera = useMemo(
    () => ({
      spatial,
      ids: layers.labels,
      clean,
      low,
      quality,
      cap,
      plan: {
        ...layers,
        control,
        ko,
        dark: theme === "dark",
        clip,
        node,
      },
    }),
    [spatial, layers, clean, low, quality, cap, control, ko, theme, clip, node],
  );
  const settings = useRef({
    camera,
    liveFrame,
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
      setNode(undefined);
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
      liveFrame,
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
    liveFrame,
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
    setNode(undefined);
    if (operational.current) {
      operational.current.select(i);
      if (!track || operational.current.slot === i) {
        setFollow(false);
        setLow(false);
        return;
      }
    } else setSelected(i);
    if (track) {
      setFollow(true);
      setLow(true);
    }
  }, []);

  useEffect(() => {
    if (inspectionView) return;
    const el = planCanvas.current!;
    const host = sceneHost.current!;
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
    observer.observe(el.parentElement!);
    const plan = openPlan(
      el,
      signal,
      selectRobot,
      requestDraw,
      setZoom,
      () => {
        // A drag can schedule a frame before React commits the new HUD state.
        settings.current.follow = false;
        setFollow(false);
        setLow(false);
      },
      inspectNode,
      setHovered,
    );
    display.current = plan;
    setBackend(plan.backend);
    const viewport = trainingViewport(
      plan,
      sceneFactory(host, requestDraw, selectRobot),
      () => {
        refresh.current = true;
        requestDraw();
      },
      () => {
        if (!settings.current.camera.spatial) return;
        setSpatial(false);
        setViewNotice({ kind: "device" });
      },
    );
    function animate(time: number) {
      raf = 0;
      if (signal.aborted) return;
      if (!visible || document.hidden) {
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
      const pose =
        settings.current.liveFrame ??
        (clip ? poseAt(clip, elapsed.current) : viewNow?.frame);
      if (!pose) {
        refresh.current = false;
        return;
      }
      const { camera } = settings.current;
      const view = viewport.draw(
        camera.spatial && !!pose.robots.length,
        pose,
        pose.robots[selected] ? selected : 0,
        follow && !!pose.robots[selected] && !pose.noSelection,
        {
          ...camera,
          plan: { ...camera.plan, motion: viewNow?.packet.motion },
          moving,
          stopped: clip ? paused : !!frozen,
        },
      );
      if (display.current !== view) {
        display.current = view;
        setBackend(view.backend);
        setFps(0);
        windowStart = draws = 0;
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
      if ((moving && clip) || settings.current.liveFrame) {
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
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      inView.current = false;
      if (wantMotion) wantMotion.current = false;
      wake.current = undefined;
      lifetime.abort();
      viewport.release();
      display.current = undefined;
    };
  }, [playback, wantMotion, selectRobot, inspectionView]);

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
    selectRobot(at.slot);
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
  useEffect(() => {
    if (!viewNotice) return;
    const timeout = window.setTimeout(
      () => setViewNotice(undefined),
      viewNotice.kind === "device" ? 5000 : 2500,
    );
    return () => window.clearTimeout(timeout);
  }, [viewNotice]);
  const stopped = playing ? paused : !!frozen;
  const headings = ko
    ? ["FC-100 시연", `시연 · ${centerCount}대`, "실시간", "DEV 재생"]
    : ["FC-100 demo", `Demo · ${centerCount}`, "Live", "DEV replay"];
  const demo = source === "preview" || source === "fulfillment";
  const sourceName = demo
    ? ko
      ? "시연 · 학습 제외"
      : "Demo · excluded from training"
    : playing
      ? experiment
        ? experiment.name + " · " + experiment.status
        : "DEV · G" + generation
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
  const previousSamples = useRef<FrameSamples>();
  const samples = useMemo(
    () =>
      !operations && !clip && shownPacket && current
        ? experimentSamples(shownPacket, current.tick, previousSamples.current)
        : undefined,
    [shownPacket, current, clip, operations],
  );
  useLayoutEffect(() => {
    previousSamples.current = samples;
  }, [samples]);
  const readings = useMemo(
    () =>
      operations?.readings ??
      current?.robots.map((_, slot) => ({
        ...(clip
          ? replayReading(clip, current.tick, slot)
          : samples?.points[slot]),
        maximum: experiment?.maximum,
      })),
    [operations?.readings, current, clip, samples, experiment?.maximum],
  );
  const placeholder = (
    <div
      role={error ? "alert" : "status"}
      className="absolute inset-0 oh-placeholder flex gap-3 items-center justify-center text-center px-5"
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
    if (view === "graph" || view === "list") {
      if (!operations) return;
      setInspectionView(view);
      setViewNotice(undefined);
      setHovered(undefined);
      setFollow(false);
      setLow(false);
      if (node) inspectNode(undefined);
      return;
    }
    if (view !== "control") {
      if (view === "2D" ? !has2D : !has3D) {
        setViewNotice({ kind: view });
        return;
      }
      if (!current) {
        setViewNotice({ kind: "empty" });
        return;
      }
    }
    setInspectionView(undefined);
    setHovered(undefined);
    if (view !== "control" && node) inspectNode(undefined);
    if (view !== "3D") setControl(view === "control");
    if (savedView) savedView.spatial = view === "3D";
    setSpatial(view === "3D");
    setViewNotice(undefined);
  }
  return (
    <ObserverHud
      operations={operations}
      readings={readings}
      ko={ko}
      mapName={
        experiment?.name ??
        (source === "preview"
          ? ko
            ? "물류센터"
            : "Distribution Center"
          : source === "fulfillment"
            ? "FC-100"
            : undefined)
      }
      frame={current}
      clip={clip}
      slot={slot}
      has3D={has3D}
      mode={inspectionView ?? (spatial ? "3D" : control ? "control" : "2D")}
      plan={{
        layers,
        zoom,
        adjust: (factor) => display.current?.zoom?.(factor),
        toggle: (key) => setLayers((old) => ({ ...old, [key]: !old[key] })),
      }}
      overlay={overlay}
      toggleOverlay={() => setOverlay((v) => !v)}
      clean={clean}
      dismissNode={node ? () => inspectNode(undefined) : undefined}
      setClean={(clean) => {
        if (clean) setNode(undefined);
        setClean(clean);
      }}
      low={low && follow}
      toggleLow={() => {
        setLow(!(low && follow));
        setFollow(true);
      }}
      backend={control && !spatial ? (ko ? "2D 관제" : "2D Ops") : backend}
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
        inspectionView && operations ? (
          operations[inspectionView]
        ) : (
          <>
            <div className="amr-viewport" data-spatial={backend !== "2D"}>
              <canvas
                ref={planCanvas}
                tabIndex={
                  control && !spatial && !clean && current ? 0 : undefined
                }
                aria-description={
                  control && !spatial && !clean
                    ? ko
                      ? "Enter로 중앙 노드 선택, 방향키로 이동, Esc로 닫기"
                      : "Enter selects the centre node. Use arrows to move and Escape to close."
                    : undefined
                }
                aria-label={
                  operations
                    ? ko
                      ? "실시간 운영 맵"
                      : "Live map"
                    : ko
                      ? "AMR 시뮬레이션"
                      : "AMR simulation"
                }
              />
              <div
                ref={sceneHost}
                aria-hidden={!spatial}
                className="amr-spatial"
                role="img"
                aria-label={ko ? "3D AMR 시뮬레이션" : "3D AMR simulation"}
              />
              {current &&
                facilities &&
                (control || facilities.profile === "center") &&
                !spatial &&
                backend === "2D" &&
                !clean && (
                  <MapGuide
                    facilities={control ? facilities.legend : undefined}
                    drawSample={control ? undefined : drawPlanSample}
                    hovered={node || follow ? undefined : hovered}
                  />
                )}
              {node && current && control && !spatial && !clean && (
                <PlanNodeInspector
                  key={node.id}
                  node={node}
                  frame={current}
                  ko={ko}
                  close={() => {
                    inspectNode(undefined);
                    planCanvas.current?.focus({ preventScroll: true });
                  }}
                />
              )}
            </div>
            {operations?.confirmation}
            {!current && placeholder}
            {current && spatial && backend === "2D" && (
              <div role="status" className="oh-loading">
                {ko ? "3D 준비 중…" : "Preparing 3D…"}
              </div>
            )}
          </>
        )
      }
      notice={
        viewNotice && (
          <div role="status" className="oh-fallback">
            <Info size={16} aria-hidden="true" />
            {viewNotice.kind === "device" ? (
              <>
                {ko
                  ? "3D 환경을 열 수 없어 이전 화면을 유지합니다."
                  : "Could not open 3D. Keeping the previous view."}
                <button type="button" onClick={() => changeView("3D")}>
                  {ko ? "재시도" : "Retry"}
                </button>
              </>
            ) : viewNotice.kind === "empty" ? (
              ko ? (
                "표시할 장면이 없습니다."
              ) : (
                "No scene to display."
              )
            ) : ko ? (
              `이 맵에는 ${viewNotice.kind} 환경이 없습니다.`
            ) : (
              `This map has no ${viewNotice.kind} environment.`
            )}
            <button
              type="button"
              aria-label={ko ? "알림 닫기" : "Dismiss"}
              onClick={() => setViewNotice(undefined)}
            >
              ×
            </button>
          </div>
        )
      }
      select={selectRobot}
      toggleFollow={() => {
        if (operations?.slot === -1) {
          if (operations.frame.robots.length) selectRobot(0);
          return;
        }
        setNode(undefined);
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
      mapActions={mapActions}
      training={training}
      trainingSettings={children}
      quality={quality}
      setQuality={setQuality}
      sources={
        experiment ? (
          <strong className="mx-name">{experiment.status}</strong>
        ) : (
          <div className="oh-sources">
            {(["fulfillment", "preview", "live", "replay"] as const).map(
              (s, i) => (
                <button
                  type="button"
                  key={s}
                  title={
                    s === "fulfillment"
                      ? ko
                        ? "풀필먼트센터 100대 · R10·R11 작업자 4명 · 시연 전용"
                        : "Fulfillment center · 100 robots · 4 operators · Demo only"
                      : undefined
                  }
                  disabled={s === "replay" && replayGeneration == null}
                  aria-pressed={source === s}
                  onClick={() => {
                    if (s !== source)
                      load(s, s === "replay" ? replayGeneration! : 0);
                  }}
                >
                  {headings[i]}
                </button>
              ),
            )}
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
        )
      }
    />
  );
}
