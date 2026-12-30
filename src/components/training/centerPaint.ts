import { paintLoops } from "./previewLanes.ts";
import {
  beltEnd,
  beltStart,
  centerDepth,
  centerZones,
  coreX,
  coreY,
  inbound,
  outbound,
  rackColumns,
} from "./centerLayout.ts";

type Brush = CanvasRenderingContext2D;

// Both canvases are north-up. Transform the paint, then unmirror the type.
export function paintCenter(ctx: Brush, plan = false) {
  ctx.save();
  ctx.translate(coreX, coreY);
  paintLoops(ctx, 14, plan);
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
      ctx.strokeStyle = plan ? "#717772" : "#f8f8ef";
      for (const dx of [-0.13, 0.13]) {
        ctx.beginPath();
        ctx.moveTo(dx - 0.09, -0.21);
        ctx.lineTo(dx + 0.11, 0);
        ctx.lineTo(dx - 0.09, 0.21);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Wide return lanes keep a moving stacker clear of a raised carriage.
    ctx.strokeStyle = plan ? "#f9f9f5" : "#fffdf3cc";
    ctx.lineWidth = 0.055;
    ctx.setLineDash([0.38, 0.28]);
    for (const u of [5, 10]) {
      ctx.beginPath();
      ctx.moveTo(u, 8);
      ctx.lineTo(u, 15.8);
      ctx.stroke();
      for (const v of [9, 12, 15]) {
        arrow(u - 1, v, Math.PI / 2);
        arrow(u + 1, v, -Math.PI / 2);
      }
    }
    ctx.setLineDash([]);
    for (const u of [4, 11]) {
      const tile = u === 4 ? 3 : 12;
      ctx.fillStyle = "#08796c48";
      ctx.fillRect(u - 0.47, 3.43, 0.94, 1.14);
      ctx.strokeStyle = "#08796c";
      ctx.lineWidth = 0.066;
      ctx.strokeRect(u - 0.47, 3.43, 0.94, 1.14);
      ctx.fillStyle = "#08796c";
      ctx.beginPath();
      ctx.moveTo(u + 0.03, 4.39);
      ctx.lineTo(u - 0.24, 3.94);
      ctx.lineTo(u, 3.94);
      ctx.lineTo(u - 0.03, 3.61);
      ctx.lineTo(u + 0.24, 4.07);
      ctx.lineTo(u, 4.07);
      ctx.closePath();
      ctx.fill();
      if (plan) {
        ctx.fillStyle = "#183d3b";
        ctx.fillRect(tile - 0.42, 3.57, 0.84, 0.86);
        ctx.fillStyle = "#53e1b8";
        ctx.fillRect(tile - 0.22, 3.68, 0.44, 0.64);
      }
    }
    ctx.lineWidth = 0.046;
    ctx.strokeStyle = plan ? "#fff" : "#fbfaf0";
    ctx.beginPath();
    ctx.roundRect(5.5, 1.5, 6, 5, 0.45);
    ctx.stroke();
    label(7.5, 4, zone.id, 2.65, "#424a4a", 0.76);
    label(18.8, 4, zone.id + "   /   CONVEYOR", 7.4, "#3a4547", 0.58);
    for (const line of [inbound, outbound]) {
      const incoming = line === inbound;
      const color = incoming ? "#147768" : "#ad4b1b";
      const angle = incoming ? Math.PI : 0;
      for (const u of [7.8, 9.3]) arrow(u, line, angle);
      for (const u of [16, 20, 24])
        arrow(u, line + (incoming ? -0.87 : 0.87), angle);
      label(
        13.45,
        line + (incoming ? -0.91 : 0.91),
        incoming ? "IN" : "OUT",
        2.45,
        color,
      );
      for (const u of [4, 6, 11]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 0.055;
        ctx.strokeRect(u - 0.44, line - 0.44, 0.88, 0.88);
      }
      if (plan) {
        for (const [a, b] of [
          [5, 5],
          [beltStart, beltEnd],
        ]) {
          const length = b - a + 0.94;
          ctx.fillStyle = color;
          ctx.fillRect(a - 0.47, line - 0.43, length, 0.86);
          ctx.fillStyle = "#3f4b52";
          ctx.fillRect(a - 0.47, line - 0.33, length, 0.66);
          ctx.fillStyle = "#adbbc0";
          for (let step = 0; step < length - 0.1; step += 0.147)
            ctx.fillRect(a - 0.43 + step, line - 0.29, 0.092, 0.58);
        }
        label(beltEnd, line, incoming ? "IN" : "OUT", 1.18, color, 0.35);
      }
    }
    if (plan) {
      for (const u of rackColumns) {
        ctx.fillStyle = "#293e4a";
        ctx.fillRect(u - 0.49, 7.51, 0.98, 7.98);
        for (let v = 8; v <= 15; v++) {
          ctx.fillStyle = "#bdc8cd";
          ctx.fillRect(u - 0.33, v - 0.39, 0.66, 0.78);
          ctx.fillStyle = "#94a3ad";
          ctx.fillRect(u - 0.09, v - 0.39, 0.18, 0.78);
        }
        ctx.fillStyle = "#dc702e";
        for (const offset of [-0.45, 0.36])
          ctx.fillRect(u + offset, 7.52, 0.09, 7.96);
      }
      for (const bay of zone.bays)
        label(bay.x, bay.y, "L" + bay.level, 0.87, "#284b72", 0.34);
    }
    ctx.restore();
  }
}
