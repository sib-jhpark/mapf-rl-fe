import type { MapNodeType } from "../../domain/map/types.ts";
import { paintLoops } from "./previewLanes.ts";
import {
  centerDepth,
  centerZones,
  chargers,
  coreX,
  coreY,
  lines,
  outside,
  rackColumns,
  serviceGap,
  tableY,
} from "./centerLayout.ts";

type Brush = CanvasRenderingContext2D;

const inbound = "#ac5407";
const outbound = "#067c93";
const chargerColors = { low: "#08796c", roller: "#11769c", stacker: "#ac5407" };

export function belt(
  ctx: Brush,
  color: string,
  x: number,
  y: number,
  length: number,
  vertical = false,
) {
  ctx.save();
  ctx.translate(x, y);
  if (vertical) ctx.rotate(Math.PI / 2);
  ctx.fillStyle = color;
  ctx.fillRect(-0.5, -0.43, length, 0.86);
  ctx.fillStyle = "#3f4b52";
  ctx.fillRect(-0.5, -0.33, length, 0.66);
  ctx.fillStyle = "#adbbc0";
  for (let step = 0; step < length - 0.1; step += 0.147)
    ctx.fillRect(-0.43 + step, -0.29, 0.092, 0.58);
  ctx.restore();
}

export function rack(ctx: Brush, u: number, row: number, count: number) {
  ctx.fillStyle = "#2e4056";
  ctx.fillRect(u - 0.49, row - 0.49, 0.98, count - 0.02);
  for (let v = row; v < row + count; v++) {
    ctx.fillStyle = "#b7c8da";
    ctx.fillRect(u - 0.33, v - 0.39, 0.66, 0.78);
    ctx.fillStyle = "#819bba";
    ctx.fillRect(u - 0.09, v - 0.39, 0.18, 0.78);
  }
  ctx.fillStyle = "#5491c6";
  for (const offset of [-0.45, 0.36])
    ctx.fillRect(u + offset, row - 0.48, 0.09, count - 0.04);
}

function berth(ctx: Brush, x: number, y: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.055;
  ctx.strokeRect(x - 0.44, y - 0.44, 0.88, 0.88);
}

export function charger(
  ctx: Brush,
  x: number,
  y: number,
  color: string,
  id: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.fillRect(-0.45, -0.45, 0.9, 0.9);
  ctx.scale(0.01, 0.01);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 36px monospace";
  ctx.fillStyle = "#fff";
  ctx.fillText(id, 0, 0);
  ctx.restore();
}

// Draw the same equipment as the floor, in a single 24px legend cell.
export function drawPlanSample(ctx: Brush, type: MapNodeType) {
  ctx.save();
  ctx.translate(12, 12);
  ctx.scale(22, 22);
  switch (type) {
    case "pick":
    case "place":
      belt(ctx, type === "pick" ? inbound : outbound, 0, 0, 1);
      break;
    case "rack":
      rack(ctx, 0, 0, 1);
      break;
    case "charger":
      charger(ctx, 0, 0, chargerColors.low, "L1");
      break;
    case "buffer":
      berth(ctx, 0, 0, inbound);
      break;
  }
  ctx.restore();
}

// Both canvases are north-up. Transform the paint, then unmirror the type.
export function paintCenter(ctx: Brush, plan = false, dark = false) {
  ctx.save();
  ctx.translate(coreX, coreY);
  paintLoops(ctx, 14 + serviceGap, plan, serviceGap);
  ctx.restore();
  for (const zone of centerZones) {
    const [x, y] = zone.cell(0, 0);
    ctx.save();
    ctx.translate(x + 0.5, centerDepth - y - 0.5);
    ctx.scale(zone.sx, -zone.sy);
    function label(
      x: number,
      y: number,
      text: string,
      width: number,
      color: string,
      size = 0.42,
    ) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(zone.sx * 0.01, -zone.sy * 0.01);
      ctx.fillStyle = color;
      ctx.fillRect(-50 * width, -size * 80, 100 * width, size * 160);
      ctx.font = "bold " + Math.round(size * 100) + "px sans-serif";
      ctx.fillStyle = "#fff";
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(text, 0, 1);
      ctx.restore();
    }
    function arrow(x: number, y: number, angle: number) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = plan ? (dark ? "#a8b8c9" : "#62748b") : "#edf6ff";
      for (const dx of [-0.13, 0.13]) {
        ctx.beginPath();
        ctx.moveTo(dx - 0.09, -0.21);
        ctx.lineTo(dx + 0.11, 0);
        ctx.lineTo(dx - 0.09, 0.21);
        ctx.stroke();
      }
      ctx.restore();
    }
    const color = zone.incoming ? inbound : outbound;
    for (const { aisle, table, shuttle, tip, row, door } of lines) {
      ctx.strokeStyle = plan ? "#f4f8fc" : "#eef7ffcc";
      ctx.lineWidth = 0.055;
      ctx.setLineDash([0.38, 0.28]);
      ctx.beginPath();
      ctx.moveTo(table, 8);
      ctx.lineTo(table, 15.8);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const v of [9, 12, 15]) {
        arrow(aisle, v, (zone.sy * Math.PI) / 2);
        arrow(shuttle, v, (-zone.sy * Math.PI) / 2);
      }
      for (let u = tip + 2; u < door - 0.5; u += 3)
        arrow(u, row + 0.85, zone.incoming ? Math.PI : 0);
      arrow(door + 0.85, 0.7, (zone.sy * Math.PI) / 2);
      for (const u of [aisle, shuttle]) berth(ctx, u, tableY, color);
      if (plan) {
        belt(ctx, color, table, tableY, 1);
        belt(ctx, color, tip, row, door - tip + 1);
        belt(ctx, color, door, outside, row - outside, true);
      }
    }
    if (plan) {
      for (const u of rackColumns) rack(ctx, u, 8, 8);
      for (const bay of zone.bays)
        label(bay.x, bay.y, "L" + bay.level, 0.87, "#284b72", 0.34);
    }
    ctx.restore();
  }
  for (const { id, model, x, y, dockY } of chargers) {
    const color = chargerColors[model];
    ctx.fillStyle = color + "40";
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.055;
    ctx.fillRect(x + 0.04, centerDepth - dockY - 0.96, 0.92, 0.92);
    ctx.strokeRect(x + 0.04, centerDepth - dockY - 0.96, 0.92, 0.92);
    if (plan) charger(ctx, x + 0.5, centerDepth - y - 0.5, color, id);
  }
}
