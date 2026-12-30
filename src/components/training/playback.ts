import type { PlanOptions } from "./planCamera.ts";
import type { Quality } from "./quality.ts";
import { centerChapter, centerFrame, isCenter } from "./centerDemo.ts";
import type {
  PayloadPose,
  StationPose,
  TrainingFrame,
  Trajectory,
  Transfer,
} from "../../contracts/adapters/localTraining.ts";
export type CameraOptions = {
  ids: boolean;
  clean: boolean;
  low: boolean;
  quality: Quality;
  cap: number;
  moving: boolean;
  stopped?: boolean;
  plan?: PlanOptions;
};
export type Display = {
  backend: string;
  draw: (
    frame: TrainingFrame,
    slot: number,
    follow: boolean,
    camera: CameraOptions,
  ) => void;
  fit: () => void;
  zoom?: (factor: number) => void;
};

// Read once on resize. The landscape CSS owns the space reserved for its
// side controls, so both cameras fit the same unobstructed part of the map.
export function overviewInset(canvas: HTMLCanvasElement) {
  return (
    parseFloat(getComputedStyle(canvas).getPropertyValue("--overview-inset")) ||
    0
  );
}
// Choose the nearest eligible refresh even when rAF timestamps jitter by
// a few milliseconds. Keep the phase anchored across ordinary frames. Drop
// missed deadlines on a stall instead of drawing a burst to catch up.
export function nextFrameTime(
  time: number,
  due: number,
  cap: number,
  refresh: boolean,
) {
  const interval = 1000 / cap;
  if (!refresh && time < due - interval * 0.22) return;
  return refresh || time - due >= interval * 0.65
    ? time + interval
    : due + interval;
}

export const angleBetween = (from: number, to: number, a: number) =>
  from + a * Math.atan2(Math.sin(to - from), Math.cos(to - from));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// The demo is a half-open loop. Dragging to the right edge should show
// the last sub-tick and all deliveries. DEV has a real terminal sample.
export function lastSeekTick(clip: Trajectory) {
  return clip.periodTicks - (clip.kind === "preview" ? 0.1 : 0);
}

export function advanceReplay(
  clip: Trajectory,
  elapsed: number,
  delta: number,
  rate: number,
) {
  const end = clip.tickMs * clip.periodTicks;
  const next = elapsed + Math.max(0, delta) * rate;
  return clip.kind === "preview" ? next % end : Math.min(next, end);
}
function ramp(t: number, start: number, end: number) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

// Both views share the same transfer timing. The vacuum head never translates
// with a carton until the lift is complete. Reversing time implements placement.
export function stationAt(
  x: number,
  z: number,
  pick: boolean,
  elapsed: number,
): StationPose {
  const side = Math.sign(z),
    belt = side * 6.4;
  const pose: StationPose = {
    x,
    z,
    side,
    pick,
    headZ: belt,
    headY: 1.63,
    vacuum: false,
    boxZ: null,
    boxY: 0.315,
  };
  const t = pick ? elapsed : 24 - elapsed;
  if (t < -20 || t > 24) return pose;
  if (t < 0) {
    pose.boxZ = mix(side * 7.42, belt, ramp(t, -20, -1));
    return pose;
  }
  const contact = 0.315 + 0.24;
  const height = 0.4 * (ramp(t, 5, 9) - ramp(t, 15, 19));
  pose.headZ = mix(belt, z, ramp(t, 9, 15) - ramp(t, 21, 24));
  pose.headY =
    contact + height + (1.63 - contact) * (1 - ramp(t, 0, 5) + ramp(t, 19, 23));
  pose.vacuum = t >= 5 && t < 19;
  if (t < 19) {
    pose.boxZ = pose.headZ;
    pose.boxY = 0.315 + height;
  }
  return pose;
}

function transfersAt(
  frame: TrainingFrame,
  transfers: Transfer[],
  period: number,
) {
  const stations: StationPose[] = [];
  for (const side of [1, -1]) {
    for (const [index, x] of [-9.5, -7.5, 3.5, 5.5].entries()) {
      stations.push(
        stationAt(x, side * 5.5, index === 0 || index === 3, Infinity),
      );
    }
  }
  frame.cartons = [];
  for (const tr of transfers) {
    // A transfer may cross the periodic boundary. Keep the same slot during both dwells.
    const t = ((frame.tick - tr.pick + 20 + period) % period) - 20;
    const out = t - (tr.place - tr.pick);
    if (t >= 19 && out <= 5) frame.cartons.push(tr.slot);
    for (const pick of [true, false]) {
      const elapsed = pick ? t : out;
      if (pick ? elapsed < -20 || elapsed > 24 : elapsed < 0 || elapsed > 44)
        continue;
      const [x, y] = pick ? tr.from : tr.to;
      const index = stations.findIndex(
        (s) => s.x === x - 12.5 && s.z === 6.5 - y,
      );
      if (index !== -1)
        stations[index] = {
          ...stationAt(x - 12.5, 6.5 - y, pick, elapsed),
          slot: tr.slot,
          elapsed,
        };
    }
  }
  frame.conveyors = stations;
}

// Only interpolate adjacent 100 ms observations. Never infer travel over skipped live ticks.
export function poseAt(c: Trajectory, milliseconds: number): TrainingFrame {
  const loop = c.kind === "preview";
  const time = Math.max(0, milliseconds) / c.tickMs;
  const t = loop ? time % c.periodTicks : Math.min(time, c.periodTicks);
  const tick = Math.floor(t),
    alpha = t - tick;
  const next = c.frames[(tick + 1) % c.frames.length];
  const frame: TrainingFrame = {
    scene: c.scene,
    kind: c.kind,
    free: c.free,
    tick: t,
    limit: c.periodTicks,
    robots: c.frames[tick].map(([x, y, angle, gx, gy, jobs, held], i) => {
      const [u, v, yaw] = next[i];
      const yawRadians = angleBetween(angle, yaw, alpha);
      return {
        x: mix(x, u, alpha),
        y: mix(y, v, alpha),
        yawRadians,
        heading: ((1 - Math.round(yawRadians / (Math.PI / 2)) + 8) % 4) as
          | 0
          | 1
          | 2
          | 3,
        goal: [gx, gy],
        jobs: jobs ?? 0,
        held: held ?? false,
      };
    }),
  };
  if (c.cargoFrames) {
    const after = c.cargoFrames[tick + 1];
    frame.cargo = c.cargoFrames[tick].map(
      ([kind, x, y, yaw, lift, owner, ext], i): PayloadPose => {
        const [, u, v, b, level, slot, plate] = after[i];
        return [
          kind,
          mix(x, u, alpha),
          mix(y, v, alpha),
          angleBetween(yaw, b, alpha),
          mix(lift, level, alpha),
          owner < 0 && alpha > 0 ? slot : owner,
          mix(ext, plate, alpha),
        ];
      },
    );
  }
  if (isCenter(c)) return centerFrame(frame);
  if (c.transfers) transfersAt(frame, c.transfers, c.periodTicks);
  return frame;
}

export function inspection(c: Trajectory, kind: number) {
  if (isCenter(c) && kind >= 4) return centerChapter(kind);
  if (kind === 4) {
    const p = c.transfers?.slice().sort((a, b) => a.pick - b.pick)[0];
    return p
      ? { slot: p.slot, tick: (p.pick - 17 + c.periodTicks) % c.periodTicks }
      : undefined;
  }
  const frames = c.cargoFrames;
  if (!frames) return;
  for (let tick = 1; tick < c.periodTicks; tick++) {
    const index = frames[tick].findIndex(
      ([k, , , , lift, owner], i) =>
        k === kind && owner >= 0 && lift > 0 && frames[tick - 1][i][4] === 0,
    );
    if (index === -1) continue;
    const slot = frames[tick][index][5];
    // Prefer a transfer that includes a turn with a raised load.
    const yaw = frames[tick][index][3];
    for (
      let k = tick + 1;
      k < c.periodTicks && frames[k][index][5] === slot;
      k++
    ) {
      if (Math.abs(Math.sin(frames[k][index][3] - yaw)) > 0.5)
        return { slot, tick: (tick - 34 + c.periodTicks) % c.periodTicks };
    }
  }
  return;
}
