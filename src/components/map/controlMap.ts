import { robotSymbols, type RobotModel } from "./robotSymbols.ts";
import type { ObserverRow } from "../training/observerStats.ts";
import {
  centerZones,
  centerDepth,
  lines,
  outside,
} from "../training/centerLayout.ts";
import { planPoint, type trainingBounds } from "./geometry.ts";
import { FacilityLayout, facilityLayout } from "./facilityLayout.ts";
import { paintFacilities } from "./facilityPaint.ts";
import { paintFulfillment } from "../training/fulfillmentPaint.ts";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";

// The warehouse and the operations viewport use the same station artwork.
// Render at two discrete detail levels to keep the floor cached while zooming.
export function controlFloor(
  ctx: CanvasRenderingContext2D,
  bounds: ReturnType<typeof trainingBounds>,
  free: TrainingFrame["free"],
  dark: boolean,
  sparse: boolean,
  detailed: boolean,
) {
  const layout = facilityLayout(free);
  // Floor markings sit below equipment. Line arrows and level labels sit above.
  const plan =
    layout ?? new FacilityLayout(bounds.widthCells, bounds.heightCells, "grid");
  if (plan.profile === "fulfillment")
    paintFulfillment(ctx, "control", dark, detailed);
  else paintFloor(ctx, bounds, free, plan, !layout, dark, sparse);
  paintFacilities(ctx, plan, dark, detailed);
  if (plan.profile === "center") centerDetails(ctx, dark, detailed);
}

function paintFloor(
  ctx: CanvasRenderingContext2D,
  bounds: ReturnType<typeof trainingBounds>,
  free: TrainingFrame["free"],
  plan: FacilityLayout,
  inferRacks: boolean,
  dark: boolean,
  sparse: boolean,
) {
  const { width: w, height: h } = plan;
  const center = plan.profile === "center";
  const ground = dark ? "#161618" : "#fbfbfd";
  ctx.fillStyle = sparse ? (dark ? "#27272a" : "#e2e8f0") : ground;
  ctx.fillRect(0, 0, w, h);
  const open = new Set<number>();
  for (const [x, y] of free) {
    const p = planPoint(bounds, x, y),
      u = Math.floor(p.x),
      v = Math.floor(p.y);
    if (sparse) {
      ctx.fillStyle = ground;
      ctx.fillRect(u, v, 1, 1);
    } else open.add(v * w + u);
  }
  if (sparse) return;
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      const y = h - 1 - v;
      const storage =
        center &&
        u > 0 &&
        u < w - 1 &&
        Math.min(y, v) >= 8 &&
        Math.min(y, v) <= 15;
      if (storage) {
        ctx.fillStyle = dark ? "#6366f10d" : "#6366f109";
        ctx.strokeStyle = dark ? "#6366f11f" : "#6366f114";
        ctx.lineWidth = 0.018;
        ctx.beginPath();
        ctx.roundRect(u + 0.05, v + 0.05, 0.9, 0.9, 0.1);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.lineWidth = 0.025;
        ctx.strokeStyle = dark ? "#ffffff0a" : "#0000000b";
        ctx.strokeRect(u, v, 1, 1);
      }
      if (!center && !open.has(v * w + u)) {
        if (inferRacks) plan.add(u, y, "rack");
        else if (!plan.symbols.has(v * w + u)) {
          ctx.fillStyle = dark ? "#516478" : "#9badbd";
          ctx.fillRect(u, v, 1, 1);
        }
      }
    }
  if (!center) return;
  for (const [v, color] of [
    [7, "#10b981"],
    [h - 8, "#0071e3"],
    [h / 2 - 1, "#f59e0b"],
    [h / 2, "#f59e0b"],
  ] as const) {
    ctx.fillStyle = color + (dark ? "20" : color === "#f59e0b" ? "0d" : "14");
    ctx.fillRect(1, v + 0.025, w - 2, 0.95);
  }
}

function centerDetails(
  ctx: CanvasRenderingContext2D,
  dark: boolean,
  detailed: boolean,
) {
  function text(
    x: number,
    y: number,
    label: string,
    color: string,
    size: number,
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.01, 0.01);
    ctx.fillStyle = color;
    ctx.font =
      "bold " + Math.round(size * 100) + "px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
  for (const zone of centerZones) {
    const incoming = zone.incoming;
    const line = incoming
      ? dark
        ? "#fbbf24"
        : "#f59e0b"
      : dark
        ? "#66adff"
        : "#0071e3";
    const accent = dark ? line : incoming ? "#b65c02" : "#155da8";
    const X = (u: number) => zone.cell(u, 0)[0] + 0.5;
    const Y = (v: number) => centerDepth - zone.cell(0, v)[1] - 0.5;
    for (const { tip, door, row } of lines) {
      function arrows(x: number, y: number, angle: number, length: number) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.085;
        for (let i = 1; i < length - 0.1; i += 2.8) {
          ctx.beginPath();
          ctx.moveTo(i - 0.11, -0.2);
          ctx.lineTo(i + 0.1, 0);
          ctx.lineTo(i - 0.11, 0.2);
          ctx.stroke();
        }
        ctx.restore();
      }
      const forward = zone.sx * zone.sy > 0;
      arrows(
        X(incoming ? door : tip),
        Y(row),
        forward ? Math.PI : 0,
        door - tip,
      );
      arrows(X(door), Y(incoming ? outside : row), -Math.PI / 2, row - outside);
      // A paired gate marks the point at which the line leaves the building.
      ctx.fillStyle = accent;
      for (const d of [-0.56, 0.56])
        ctx.fillRect(X(door) + d - 0.055, Y(-0.5) - 0.35, 0.11, 0.7);
    }
    if (detailed)
      for (const bay of zone.bays) {
        ctx.fillStyle = dark ? "#24334e" : "#eff6ff";
        ctx.fillRect(X(bay.x) - 0.4, Y(bay.y) - 0.39, 0.8, 0.78);
        text(
          X(bay.x),
          Y(bay.y) - 0.21,
          "L" + bay.level,
          dark ? "#b8d6ff" : "#254b96",
          0.32,
        );
      }
  }
}

const outlines: Partial<Record<RobotModel, Path2D>> = {};

// The silhouette stays upright. Only the heading arrow and equipment turn.
export function drawBody(
  ctx: CanvasRenderingContext2D,
  model: RobotModel,
  radius: number,
) {
  const path = (outlines[model] ??= new Path2D(robotSymbols[model].path));
  ctx.save();
  ctx.scale(radius / 10, radius / 10);
  ctx.lineWidth *= 10 / radius;
  ctx.lineJoin = "round";
  ctx.fill(path);
  ctx.stroke(path);
  ctx.restore();
}

export function controlRobot(
  ctx: CanvasRenderingContext2D,
  row: ObserverRow,
  color: string,
  highlight: string,
  selected: boolean,
  dark: boolean,
  scale: number,
  detailed: boolean,
) {
  const unit = row.equipment;
  const model = row.vehicle?.type ?? unit?.model ?? row.robotModel ?? "lift";
  const direction = unit?.travelYaw ?? row.yaw;
  if (!detailed) {
    const compact = scale < 9;
    const radius = compact
      ? 3 / scale
      : Math.max(0.39, Math.min(0.6, 5.7 / scale));
    ctx.fillStyle = compact ? color : dark ? "#1c1c1e" : "#fff";
    ctx.lineWidth = selected
      ? Math.max(2 / scale, radius * 0.25)
      : Math.max(1.2 / scale, radius * 0.18);
    ctx.strokeStyle =
      selected && row.phase !== "held"
        ? highlight
        : compact
          ? dark
            ? "#1c1c1e"
            : "#fff"
          : color;
    drawBody(ctx, model, radius);
    ctx.rotate(-direction);
    if (compact) {
      ctx.fillStyle = dark ? "#161618" : "#fff";
      ctx.beginPath();
      ctx.moveTo(radius * 0.85, 0);
      ctx.lineTo(-radius * 0.4, -radius * 0.5);
      ctx.lineTo(-radius * 0.4, radius * 0.5);
      ctx.fill();
      return;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(radius * 0.84, 0);
    ctx.lineTo(0, -radius * 0.35);
    ctx.lineTo(radius * 0.21, 0);
    ctx.lineTo(0, radius * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.2 / scale, radius * 0.25), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const size = Math.max(0.44, Math.min(0.7, 4.5 / scale));
  ctx.fillStyle = color;
  ctx.strokeStyle = dark ? "#18181b" : "#fff";
  ctx.lineWidth = 1.25 / scale;
  drawBody(ctx, model, size);
  ctx.rotate(-row.yaw);
  ctx.fillStyle = "#fff";
  if (row.phase === "carry" && !unit && row.kind !== 0) {
    ctx.save();
    ctx.scale(0.85, 0.85);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-0.34, -0.275, 0.62, 0.55);
    ctx.fillStyle =
      row.kind === 1 ? "#507cca" : row.kind === 2 ? "#d96b25" : "#b88149";
    if (row.kind === 2) {
      for (const y of [-0.23, -0.04, 0.15]) ctx.fillRect(-0.3, y, 0.54, 0.085);
    } else {
      ctx.fillRect(-0.3, -0.23, 0.54, 0.46);
      ctx.fillStyle = "#ffe2a5";
      if (row.kind === 3)
        for (const x of [-0.18, 0.08]) ctx.fillRect(x, -0.23, 0.04, 0.46);
      else ctx.fillRect(-0.24, -0.16, 0.42, 0.32);
    }
    ctx.restore();
  } else if (unit?.model === "roller" || model === "G") {
    for (const col of [-0.48, 0, 0.48])
      ctx.fillRect(size * (col - 0.09), -size * 0.56, size * 0.18, size * 1.12);
  } else if (unit || model === "P") {
    ctx.fillRect(-size * 0.61, -size * 0.6, size * 0.24, size * 1.2);
    for (const side of [-1, 1])
      ctx.fillRect(
        -size * 0.4,
        size * (side * 0.47 - 0.11),
        size * 1.04,
        size * 0.22,
      );
    if (unit?.reach) {
      const zone = centerZones[unit.zone];
      ctx.fillStyle = dark ? "#ffbe54" : "#a84c04";
      for (const edge of [-1, 1])
        ctx.fillRect(
          edge * 0.1 - 0.034,
          0,
          0.068,
          -unit.reach * zone.sx * zone.sy,
        );
    }
  } else {
    // Lift deck with a recessed centre.
    ctx.lineWidth = Math.max(1.25 / scale, size * 0.14);
    ctx.strokeStyle = "#fff";
    ctx.beginPath();
    ctx.roundRect(
      -size * 0.54,
      -size * 0.46,
      size * 1.08,
      size * 0.92,
      size * 0.17,
    );
    ctx.stroke();
  }
  if (unit) ctx.rotate(row.yaw - direction);
  ctx.fillStyle = highlight;
  ctx.beginPath();
  ctx.moveTo(1.27 * size, 0);
  ctx.lineTo(0.75 * size, -0.38 * size);
  ctx.lineTo(0.75 * size, 0.38 * size);
  ctx.fill();
}
