import type {
  MotionWindow,
  TrainingFrame,
  TrainingProgress,
} from "../../contracts/adapters/localTraining.ts";
import { labYaw } from "../map/geometry.ts";
import { angleBetween } from "./playback.ts";

export interface LivePacket {
  key: string;
  frame: TrainingFrame;
  motion?: MotionWindow | null;
  context?: string;
  updatedAt?: string;
}

export interface LiveView {
  frame: TrainingFrame;
  packet: LivePacket;
  skipped: number;
}

export function livePacket(
  runId: string | undefined,
  progress: TrainingProgress | null | undefined,
  context: string | undefined,
  live: boolean,
): LivePacket | null {
  if (!progress?.frame) return null;
  const { frame, generation, stage, caseIndex, updatedAt } = progress;
  const key = JSON.stringify([
    runId,
    generation,
    stage,
    caseIndex,
    frame.scene,
    frame.kind,
    frame.limit,
    frame.robots.length,
  ]);
  return {
    key,
    frame,
    context,
    updatedAt,
    motion: live ? progress.motion : null,
  };
}

export function sameScene(a: LivePacket, b: LivePacket) {
  // reconcileTraining reuses the array only after comparing every cell.
  return a.key === b.key && a.frame.free === b.frame.free;
}

function firstTick(packet: LivePacket) {
  return packet.frame.tick - (packet.motion?.frames.length ?? 0);
}

// Only interpolate two adjacent, confirmed physics ticks in one packet.
// Goal, hold and job changes take effect on the exact recorded boundary.
export function livePoseAt(packet: LivePacket, tick: number): TrainingFrame {
  const { frame, motion } = packet;
  if (!motion || tick >= frame.tick) return frame;
  const t = Math.max(firstTick(packet), tick);
  const index = Math.floor(t) - firstTick(packet);
  const start = motion.frames[index];
  const end = motion.frames[index + 1];
  const alpha = t - start.tick;
  return {
    ...frame,
    tick: t,
    robots: start.robots.map(([x, y, yaw, heading, gx, gy, jobs, held], i) => {
      const b = end?.robots[i];
      const latest = frame.robots[i];
      const nextYaw = b?.[2] ?? latest.yawRadians ?? labYaw(latest.heading);
      return {
        x: x + ((b?.[0] ?? latest.x) - x) * alpha,
        y: y + ((b?.[1] ?? latest.y) - y) * alpha,
        heading,
        yawRadians: angleBetween(yaw, nextYaw, alpha),
        goal: [gx, gy] as [number, number],
        jobs,
        held,
      };
    }),
  };
}

// Keep one playing window. The caller owns just the latest unconsumed
// packet, so a fast trainer cannot queue minutes of work for the browser.
export class LivePlayback {
  private active?: LivePacket;
  private cursor = 0;
  private skipped = 0;

  reset() {
    this.active = undefined;
    this.skipped = 0;
  }

  draw(latest: LivePacket, deltaMs: number): LiveView {
    const previous = this.active;
    const head = latest.frame.tick;
    const first = firstTick(latest);
    if (
      !previous ||
      !sameScene(previous, latest) ||
      head < previous.frame.tick
    ) {
      this.skipped = 0;
      this.active = latest;
      const snap =
        deltaMs > 250 ||
        !latest.motion ||
        latest.frame.robots.some((r) => r.held);
      this.cursor = snap ? head : Math.max(first, head - 4);
    } else if (
      !latest.motion ||
      deltaMs > 250 ||
      (previous !== latest &&
        latest.frame.robots.some(
          (r, i) => r.held !== previous.frame.robots[i].held,
        ))
    ) {
      // A protective hold, paused tab or missing history must never coast.
      this.skipped += Math.max(0, head - Math.floor(this.cursor) - 1);
      this.active = latest;
      this.cursor = head;
    } else if (
      latest !== previous &&
      first > this.cursor &&
      this.cursor >= previous.frame.tick
    ) {
      // Fast-forward with an explicit cut, never a fabricated path across a gap.
      this.skipped += Math.max(0, first - previous.frame.tick - 1);
      this.active = latest;
      this.cursor = first;
    } else {
      if (first <= this.cursor && head >= this.cursor) this.active = latest;
      const end = this.active!.frame.tick;
      // Around real time retain a small jitter reserve. Fast, disjoint
      // excerpts play at normal speed and switch to the newest one at the end.
      // A normal 4 Hz poll adds two or three ticks. Stay at 1x through
      // that whole range to avoid a speed pulse on every response.
      const lag = end - this.cursor;
      const rate =
        this.active !== latest
          ? 1
          : lag > 6
            ? Math.min(2, 1 + (lag - 6) / 6)
            : lag < 1
              ? 0.8
              : 1;
      this.cursor = Math.min(
        end,
        this.cursor + (Math.max(0, deltaMs) * rate) / 100,
      );
    }
    const packet = this.active!;
    return {
      frame: livePoseAt(packet, this.cursor),
      packet,
      skipped: this.skipped,
    };
  }
}

export function needsLiveDraw(view: LiveView, latest: LivePacket) {
  return view.packet !== latest || view.frame.tick < latest.frame.tick;
}
