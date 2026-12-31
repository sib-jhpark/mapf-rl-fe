import { drawMapNode } from "../map/drawMapNode.ts";
import type { FacilityLayout } from "./facilityLayout.ts";

type Brush = CanvasRenderingContext2D;
function truck(ctx: Brush, H: number, x: number, top: boolean, color: string) {
  ctx.save();
  ctx.translate(x + 0.5, top ? 0 : H);
  ctx.scale(1, top ? -1 : 1);
  ctx.fillStyle = "#243448";
  for (const d of [-1, 1])
    for (const y of [1, 2, 5.4, 7.3])
      ctx.fillRect(d * 1.45 - 0.19, y, 0.38, 0.86);
  ctx.fillStyle = "#d7e0eb";
  ctx.fillRect(-1.4, 0, 2.8, 6.3);
  ctx.strokeStyle = "#738497";
  ctx.lineWidth = 0.16;
  ctx.strokeRect(-1.4, 0, 2.8, 6.3);
  ctx.fillStyle = "#aebdce";
  for (let i = 1; i < 12; i++) ctx.fillRect(-1.2, i * 0.51, 2.4, 0.08);
  ctx.fillStyle = color;
  ctx.fillRect(-1.4, 6.6, 2.8, 2.15);
  ctx.fillStyle = "#243448";
  ctx.fillRect(-1.14, 7.9, 2.28, 0.55);
  ctx.fillRect(-1.92, -0.15, 3.84, 0.3);
  ctx.restore();
}
export function operator(
  ctx: Brush,
  H: number,
  operatorY: number,
  x: number,
  detailed: boolean,
) {
  ctx.save();
  ctx.translate(x + 0.5, H - operatorY - 0.5);
  const size = detailed ? 0.55 : 0.64;
  ctx.scale(size, size);
  ctx.fillStyle = "#213953";
  ctx.beginPath();
  ctx.roundRect(-0.82, -0.44, 1.64, 0.88, 0.3);
  ctx.fill();
  for (const d of [-1, 1]) {
    ctx.fillStyle = "#fb9520";
    ctx.fillRect(d * 0.57 - 0.08, -0.4, 0.16, 0.8);
    ctx.fillStyle = "#273b57";
    ctx.fillRect(d * 0.7 - 0.095, -0.84, 0.19, 0.74);
  }
  ctx.fillStyle = "#ffbf36";
  ctx.beginPath();
  ctx.arc(0, 0, 0.54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#624416";
  ctx.lineWidth = 0.07;
  ctx.stroke();
  ctx.fillStyle = "#fff1be";
  ctx.fillRect(-0.46, -0.26, 0.92, 0.1);
  ctx.restore();
}

// The same north-up equipment pass serves previews, live samples and recordings.
// Coordinates remain in metres until a glyph needs its pixel-sized stroke widths.
export function paintFacilities(
  ctx: Brush,
  plan: FacilityLayout,
  dark: boolean,
  detailed: boolean,
) {
  const { width: W, height: H } = plan;
  const line = dark ? "#809ab6" : "#91a3b6";
  const warm = dark ? "#fbbf24" : "#d77a11",
    cool = dark ? "#22d3ee" : "#07869d";
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, H - y - h, w, h);
  }

  ctx.save();
  for (const { x, y, w, h, receiving } of plan.conveyors) {
    const color = receiving ? warm : cool;
    rect(x, y, w, h, color + "44");
    ctx.lineWidth = 0.09;
    ctx.strokeStyle = color;
    ctx.strokeRect(x + 0.05, H - y - h + 0.05, w - 0.1, h - 0.1);
    if (detailed)
      for (let u = 0.15; u < Math.max(w, h); u += 0.17)
        rect(
          x + (w === 1 ? 0.1 : u),
          y + (h === 1 ? 0.1 : u),
          w === 1 ? 0.8 : 0.035,
          h === 1 ? 0.8 : 0.035,
          line + "ab",
        );
  }
  for (const x of plan.docks) dock(ctx, H, x, warm, cool);
  for (const { x, y: operatorY } of plan.benches) {
    // Bench with a parcel mat, barcode and handheld scanner beside the worker.
    rect(x + 1, operatorY + 0.02, 1.9, 0.96, "#42566b");
    rect(x + 1.08, operatorY + 0.1, 1.74, 0.8, "#bac8d4");
    rect(x + 1.15, operatorY + 0.18, 0.7, 0.64, "#708294");
    rect(x + 1.94, operatorY + 0.22, 0.44, 0.56, "#ffffff");
    for (const n of [0, 2, 3, 5, 7])
      rect(x + 1.98 + n * 0.045, operatorY + 0.3, 0.03, 0.4, "#13283f");
    rect(x + 2.56, operatorY + 0.19, 0.14, 0.47, "#263b53");
    rect(x + 2.44, operatorY + 0.49, 0.37, 0.26, "#263b53");
    rect(x + 2.44, operatorY + 0.52, 0.05, 0.2, "#34d399");
    operator(ctx, H, operatorY, x, detailed);
  }
  const px = detailed ? 32 : 18;
  ctx.scale(1 / px, 1 / px);
  for (const [index, symbol] of plan.symbols)
    drawMapNode(
      ctx,
      symbol,
      (index % W) * px,
      Math.floor(index / W) * px,
      px,
      px,
      dark,
    );
  ctx.fillStyle = "#0891b2";
  ctx.font = "bold " + px * 0.76 + "px sans-serif";
  for (const { x, y, arrow } of plan.headings)
    ctx.fillText(arrow, (x + 0.15) * px, (H - y - 0.22) * px);
  ctx.restore();
}

export function dock(
  ctx: Brush,
  H: number,
  x: number,
  warm: string,
  cool: string,
) {
  truck(ctx, H, x, true, cool);
  truck(ctx, H, x, false, warm);
  for (const y of [4, H - 5])
    for (const side of [-1, 1])
      for (let u = 0; u < 3; u++)
        for (let v = 0; v < 2; v++) {
          const px = x + side * (3 + u * 1.1);
          ctx.fillStyle = "#c48f55";
          ctx.fillRect(px, H - y - v - 0.88, 0.9, 0.88);
          ctx.fillStyle = "#ffdfae";
          ctx.fillRect(px + 0.37, H - y - v - 0.88, 0.16, 0.88);
        }
}
