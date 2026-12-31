import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { starts, type Robot } from "../../domain/map/fulfillment.ts";
import { isFulfillmentClip, isFulfillmentFrame } from "./fulfillmentDemo.ts";
import { chargers } from "./centerLayout.ts";
import { labYaw } from "../map/geometry.ts";
import {
  centerDeliveries,
  isCenter,
  isCenterFrame,
  type Handling,
} from "./centerDemo.ts";

export interface ObserverRow {
  robotModel?: import("../../domain/robot/types.ts").RobotModel;
  motion?: import("../map/robotMotion.ts").Reading;
  slot: number;
  jobs: number;
  kind: 0 | 1 | 2 | 3 | 4;
  vehicle?: Robot;
  equipment?: Handling;
  charger?: string;
  phase:
    | "empty"
    | "engage"
    | "lift"
    | "carry"
    | "pick"
    | "place"
    | "charge"
    | "held"
    | "active";
  yaw: number;
}

// A recorded interval uses simulation time regardless of playback speed.
export function replaySpeed(clip: Trajectory, tick: number, slot: number) {
  const i = Math.floor(tick);
  if (i < 0 || i >= clip.periodTicks) return;
  const a = clip.frames[i]?.[slot];
  const b = clip.frames[(i + 1) % clip.frames.length]?.[slot];
  if (!a || !b) return;
  return (Math.hypot(a[0] - b[0], a[1] - b[1]) * 1000) / clip.tickMs;
}

// Index a single preview loop. The final cargo sample preserves cargo identity
// across the seam, whereas the first sample can reorder identical units.
export function deliverySchedule(c: Trajectory): number[][] {
  const ticks = c.frames[0].map((): number[] => []);
  if (c.kind !== "preview") return ticks;
  const cargo = c.cargoFrames ?? [];
  for (let t = 1; t < cargo.length; t++) {
    cargo[t].forEach((pose, i) => {
      const owner = cargo[t - 1][i][5];
      if (owner >= 0 && pose[5] === -1) ticks[owner].push(t % c.periodTicks);
    });
  }
  for (const { slot, place } of c.transfers ?? []) {
    // The discharge head releases the carton on the belt 19 ticks after arrival.
    ticks[slot].push((place + 19) % c.periodTicks);
  }
  if (isFulfillmentClip(c))
    c.visits.forEach((visits, i) => {
      for (const v of visits) if (v.action === "place") ticks[i].push(v.end);
    });
  if (isCenter(c)) centerDeliveries(ticks);
  for (const row of ticks) row.sort((a, b) => a - b);
  return ticks;
}

export function observerStats(
  frame: TrainingFrame,
  schedule?: number[][],
): ObserverRow[] {
  const preview = frame.kind === "preview";
  const rows = frame.robots.map(
    (robot, slot): ObserverRow => ({
      slot,
      ...(robot.robotModel && { robotModel: robot.robotModel }),
      jobs: preview
        ? (schedule?.[slot]?.reduce(
            (n, tick) => n + Number(tick <= frame.tick),
            0,
          ) ?? 0)
        : robot.jobs,
      kind: 0,
      phase: robot.held ? "held" : preview ? "empty" : "active",
      yaw: robot.yawRadians ?? labYaw(robot.heading),
    }),
  );
  if (!preview) return rows;

  for (const [kind, , , , lift, owner, extension] of frame.cargo ?? []) {
    if (owner < 0 || (kind !== 1 && kind !== 2 && kind !== 3)) continue;
    const row = rows[owner];
    row.kind = kind;
    row.phase =
      lift === 1 ? "carry" : lift > 0 || extension > 0 ? "lift" : "engage";
  }
  for (const slot of frame.cartons ?? []) {
    rows[slot].kind = 4;
    rows[slot].phase = "carry";
  }
  for (const { slot, elapsed, pick } of frame.conveyors ?? []) {
    if (
      slot === undefined ||
      elapsed === undefined ||
      elapsed < 0 ||
      elapsed > 24
    )
      continue;
    rows[slot].kind = 4;
    rows[slot].phase = pick ? "pick" : "place";
  }
  if (isFulfillmentFrame(frame)) {
    for (const row of rows) {
      row.vehicle = starts[row.slot];
      const service = frame.services[row.slot];
      if (!service || service.action === "wait") continue;
      row.phase = service.action;
      if (service.action === "charge") row.charger = service.name;
      else
        row.kind =
          row.vehicle.type === "G" ? 4 : row.vehicle.type === "M" ? 2 : 3;
    }
    return rows;
  }
  const center = isCenterFrame(frame) ? frame : undefined;
  for (const row of rows) {
    const unit = center?.handling[row.slot];
    if (unit) {
      row.equipment = unit;
      row.phase = unit.phase;
      if (unit.loaded || unit.phase === "pick" || unit.phase === "place")
        row.kind = 4;
    }
    const dock = center?.dockSlots.indexOf(row.slot) ?? -1;
    if (dock >= 0) {
      row.charger = chargers[dock].id;
      row.phase = "charge";
    }
    if (frame.robots[row.slot].held) row.phase = "held";
  }
  return rows;
}
