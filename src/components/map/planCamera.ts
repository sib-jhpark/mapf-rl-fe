import type { PlanNode } from "./planNode.ts";
import type {
  TrainingFrame,
  Trajectory,
  MotionWindow,
} from "../../contracts/adapters/localTraining.ts";

export type PlanLayers = {
  labels: boolean;
  goals: boolean;
  trails: boolean;
  edges?: boolean;
};
export type PlanOptions = PlanLayers & {
  control: boolean;
  ko: boolean;
  node?: PlanNode;
  dark: boolean;
  clip?: Trajectory;
  motion?: MotionWindow | null;
};
type Point = { x: number; y: number };
type WindowSize = {
  cx: number;
  cy: number;
  fit: number;
  width: number;
  height: number;
  home?: Point & { zoom: number };
};
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));

// Store the centre in north-up map pixels (one pixel per metre), independent
// of the canvas size and backing-store pixel ratio.
export class PlanCamera {
  zoom = 1;
  private center: Point = { x: 0, y: 0 };
  private view?: WindowSize;
  private following = false;
  private manual = false;
  snapshot() {
    return { zoom: this.zoom, center: { ...this.center } };
  }
  restore(value: ReturnType<PlanCamera["snapshot"]>) {
    this.center = { ...value.center };
    this.zoom = value.zoom;
    this.manual = true;
    this.following = false;
  }
  get scale() {
    return (this.view?.fit ?? 1) * this.zoom;
  }
  project(p: Point) {
    return {
      x: this.view!.cx + (p.x - this.center.x) * this.scale,
      y: this.view!.cy + (p.y - this.center.y) * this.scale,
    };
  }
  unproject(p: Point) {
    return {
      x: this.center.x + (p.x - this.view!.cx) / this.scale,
      y: this.center.y + (p.y - this.view!.cy) / this.scale,
    };
  }
  private limit() {
    const v = this.view!;
    this.center = {
      x: clamp(this.center.x, 0, v.width),
      y: clamp(this.center.y, 0, v.height),
    };
  }
  reset() {
    this.zoom = 1;
    this.manual = false;
    this.following = false;
  }
  configure(view: WindowSize, target?: Point, followScale = 0) {
    this.view = view;
    if (target) {
      if (!this.following) this.zoom = clamp(followScale / view.fit, 1, 32);
      this.center = target;
      this.manual = true;
    } else if (this.following || !this.manual) {
      this.reset();
      if (view.home) this.zoom = clamp(view.home.zoom, 0.5, 32);
      this.center = view.home ?? { x: view.width / 2, y: view.height / 2 };
    }
    this.following = !!target;
  }
  gesture(factor: number, from?: Point, to = from) {
    const v = this.view;
    if (!v) return false;
    const anchor = from && this.unproject(from);
    const detach =
      this.following && !!from && !!to && (from.x !== to.x || from.y !== to.y);
    if (detach) this.following = false;
    this.manual = true;
    this.zoom = clamp(this.zoom * factor, 0.5, 32);
    if (!this.following && anchor && to) {
      this.center = {
        x: anchor.x - (to.x - v.cx) / this.scale,
        y: anchor.y - (to.y - v.cy) / this.scale,
      };
      this.limit();
    }
    return detach;
  }
}

export const trailTicks = 50;

export function recentPath(
  frame: TrainingFrame,
  slot: number,
  clip?: Trajectory,
  motion?: MotionWindow | null,
) {
  const points: Point[] = [];
  if (clip) {
    const last = Math.floor(frame.tick);
    for (let i = Math.max(0, last - trailTicks); i <= last; i++) {
      const [x, y] = clip.frames[i][slot];
      points.push({ x, y });
    }
  } else if (motion) {
    for (const sample of motion.frames) {
      if (sample.tick > frame.tick) break;
      const [x, y] = sample.robots[slot];
      points.push({ x, y });
    }
  }
  points.push(frame.robots[slot]);
  return points;
}

export function planGestures(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  camera: PlanCamera,
  refresh: (detached: boolean) => void,
  select: (slot: number, track: boolean) => void,
  hit: (p: Point) => number,
  inspect?: (p: Point) => void,
) {
  const pointers = new Map<number, Point>();
  let start: Point | undefined;
  let dragged = false;
  let lastTap: { slot: number; time: number } | undefined;
  function local(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function measure() {
    const [a, b] = pointers.values();
    return b
      ? {
          at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        }
      : { at: a, span: 1 };
  }
  canvas.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      refresh(
        camera.gesture(
          Math.exp(
            -clamp(e.deltaY * (e.deltaMode ? 16 : 1), -160, 160) * 0.0018,
          ),
          local(e),
        ),
      );
    },
    { signal, passive: false },
  );
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || pointers.size === 2) return;
      canvas.setPointerCapture(e.pointerId);
      start = local(e);
      pointers.set(e.pointerId, start);
      dragged = pointers.size > 1;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (!pointers.has(e.pointerId) || !start) return;
      const p = local(e);
      if (!dragged && Math.hypot(p.x - start.x, p.y - start.y) < 4) return;
      dragged = true;
      const before = measure();
      pointers.set(e.pointerId, p);
      const after = measure();
      refresh(camera.gesture(after.span / before.span, before.at, after.at));
    },
    { signal },
  );
  function finish(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return;
    const at = local(e);
    if (
      !dragged &&
      e.type === "pointerup" &&
      start &&
      Math.hypot(at.x - start.x, at.y - start.y) < 4
    ) {
      const slot = hit(at);
      if (slot >= 0) {
        const twice =
          lastTap?.slot === slot && e.timeStamp - lastTap.time < 400;
        select(slot, twice);
        lastTap = twice ? undefined : { slot, time: e.timeStamp };
        return;
      }
      inspect?.(at);
    }
    lastTap = undefined;
  }
  for (const event of [
    "pointerup",
    "pointercancel",
    "lostpointercapture",
  ] as const)
    canvas.addEventListener(event, finish, { signal });
}
