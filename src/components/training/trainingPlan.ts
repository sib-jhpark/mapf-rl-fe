import {
  maxTrainingCells,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { overviewInset, type CameraOptions, type Display } from "./playback.ts";
import { trainingBounds, planPoint, labYaw } from "./geometry.ts";
import { paintLoops, previewGeometry } from "./previewLanes.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { centerZones, equipmentAt } from "./centerLayout.ts";
import { paintCenter } from "./centerPaint.ts";

// Static floor is painted once per layout. Moving glyphs and overlays use one canvas.
export function openPlan(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  select: (i: number, track: boolean) => void,
  requestDraw: () => void,
): Display {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  let key = "",
    free: TrainingFrame["free"] | undefined;
  let bounds: ReturnType<typeof trainingBounds>;
  const floor = document.createElement("canvas");
  const ink = floor.getContext("2d")!;
  let step = 64;
  let picks: { x: number; y: number }[] = [];
  let hit = 0;
  let inset = overviewInset(canvas);
  const resize = new ResizeObserver(() => {
    inset = overviewInset(canvas);
    requestDraw();
  });
  resize.observe(canvas);
  signal.addEventListener("abort", () => resize.disconnect(), { once: true });
  canvas.addEventListener(
    "click",
    (e) => {
      let distance = hit,
        selected = -1;
      picks.forEach((p, i) => {
        const d = Math.hypot(p.x - e.offsetX, p.y - e.offsetY);
        if (d < distance) {
          selected = i;
          distance = d;
        }
      });
      if (selected >= 0) select(selected, e.detail >= 2);
    },
    { signal },
  );

  function layout(frame: TrainingFrame) {
    const center = isCenterFrame(frame);
    const prefix = (center ? frame.scene : frame.kind) + "|";
    if (free === frame.free && key.startsWith(prefix)) return;
    free = frame.free;
    const id = prefix + JSON.stringify(free);
    if (key === id) return;
    key = id;
    bounds = trainingBounds(free);
    const w = bounds.widthCells,
      h = bounds.heightCells;
    step = Math.min(96, 4096 / Math.max(w, h));
    floor.width = Math.max(1, Math.round(w * step));
    floor.height = Math.max(1, Math.round(h * step));
    ink.setTransform(step, 0, 0, step, 0, 0);
    const warehouse = frame.kind === "continuous" || frame.kind === "preview";
    ink.fillStyle = warehouse ? "#555952" : "#aca99f";
    ink.fillRect(0, 0, w, h);
    // Only the number of traversable cells is bounded by the API. Never
    // enumerate an arbitrarily large rectangle when falling back from 3D.
    const sparse = w * h > maxTrainingCells;
    const aisles = new Set<number>();
    for (const [x, y] of free) {
      const p = planPoint(bounds, x, y);
      if (sparse) {
        ink.fillStyle = "#e2e0d9";
        ink.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
      } else aisles.add(Math.floor(p.y) * w + Math.floor(p.x));
    }
    if (sparse) return;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (aisles.has(y * w + x)) {
          ink.fillStyle = "#e2e0d9";
          ink.fillRect(x, y, 1.01, 1.01);
          ink.fillStyle = "#99988e66";
          if (x % 3 === 0) ink.fillRect(x, y, 0.016, 1);
          if (y % 3 === 0) ink.fillRect(x, y, 1, 0.016);
          if (warehouse) {
            ink.fillStyle = "#e9b936";
            if (x === 0 || !aisles.has(y * w + x - 1))
              ink.fillRect(x + 0.045, y, 0.06, 1);
            if (x === w - 1 || !aisles.has(y * w + x + 1))
              ink.fillRect(x + 0.895, y, 0.06, 1);
            if (!aisles.has((y - 1) * w + x))
              ink.fillRect(x, y + 0.045, 1, 0.06);
            if (!aisles.has((y + 1) * w + x))
              ink.fillRect(x, y + 0.895, 1, 0.06);
          }
        } else if (center && equipmentAt(x, h - 1 - y)) {
          ink.fillStyle = "#d4d2c9";
          ink.fillRect(x, y, 1.01, 1.01);
        } else if (warehouse) {
          ink.fillStyle = "#d96b25";
          for (const z of [0.055, 0.875])
            ink.fillRect(x + 0.05, y + z, 0.9, 0.07);
          for (const u of [0.09, 0.52]) {
            ink.fillStyle = "#bda27c";
            ink.fillRect(x + u, y + 0.17, 0.38, 0.66);
            ink.fillStyle = "#ebd1ac";
            ink.fillRect(x + u + 0.16, y + 0.17, 0.06, 0.66);
          }
        }
      }
    if (center) paintCenter(ink, true);
    else if (
      frame.kind === "preview" &&
      previewGeometry(w, h, (x, y) => !aisles.has(y * w + x))
    ) {
      paintLoops(ink, h, true);
    } else if (warehouse) {
      ink.scale(0.01, 0.01);
      ink.font = "bold 35px sans-serif";
      ink.fillStyle = "#484941";
      for (let x = 0; x < w - 2; x += 13)
        for (let y = 0; y < h; y += 7) {
          const zone = 1 + x / 13 + (y / 7) * Math.ceil(w / 13);
          if (aisles.has(y * w + x + 1))
            ink.fillText(
              "Z" + String(zone).padStart(2, "0"),
              100 * x + 116,
              100 * y + 63,
            );
        }
    }
  }
  function box(x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-0.26, -0.18, 0.52, 0.36);
    ctx.fillStyle = "#f2ac56";
    ctx.fillRect(-0.23, -0.15, 0.46, 0.3);
    ctx.fillStyle = "#fff0bf";
    ctx.fillRect(-0.035, -0.15, 0.07, 0.3);
    ctx.restore();
  }
  function drawHandling(frame: TrainingFrame, scale: number) {
    for (const s of frame.conveyors ?? []) {
      ctx.save();
      ctx.translate(s.x + 13, 7 + s.z);
      ctx.scale(1, s.side);
      ctx.fillStyle = s.pick ? "#39845b" : "#d96b25";
      ctx.fillRect(-0.39, 0.51, 0.78, 1.38);
      ctx.fillStyle = "#3d403d";
      ctx.fillRect(-0.335, 0.51, 0.67, 1.38);
      ctx.fillStyle = "#a3a49f";
      for (let i = 0; i < 10; i++)
        ctx.fillRect(-0.3, 0.54 + i * 0.13, 0.6, 0.086);
      if (s.boxZ !== null) box(0, Math.abs(s.boxZ) - 5.5);
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = s.vacuum ? "#39845b" : "#e2e8f0";
      ctx.strokeRect(-0.13, Math.abs(s.headZ) - 5.63, 0.26, 0.26);
      ctx.restore();
    }
    for (const [kind, x, y, yaw, lift, owner] of frame.cargo ?? []) {
      const p = planPoint(bounds, x, y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-yaw);
      const tint = ["", "#699479", "#d96b25", "#d9ac68"][kind];
      ctx.fillStyle = owner < 0 ? "#514d44a0" : "#494842";
      ctx.fillRect(-0.44, -0.418, 0.88, 0.836);
      ctx.lineWidth = Math.max(0.042, 1.25 / scale);
      ctx.strokeStyle = tint;
      ctx.strokeRect(-0.435, -0.408, 0.87, 0.816);
      ctx.fillStyle = tint;
      if (kind === 1) {
        ctx.fillRect(-0.55, -0.31, 0.085, 0.62);
        ctx.fillRect(-0.32, -0.295, 0.64, 0.59);
        ctx.fillStyle = "#414941";
        ctx.fillRect(-0.275, -0.24, 0.55, 0.48);
      } else if (kind === 2) {
        for (const y of [-0.3, -0.047, 0.21])
          ctx.fillRect(-0.325, y, 0.65, 0.094);
      } else {
        ctx.fillRect(-0.34, -0.31, 0.68, 0.62);
        ctx.fillStyle = "#845321";
        for (const x of [-0.19, 0.12]) ctx.fillRect(x, -0.31, 0.07, 0.62);
      }
      if (owner >= 0) {
        ctx.fillStyle = lift === 1 ? "#39845b" : "#e9b936";
        ctx.beginPath();
        ctx.moveTo(0.53, 0);
        ctx.lineTo(0.31, -0.155);
        ctx.lineTo(0.31, 0.155);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const i of frame.cartons ?? []) {
      const r = frame.robots[i],
        p = planPoint(bounds, r.x, r.y);
      box(p.x, p.y);
    }
  }
  function draw(
    frame: TrainingFrame,
    slot: number,
    follow: boolean,
    { clean }: CameraOptions,
  ) {
    layout(frame);
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w * h === 0) return;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (w * h)));
    const W = Math.round(w * ratio),
      H = Math.round(h * ratio);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#bdbbb5";
    ctx.fillRect(0, 0, w, h);
    const r = frame.robots[slot];
    // The short landscape layout places both HUD stacks at the sides.
    // In portrait the camera controls sit just above the minimap.
    const fullHeight = clean || follow || inset > 0;
    const compact = w >= 540 && h < 300;
    const upper = fullHeight ? 0 : compact ? 34 : w < 640 ? 40 : 56;
    const lower = fullHeight
      ? 0
      : compact
        ? 58
        : w < 640
          ? 136
          : Math.min(140, h * 0.16);
    const centerView = isCenterFrame(frame) ? frame : undefined;
    const scale = follow
      ? Math.min(w, h) / (centerView?.handling[slot] ? 7 : 5)
      : Math.min(
          (w - (inset ? 2 * inset : 26)) / (bounds.widthCells + 0.25),
          Math.max(1, h - upper - lower - 18) /
            (bounds.heightCells + (frame.conveyors ? 1.1 : 0.25)),
        );
    const center = follow
      ? planPoint(bounds, r.x, r.y)
      : { x: bounds.widthCells / 2, y: bounds.heightCells / 2 };
    const left = w * 0.5 - center.x * scale,
      top = (h + upper - lower) * 0.5 - center.y * scale;
    ctx.drawImage(
      floor,
      left,
      top,
      scale * bounds.widthCells,
      scale * bounds.heightCells,
    );
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    const highlight = "#996300";
    drawHandling(frame, scale);
    if (!clean) {
      const goal = planPoint(bounds, ...r.goal);
      ctx.strokeStyle = "#674e0d";
      ctx.lineWidth = Math.max(0.055, 1.3 / scale);
      ctx.beginPath();
      ctx.moveTo(goal.x, goal.y - 0.45);
      ctx.lineTo(goal.x + 0.45, goal.y);
      ctx.lineTo(goal.x, goal.y + 0.45);
      ctx.lineTo(goal.x - 0.45, goal.y);
      ctx.closePath();
      ctx.fillStyle = "#ffcf54";
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 0.1, 0, Math.PI * 2);
      ctx.fillStyle = "#242422";
      ctx.fill();
    }
    hit = Math.max(9, scale * 0.5);
    picks = frame.robots.map((robot, i) => {
      const unit = centerView?.handling[i];
      const { x, y } = planPoint(bounds, robot.x, robot.y);
      ctx.save();
      ctx.translate(x, y);
      if (!clean && i === slot) {
        ctx.strokeStyle = highlight;
        ctx.lineWidth = Math.max(0.05, 1.7 / scale);
        ctx.beginPath();
        ctx.arc(0, 0, 0.59, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(-(robot.yawRadians ?? labYaw(robot.heading)));
      ctx.beginPath();
      const length = unit?.model === "stacker" ? 0.47 : 0.4;
      ctx.roundRect(-length, -0.32, length * 2, 0.64, 0.105);
      ctx.fillStyle = robot.held
        ? "#cc4037"
        : !clean && i === slot
          ? "#ffda76"
          : unit?.model === "roller"
            ? "#8cdeea"
            : unit
              ? "#ffb45e"
              : "#f6f5f1";
      ctx.fill();
      ctx.lineWidth = 0.036;
      ctx.strokeStyle = "#242422";
      ctx.stroke();
      ctx.fillStyle = robot.held ? "#fff" : "#286c48";
      ctx.beginPath();
      ctx.moveTo(0.23, -0.185);
      ctx.lineTo(0.39, 0);
      ctx.lineTo(0.23, 0.185);
      ctx.fill();
      ctx.fillStyle = "#555952";
      ctx.fillRect(-0.343, -0.17, 0.038, 0.34);
      if (unit?.model === "roller") {
        ctx.fillStyle = "#16435c";
        for (let j = -2; j <= 2; j++)
          ctx.fillRect(0.11 * j - 0.024, -0.23, 0.048, 0.46);
      } else if (unit) {
        ctx.fillStyle = "#2c414e";
        for (const edge of [-1, 1])
          ctx.fillRect(edge * 0.325 - 0.051, -0.28, 0.102, 0.56);
        if (unit.reach) {
          ctx.fillStyle = "#bd540b";
          const { sx, sy } = centerZones[unit.zone];
          const travel = unit.reach * sx * sy;
          for (const edge of [-1, 1])
            ctx.fillRect(edge * 0.1 - 0.032, 0, 0.064, -travel);
        }
      }
      ctx.restore();
      if (unit?.phase === "charge") {
        ctx.lineWidth = Math.max(0.052, 1.5 / scale);
        ctx.strokeStyle = "#038467";
        ctx.strokeRect(-0.45, -0.48, 0.9, 0.96);
      }
      if (!clean && (scale >= 14 || robot.held)) {
        // Use normal CSS font sizes even at metre-scale zoom. Subpixel font
        // metrics can shift the digits apart on some canvas implementations.
        ctx.scale(0.01, 0.01);
        ctx.font = "bold " + (i >= 99 ? 24 : i >= 9 ? 32 : 38) + "px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = robot.held ? "#fff" : "#242422";
        if (unit) {
          ctx.fillStyle = "#192d37";
          ctx.fillRect(-27, -74, 54, 30);
          ctx.fillStyle = "#fff";
          ctx.font = "bold 26px system-ui";
        }
        ctx.fillText(robot.held ? "!" : String(i + 1), -2, unit ? -58 : 1);
      }
      ctx.restore();
      return { x: left + x * scale, y: top + y * scale };
    });
    for (const parcel of centerView?.parcels ?? []) {
      const p = planPoint(bounds, parcel.x, parcel.y);
      box(p.x, p.y);
    }
  }
  return {
    backend: "2D",
    draw,
    fit: requestDraw,
  };
}
