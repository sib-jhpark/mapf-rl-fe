import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useOperations } from "../../app/providers/OperationsContext.tsx";
import { useLiveMapControl } from "../../app/providers/LiveMapControl.tsx";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { liveSource } from "./liveSource.ts";
import { floor, type Grid } from "../training/experimentMap.ts";
import { trainingBounds } from "./geometry.ts";
import { planNodeAt } from "./planNode.ts";
import { viewMemory } from "./viewMemory.ts";
import { openPlan } from "./mapPlan.ts";
import { sceneFactory, trainingViewport } from "./mapViewport.ts";
import {
  maxTrainingRobots,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import type { Display } from "../training/playback.ts";
import { NodeMoveConfirmation } from "./NodeMoveConfirmation.tsx";

export function LiveViewport({ header }: { header: ReactNode }) {
  const ops = useOperations();
  const { state } = useLiveMapControl();
  const { theme, language } = useAppConfig();
  const ko = language === "ko";
  const map = ops.snapshot!.map!;
  const robots = ops.snapshot!.robots;
  const grid = useMemo<Grid>(() => {
    const w = map.widthCells;
    return {
      name: map.mapId,
      sourceMap: liveSource(map, state?.generation ?? 0),
      rows: Array.from({ length: map.heightCells }, (_, i) =>
        map.cells
          .slice(i * w, i * w + w)
          .map((v) => (v ? "#" : "."))
          .join(""),
      ).reverse(),
      edges: ops.edgeRules,
    };
  }, [
    map.mapId,
    map.revision,
    map.contentDigestSha256,
    map.stationCatalogDigestSha256,
    map.bufferCatalogDigestSha256,
    ops.edgeRules,
    state?.generation,
  ]);
  const free = useMemo(() => floor(grid), [grid]);
  const memory = viewMemory(free)!;
  const [spatial, show3D] = useState(!!memory.spatial);
  const [edges, toggle] = useState(true);
  const [backend, display] = useState("2D");
  const [notice, fail] = useState(false);
  const [zoom, percent] = useState(100);
  const [node, inspect] = useState(memory.node ?? ops.selectedNodeId);
  const canvas = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const slot = robots.findIndex((r) => r.id === ops.selectedRobotId);
  const frame: TrainingFrame = {
    kind: "continuous",
    scene: map.mapId,
    free,
    tick: 0,
    limit: 1,
    robotIds: robots.map((r) => r.id),
    noSelection: slot < 0,
    robots: robots.map((r) => {
      const x =
          (r.pose.xMeters - map.origin.xMeters) / map.resolutionMeters - 0.5,
        y = (r.pose.yMeters - map.origin.yMeters) / map.resolutionMeters - 0.5;
      return {
        x,
        y,
        heading: 0,
        yawRadians: r.pose.yawRadians,
        goal: [x, y],
        jobs: 0,
        held:
          r.operationalState === "HELD" ||
          r.connectivity !== "CONNECTED" ||
          r.freshness !== "CURRENT" ||
          !["NORMAL", "WAIT"].includes(r.safety),
      };
    }),
  };
  const current = { frame, slot, spatial, edges, node, theme, ko, ops, memory };
  const latest = useRef(current),
    wake = useRef<() => void>(),
    view = useRef<Display>();
  useLayoutEffect(() => {
    latest.current = current;
    wake.current?.();
  });
  useEffect(() => {
    const control = new AbortController();
    let raf = 0;
    function redraw() {
      if (!raf && !control.signal.aborted)
        raf = requestAnimationFrame(() => {
          raf = 0;
          const { frame, slot, spatial, edges, node, theme, ko } =
            latest.current;
          const b = trainingBounds(frame.free);
          const selected =
            node == null
              ? undefined
              : planNodeAt(b, frame.free, false, {
                  x: (node % b.widthCells) + 0.5,
                  y: b.heightCells - 0.5 - Math.floor(node / b.widthCells),
                });
          const active = viewport.draw(
            spatial &&
              frame.robots.length > 0 &&
              frame.robots.length <= maxTrainingRobots,
            frame,
            Math.max(0, slot),
            false,
            {
              ids: true,
              clean: false,
              low: false,
              quality: "balanced",
              cap: 30,
              moving: false,
              plan: {
                control: true,
                ko,
                dark: theme === "dark",
                node: selected,
                labels: true,
                edges,
                goals: false,
                trails: false,
              },
            },
          );
          if (active !== view.current) {
            view.current = active;
            display(active.backend);
          }
        });
    }
    const select = (i: number) => {
      const { ops, frame, memory } = latest.current;
      const id = frame.robotIds?.[i];
      if (!id) return;
      memory.node = undefined;
      inspect(null);
      ops.setSelectedRobotId(id === ops.selectedRobotId ? null : id);
    };
    const plan = openPlan(
      canvas.current!,
      control.signal,
      select,
      redraw,
      percent,
      () => {},
      (n) => {
        const { ops, memory } = latest.current;
        memory.node = n?.id;
        inspect(n?.id ?? null);
        if (n) void ops.clickNode(n.id);
        else ops.setSelectedNodeId(null);
      },
      () => {},
    );
    const viewport = trainingViewport(
      plan,
      sceneFactory(host.current!, redraw, select),
      redraw,
      () => {
        fail(true);
        show3D(false);
        latest.current.memory.spatial = false;
      },
    );
    wake.current = redraw;
    redraw();
    return () => {
      control.abort();
      cancelAnimationFrame(raf);
      viewport.release();
      wake.current = undefined;
    };
  }, []);
  return (
    <section className="flex h-full flex-col overflow-hidden rounded-2xl border border-black/10 dark:border-white/10">
      <div className="mx mx-row p-2">
        {header}
        <button
          aria-pressed={!spatial}
          onClick={() => {
            memory.spatial = false;
            show3D(false);
          }}
        >
          {ko ? "2D 관제" : "2D Ops"}
        </button>
        <button
          aria-pressed={spatial}
          disabled={!robots.length || robots.length > maxTrainingRobots}
          onClick={() => {
            fail(false);
            memory.spatial = true;
            show3D(true);
          }}
        >
          3D
        </button>
        <button aria-pressed={edges} onClick={() => toggle(!edges)}>
          {ko ? "엣지" : "Edges"}
        </button>
        <button onClick={() => view.current?.zoom?.(0.8)}>−</button>
        <button onClick={() => view.current?.fit()}>
          {spatial ? backend : zoom + "%"}
        </button>
        <button onClick={() => view.current?.zoom?.(1.25)}>+</button>
        {node != null && (
          <span>
            #{node} · {ops.topology?.nodeMap.get(node)?.name}
          </span>
        )}
        {notice && (
          <span role="alert">
            {ko ? "3D 로드 실패 · 2D로 전환" : "3D unavailable"}
          </span>
        )}
      </div>
      <div className="relative flex-1 min-h-0">
        <div className="amr-viewport" data-spatial={backend !== "2D"}>
          <canvas
            aria-label={ko ? "실시간 운영 맵" : "Live map"}
            ref={canvas}
            tabIndex={0}
          />
          <div className="amr-spatial" ref={host} />
        </div>
        {node != null && ops.nodeConfirmation && (
          <div className="absolute left-3 bottom-3 max-w-sm rounded-xl bg-white dark:bg-zinc-900 p-3 shadow-lg">
            <NodeMoveConfirmation nodeId={node} />
          </div>
        )}
      </div>
    </section>
  );
}
