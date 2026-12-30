import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import type { CameraOptions, Display } from "./playback.ts";
import { trainingBounds, planPoint, labYaw } from "./geometry.ts";

// Static floor is painted once per layout. Moving glyphs and overlays use one canvas.
export function openPlan(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  select: (i: number) => void,
  requestDraw: () => void,
): Display {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  let key = "",
    free: TrainingFrame["free"] | undefined;
  let bounds: ReturnType<typeof trainingBounds>;
  const floor = document.createElement("canvas");
  const ink = floor.getContext("2d")!;
  const step = 64;
  let picks: { x: number; y: number }[] = [];
  let hit = 0;
  const resize = new ResizeObserver(requestDraw);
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
      if (selected >= 0) select(selected);
    },
    { signal },
  );

  function layout(frame: TrainingFrame) {
    if (free === frame.free) return;
    free = frame.free;
    const id = JSON.stringify(free);
    if (key === id) return;
    key = id;
    bounds = trainingBounds(free);
    const w = bounds.widthCells,
      h = bounds.heightCells;
    floor.width = w * step;
    floor.height = h * step;
    ink.setTransform(step, 0, 0, step, 0, 0);
    const warehouse = frame.kind === "continuous" || frame.kind === "preview";
    if (warehouse) {
      ink.fillStyle = "#192536";
      ink.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          ink.fillStyle = "#284466";
          ink.fillRect(x + 0.075, y + 0.045, 0.85, 0.91);
          ink.fillStyle = "#466891";
          ink.fillRect(x + 0.075, y + 0.09, 0.85, 0.05);
          ink.fillStyle = "#0d1a29";
          ink.fillRect(x + 0.48, y + 0.14, 0.04, 0.8);
          ink.fillStyle = "#c8803b";
          ink.fillRect(x + 0.14, y + 0.18, 0.22, 0.09);
        }
    }
    for (const [x, y] of free) {
      const p = planPoint(bounds, x, y);
      ink.fillStyle = "#29394b";
      ink.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
      ink.fillStyle = "#34475b";
      ink.fillRect(p.x - 0.49, p.y - 0.49, 0.98, 0.98);
      ink.fillStyle = "#748eaa";
      ink.fillRect(p.x - 0.021, p.y - 0.021, 0.042, 0.042);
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
      ctx.fillStyle = s.pick ? "#22d3ee" : "#fb923c";
      ctx.fillRect(-0.39, 0.51, 0.78, 1.38);
      ctx.fillStyle = "#0c1d33";
      ctx.fillRect(-0.335, 0.51, 0.67, 1.38);
      ctx.fillStyle = "#92a6bd";
      for (let i = 0; i < 10; i++)
        ctx.fillRect(-0.3, 0.54 + i * 0.13, 0.6, 0.086);
      if (s.boxZ !== null) box(0, Math.abs(s.boxZ) - 5.5);
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = s.vacuum ? "#57ff99" : "#e2e8f0";
      ctx.strokeRect(-0.13, Math.abs(s.headZ) - 5.63, 0.26, 0.26);
      ctx.restore();
    }
    for (const [kind, x, y, yaw, lift, owner] of frame.cargo ?? []) {
      const p = planPoint(bounds, x, y);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-yaw);
      const tint = ["", "#4dd5ff", "#bdabff", "#ffc768"][kind];
      ctx.fillStyle = owner < 0 ? "#0b1728ad" : "#15253d";
      ctx.fillRect(-0.44, -0.418, 0.88, 0.836);
      ctx.lineWidth = Math.max(0.042, 1.25 / scale);
      ctx.strokeStyle = tint;
      ctx.strokeRect(-0.435, -0.408, 0.87, 0.816);
      ctx.fillStyle = tint;
      if (kind === 1) {
        ctx.fillRect(-0.55, -0.31, 0.085, 0.62);
        ctx.fillRect(-0.32, -0.295, 0.64, 0.59);
        ctx.fillStyle = "#0b83cc";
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
        ctx.fillStyle = lift === 1 ? "#54ffbd" : "#f9fea1";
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
    ctx.fillStyle = "#101a27";
    ctx.fillRect(0, 0, w, h);
    const r = frame.robots[slot];
    const scale = follow
      ? Math.min(w, h) / 5
      : Math.min(
          (w - 26) / (bounds.widthCells + 0.25),
          (h - 26) / (bounds.heightCells + (frame.conveyors ? 1.1 : 0.25)),
        );
    const center = follow
      ? planPoint(bounds, r.x, r.y)
      : { x: bounds.widthCells / 2, y: bounds.heightCells / 2 };
    const left = w * 0.5 - center.x * scale,
      top = h * 0.5 - center.y * scale;
    ctx.drawImage(
      floor,
      left,
      top,
      scale * bounds.widthCells,
      scale * bounds.heightCells,
    );
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    const highlight =
      slot < Math.ceil(frame.robots.length / 2) ? "#5eedff" : "#ffb859";
    if (!clean) {
      const goal = planPoint(bounds, ...r.goal);
      ctx.strokeStyle = "#d2bfff";
      ctx.lineWidth = 0.075;
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 0.424, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#b897ff55";
      ctx.fill();
    }
    hit = Math.max(9, scale * 0.5);
    picks = frame.robots.map((robot, i) => {
      const { x, y } = planPoint(bounds, robot.x, robot.y);
      ctx.save();
      ctx.translate(x, y);
      if (!clean && i === slot && !frame.cargo) {
        ctx.strokeStyle = highlight;
        ctx.lineWidth = Math.max(0.05, 1.7 / scale);
        ctx.beginPath();
        ctx.arc(0, 0, 0.48, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.rotate(-(robot.yawRadians ?? labYaw(robot.heading)));
      ctx.beginPath();
      ctx.roundRect(-0.4, -0.29, 0.8, 0.58, 0.105);
      ctx.fillStyle = robot.held ? "#f5a542" : "#f5f8fc";
      ctx.fill();
      ctx.lineWidth = 0.036;
      ctx.strokeStyle = "#132638";
      ctx.stroke();
      ctx.fillStyle = "#0c7899";
      ctx.fillRect(0.24, -0.215, 0.095, 0.43);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-0.343, -0.17, 0.038, 0.34);
      ctx.restore();
      if ((!clean && scale >= 14) || robot.held) {
        // Use normal CSS font sizes even at metre-scale zoom. Subpixel font
        // metrics can shift the digits apart on some canvas implementations.
        ctx.scale(0.01, 0.01);
        ctx.font = i >= 9 ? "bold 29px system-ui" : "bold 35px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#101923";
        ctx.fillText(robot.held ? "!" : String(i + 1), -2, 1);
      }
      ctx.restore();
      return { x: left + x * scale, y: top + y * scale };
    });
    drawHandling(frame, scale);
    if (frame.cargo && !clean) {
      for (const [i, p] of picks.entries()) {
        const x = (p.x - left) / scale,
          y = (p.y - top) / scale;
        if (i === slot) {
          ctx.strokeStyle = highlight;
          ctx.lineWidth = Math.max(0.045, 1.75 / scale);
          ctx.beginPath();
          ctx.arc(x, y, 0.63, 0, Math.PI * 2);
          ctx.stroke();
        }
        const load = frame.cargo.some((c) => c[5] === i);
        if (load && scale >= 15) {
          ctx.beginPath();
          ctx.arc(x, y, 0.21, 0, Math.PI * 2);
          ctx.fillStyle = "#162134";
          ctx.fill();
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(0.01, 0.01);
          ctx.font = "bold 28px system-ui";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#fff";
          ctx.fillText(String(i + 1), 0, 1);
          ctx.restore();
        }
      }
    }
  }
  return {
    backend: "2D",
    draw,
    fit: requestDraw,
  };
}
