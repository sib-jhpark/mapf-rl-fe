import type { MapNodeType } from "../../domain/map/types.ts";
import {
  W,
  H,
  belts,
  blocks,
  groups,
  slots,
  chargers,
  inbound,
  desks,
  ports,
  buffers,
  islands,
  operatorY,
  portSymbol,
} from "../../domain/map/fulfillment.ts";
import { drawMapNode } from "../map/drawMapNode.ts";
import { belt, rack, charger } from "./centerPaint.ts";

type Brush = CanvasRenderingContext2D;
function truck(ctx: Brush, x: number, top: boolean, color: string) {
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
function operator(ctx: Brush, x: number, detailed: boolean) {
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

// The three views use the same slab. The physical model supplies its own
// equipment over the floor markings, and Control uses the Operations glyphs.
export function paintFulfillment(
  ctx: Brush,
  style: "classic" | "control" | "slab",
  dark = false,
  detailed = false,
) {
  const ops = style === "control",
    physical = style === "slab";
  const ground = ops
    ? dark
      ? "#161618"
      : "#fbfbfd"
    : dark
      ? "#354253"
      : "#e6ecf2";
  const line = dark ? "#809ab6" : "#91a3b6";
  const warm = dark ? "#fbbf24" : "#d77a11",
    cool = dark ? "#22d3ee" : "#07869d";
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, H - y - h, w, h);
  }
  function glyph(x: number, y: number, type: MapNodeType) {
    const px = detailed ? 32 : 18;
    ctx.save();
    ctx.scale(1 / px, 1 / px);
    drawMapNode(ctx, type, x * px, (H - 1 - y) * px, px, px, dark);
    ctx.restore();
  }
  ctx.save();
  if (!physical) {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = ops ? 0.025 : 0.032;
    ctx.strokeStyle = ops
      ? dark
        ? "#ffffff10"
        : "#00000010"
      : dark
        ? "#a2b9d340"
        : "#778ba54d";
    ctx.beginPath();
    const interval = ops ? 1 : 3;
    for (let x = 0; x <= W; x += interval) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += interval) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();
  }
  rect(0, 0, W, 12, warm + "16");
  rect(0, 82, W, 18, cool + "14");
  for (const [y, color] of [
    [15, "#0071e3"],
    [30, "#0071e3"],
    [48, "#f59e0b"],
    [60, "#f59e0b"],
    [77, "#10b981"],
  ] as const)
    rect(2, y, W - 4, 1, color + (physical ? "44" : dark ? "20" : "12"));
  for (const { x, y, w, h, kind } of blocks) {
    if (kind === "column" || kind === "guard")
      rect(x, y, w, h, dark ? "#516478" : "#9badbd");
    if (kind === "emptyStorage" || kind === "R9" || kind === "R12")
      rect(x, y, w, h, line + "72");
  }
  for (const { x, end } of islands) {
    if (ops) {
      rect(x, operatorY, end - x, 1, warm + "35");
      for (const offset of [0, 0.94])
        rect(x, operatorY + offset, end - x, 0.06, warm + "a8");
    } else rect(x, 51, end - x, 7, warm + "32");
  }
  if (ops) {
    for (const { x } of buffers) {
      rect(x, operatorY + 1, 11, 1, cool + "22");
      rect(x, operatorY - 1, 11, 1, warm + "22");
    }
    for (const { x } of desks) {
      rect(x, operatorY + 1, 2, 1, cool + "35");
      rect(x, operatorY - 1, 1, 1, warm + "35");
    }
  }
  rect(61, 54, 2, 1, "#ffd25794");
  for (const { x, y, type, kind } of Object.values(ports)) {
    const color = type === "G" ? cool : kind === "parking" ? "#64748b" : warm;
    if (ops && kind !== "charge") glyph(x, y, portSymbol(kind));
    else {
      rect(x + 0.05, y + 0.05, 0.9, 0.9, color + "38");
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.065;
      ctx.strokeRect(x + 0.07, H - y - 0.93, 0.86, 0.86);
    }
  }
  if (physical) {
    ctx.restore();
    return;
  }
  for (const { x, y, w, h, receiving } of belts) {
    const color = receiving ? warm : cool;
    if (ops) {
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
    } else belt(ctx, color, x + 0.5, H - y - h + 0.5, Math.max(w, h), w === 1);
  }
  for (const x of inbound) {
    truck(ctx, x, true, cool);
    truck(ctx, x, false, warm);
    for (const y of [4, 95])
      for (const side of [-1, 1])
        for (let u = 0; u < 3; u++)
          for (let v = 0; v < 2; v++) {
            const px = x + side * (3 + u * 1.1);
            rect(px, y + v, 0.9, 0.88, "#c48f55");
            rect(px + 0.37, y + v, 0.16, 0.88, "#ffdfae");
          }
  }
  if (ops) for (const p of slots) glyph(p.x, p.y, "rack");
  else
    for (const { x, y, w, type } of groups)
      for (let i = 0; i < w; i++)
        if (type === "P" || i % 4 < 2) rack(ctx, x + i + 0.5, H - y - 9.5, 10);
  for (const { x } of desks) {
    if (ops) {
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
      operator(ctx, x, detailed);
      continue;
    }
    for (const side of [-1, 1])
      rect(x - 2, 51.46 + side * 0.36, 5, 0.08, "#677a8f");
    rect(x - 2, 52, 1, operatorY - 51, "#607286");
    rect(x - 1, operatorY, 1, 1, "#677a8f");
    for (let y = 52.1; y < operatorY + 1; y += 0.18)
      rect(x - 1.91, y, 0.82, 0.105, "#b5c3d1");
    operator(ctx, x, detailed);
  }
  for (const c of chargers) {
    if (ops) glyph(c.x, c.y, "charger");
    else
      charger(
        ctx,
        c.x + 0.5,
        H - c.y - 0.5,
        c.type === "G" ? cool : c.type === "P" ? warm : "#08796c",
        c.type,
      );
    rect(c.x, c.y + 1, 1, 1, line);
  }
  ctx.strokeStyle = line;
  ctx.lineWidth = 0.14;
  ctx.strokeRect(0, 0, W, H);
  ctx.restore();
}

// Offset the camera at the edges to frame the entire charging bank and
// show the opposite handoff face as a vehicle approaches an operator.
export function fulfillmentFocus(target: { x: number; y: number }) {
  const edge = Math.min(target.x, W - target.x);
  const y = H - target.y - 0.5;
  const nearEdge = Math.max(0, 1 - edge / 9);
  const desk = Math.max(0, 1 - Math.abs(y - 54) / 9);
  const bank = Math.max(0, 1 - Math.abs(y - 72) / 10);
  return {
    x: target.x + (target.x < W / 2 ? 1 : -1) * 6 * nearEdge,
    y: target.y + (y - 54) * desk + (y - 72) * bank * nearEdge,
  };
}

// Keep signage legible on the 120 m overview without growing it to full
// cell size in the close follow view.
export function fulfillmentLabels(
  ctx: Brush,
  scale: number,
  dark: boolean,
  ko: boolean,
) {
  const warm = dark ? "#ffc170" : "#a65307",
    cool = dark ? "#67e8f9" : "#0e7490",
    ink = dark ? "#e5efff" : "#243d59";
  const size = Math.max(9, Math.min(14, scale * 1.6));
  ctx.save();
  ctx.scale(1 / scale, 1 / scale);
  ctx.font = "bold " + size + "px system-ui,sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  function tag(
    x: number,
    y: number,
    text: string,
    color: string,
    solid = false,
  ) {
    const u = x * scale,
      v = (H - y) * scale;
    if (solid) {
      const w = ctx.measureText(text).width + size;
      ctx.fillStyle = dark ? "#182232ee" : "#f8fafff2";
      ctx.beginPath();
      ctx.roundRect(u - w / 2, v - size * 0.71, w, size * 1.42, 3);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.fillText(text, u, v);
  }
  for (const [i, x] of inbound.entries()) {
    tag(x + Math.max(6, 25 / scale), 97.9, "OUT " + (i + 1), cool);
    tag(x + Math.max(6, 25 / scale), 2.1, "IN " + (i + 1), warm);
  }
  for (const { x, y, w, zone, type } of groups) {
    const text =
      scale < 3.35
        ? ""
        : ko
          ? type === "P"
            ? " 고층랙"
            : " 이동랙"
          : type === "P"
            ? " High bay"
            : " Mobile";
    tag(x + w / 2, y + 5, zone + text, ink, true);
  }
  for (const b of buffers) {
    tag(
      b.x + 5.5,
      operatorY + 0.5,
      b.zone + (ko ? " 대기" : " Buffer"),
      ink,
      true,
    );
    if (scale > 10) {
      tag(b.x + 5.5, operatorY + 2.8, "AGV", cool);
      tag(b.x + 5.5, operatorY - 1.8, "AMR", warm);
    }
  }
  for (const { zone, x, end } of islands) {
    const compact = scale < 10;
    tag((x + end) / 2, operatorY + 0.5, zone, warm, true);
    if (!compact)
      for (const d of desks.filter((d) => d.zone === zone)) {
        tag(
          d.x + 1,
          operatorY + 2.95,
          d.id + (ko ? " 인수 ① ②" : " Pickup 1 / 2"),
          cool,
          true,
        );
        tag(
          d.x + 1.5,
          operatorY - 1.95,
          ko ? "반입  ·  회수" : "Drop  ·  Return",
          ink,
          true,
        );
      }
  }
  tag(
    60,
    70.5,
    scale < 3.5 ? "AGV" : ko ? "AGV 분류" : "AGV sorting",
    cool,
    true,
  );
  for (const side of [1, -1]) {
    const x = side === 1 ? 0 : W;
    tag(
      x + side * (3.1 + (size * 2.25) / scale),
      74.9,
      scale < 2.8 ? "AGV" : ko ? "AGV 충전" : "AGV charge",
      cool,
      true,
    );
    if (scale > 10 && scale <= 20)
      for (const [t, y] of [
        ["P", 19],
        ["M", 33],
      ] as const)
        tag(x + side * 4.3, y, t + (ko ? " 충전" : " charge"), ink, true);
    if (scale > 20)
      for (const c of chargers)
        if ((c.x === 0) === (side === 1))
          tag(x + side * 3.42, c.y + 0.5, c.name, ink, true);
  }
  ctx.restore();
}
