import type { Robot } from "../../domain/robot/types.ts";
import type { Trajectory } from "../../contracts/adapters/localTraining.ts";
import type { LivePacket } from "../training/livePlayback.ts";
import { replaySpeed } from "../training/observerStats.ts";

export type Reading = {
  speed?: number;
  acceleration?: number;
  maximum?: number;
};
type Sample = Reading & { x: number; y: number; ms: number; interval?: number };

// Speed is measured at the midpoint of each interval, including irregular reports.
function measure(x: number, y: number, ms: number, last?: Sample): Sample {
  if (last && ms === last.ms && x === last.x && y === last.y) return last;
  const point = { x, y, ms };
  if (!last || ms <= last.ms) return point;
  const interval = (ms - last.ms) / 1000;
  const speed = Math.hypot(x - last.x, y - last.y) / interval;
  const acceleration =
    last.speed !== undefined && last.interval
      ? (2 * (speed - last.speed)) / (interval + last.interval)
      : undefined;
  return { ...point, interval, speed, acceleration };
}

type LiveSample = Sample & Pick<Robot, "sessionEpoch" | "simulatorBootId">;
export function fleetSamples(
  robots: Robot[],
  previous?: Map<string, LiveSample>,
) {
  const next = new Map<string, LiveSample>();
  for (const robot of robots) {
    const { id, pose, simulationTimeMs, sessionEpoch, simulatorBootId } = robot;
    if (robot.connectivity !== "CONNECTED" || robot.freshness !== "CURRENT")
      continue;
    const prior = previous?.get(id);
    const last =
      prior &&
      prior.sessionEpoch === sessionEpoch &&
      prior.simulatorBootId === simulatorBootId
        ? prior
        : undefined;
    next.set(id, {
      ...measure(pose.xMeters, pose.yMeters, simulationTimeMs, last),
      sessionEpoch,
      simulatorBootId,
    });
  }
  return next;
}

export type FrameSamples = { key: string; points: Sample[] };
export function experimentSamples(
  packet: LivePacket,
  tick: number,
  previous?: FrameSamples,
): FrameSamples {
  const { key, frame, motion } = packet;
  const before = previous?.key === key ? previous.points : undefined;
  const end = Math.floor(tick);
  const first = frame.tick - (motion?.frames.length ?? 0);
  const points = frame.robots.map(({ x, y }, slot) => {
    if (!motion || end < first)
      return measure(x, y, frame.tick * 100, before?.[slot]);
    let point: Sample | undefined;
    for (let i = Math.max(first, end - 2); i <= end; i++) {
      const r = motion.frames[i - first]?.robots[slot];
      point = measure(r?.[0] ?? x, r?.[1] ?? y, i * motion.tickMs, point);
    }
    return point!;
  });
  return { key, points };
}

export function replayReading(
  clip: Trajectory,
  tick: number,
  slot: number,
): Reading {
  const i = Math.min(Math.floor(tick), clip.periodTicks - 1);
  const speed = replaySpeed(clip, i, slot);
  const last = replaySpeed(clip, i - 1, slot);
  return {
    speed,
    acceleration:
      speed !== undefined && last !== undefined
        ? ((speed - last) * 1000) / clip.tickMs
        : undefined,
  };
}

export function speedLabel(reading?: Reading, full = false) {
  const speed = reading?.speed?.toFixed(2) ?? "—";
  return (
    (full && reading?.maximum !== undefined
      ? speed + " / " + reading.maximum.toFixed(2)
      : speed) + " m/s"
  );
}
export function accelerationLabel(reading?: Reading) {
  const a = reading?.acceleration;
  return (
    (a === undefined ? "—" : (Math.abs(a) < 0.005 ? 0 : a).toFixed(2)) + " m/s²"
  );
}
