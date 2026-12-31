import { fleetSamples, type Reading } from "./robotMotion.ts";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import type { RasterMap } from "../../domain/map/types.ts";
import type { Order } from "../../domain/order/types.ts";
import type { Robot } from "../../domain/robot/types.ts";
import type { Grid } from "../training/experimentMap.ts";
import type { Edge } from "./edges.ts";
import { liveSource } from "./liveSource.ts";
import { isTerminalOrder } from "./mapRobotDisplay.ts";

export type RobotFrame = TrainingFrame["robots"][number];
export type TaskState = Pick<RobotFrame, "goal" | "jobs">;
export type MapSnapshot = TrainingFrame;

export function liveGrid(
  map: RasterMap,
  generation: number,
  edges?: Edge[],
  catalogRows?: string[],
): Grid {
  const width = map.widthCells;
  // Keep facility symbols only if they match the authoritative live raster.
  const matches =
    catalogRows?.length === map.heightCells &&
    catalogRows.every((row, i) => {
      if (row.length !== width) return false;
      const offset = (map.heightCells - 1 - i) * width;
      for (let x = 0; x < width; x++) {
        if ("#RMH".includes(row[x]) !== !!map.cells[offset + x]) return false;
      }
      return true;
    });
  return {
    name: map.mapId,
    sourceMap: liveSource(map, generation),
    edges,
    rows: matches
      ? catalogRows
      : Array.from({ length: map.heightCells }, (_, i) =>
          map.cells
            .slice(i * width, i * width + width)
            .map((v) => (v ? "#" : "."))
            .join(""),
        ).reverse(),
  };
}

// Index assignments once per snapshot. A stale order on the previous map
// must never put a target marker on the new floor.
export function liveFrame(
  map: RasterMap,
  free: MapSnapshot["free"],
  robots: Robot[],
  orders: Order[],
  slot: number,
): MapSnapshot {
  const byRobot = new Map<string, TaskState>();
  const active = new Map(robots.map((r) => [r.id, r.currentOrderId]));
  for (const o of orders) {
    if (
      (o.mapId !== undefined && o.mapId !== map.mapId) ||
      (o.mapRevision !== undefined && o.mapRevision !== map.revision) ||
      isTerminalOrder(o)
    )
      continue;
    for (const a of o.assignments) {
      const current = active.get(a.robotId);
      if (current ? current !== o.id : byRobot.has(a.robotId)) continue;
      byRobot.set(a.robotId, { goal: [a.goalColumn, a.goalRow], jobs: 0 });
    }
  }
  return {
    kind: "continuous",
    scene: map.mapId,
    free,
    tick: 0,
    limit: 1,
    robotIds: robots.map((r) => r.id),
    noSelection: slot < 0,
    robots: robots.map((r): RobotFrame => {
      const x =
        (r.pose.xMeters - map.origin.xMeters) / map.resolutionMeters - 0.5;
      const y =
        (r.pose.yMeters - map.origin.yMeters) / map.resolutionMeters - 0.5;
      const yawRadians = r.pose.yawRadians;
      return {
        robotModel: r.robotModel ?? "lift",
        x,
        y,
        yawRadians,
        heading: ((1 - Math.round(((yawRadians ?? 0) * 2) / Math.PI) + 4) %
          4) as RobotFrame["heading"],
        ...(byRobot.get(r.id) ?? { goal: [x, y] as [number, number], jobs: 0 }),
        held:
          r.operationalState === "HELD" ||
          r.connectivity !== "CONNECTED" ||
          r.freshness !== "CURRENT" ||
          !["NORMAL", "WAIT"].includes(r.safety),
      };
    }),
  };
}

export type FleetMetrics = {
  total: number;
  working: number;
  moving?: number;
  charging: number;
  held: number;
  completed: number;
};

export function liveMetrics(
  map: RasterMap,
  robots: Robot[],
  orders: Order[],
  previous?: Robot[] | ReadonlyMap<string, Reading>,
): FleetMetrics {
  const samples = Array.isArray(previous)
    ? fleetSamples(robots, fleetSamples(previous))
    : previous;
  let moving = 0,
    observed = 0,
    working = 0,
    charging = 0,
    held = 0;
  for (const r of robots) {
    if (r.operationalState === "EXECUTING") working++;
    if (r.operationalState === "CHARGING") charging++;
    if (r.operationalState === "HELD" || r.operationalState === "STOPPED")
      held++;
    const speed = samples?.get(r.id)?.speed;
    if (speed === undefined) continue;
    observed++;
    if (speed > 0.01) moving++;
  }
  const completed = orders.filter(
    (o) =>
      o.state === "Completed" &&
      (o.mapId === undefined || o.mapId === map.mapId) &&
      (o.mapRevision === undefined || o.mapRevision === map.revision),
  ).length;
  return {
    total: robots.length,
    working,
    charging,
    held,
    moving: observed === robots.length ? moving : undefined,
    completed,
  };
}
