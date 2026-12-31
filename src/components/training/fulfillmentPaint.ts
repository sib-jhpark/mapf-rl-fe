import { dock, operator } from "../map/facilityPaint.ts";
import {
  W,
  H,
  belts,
  blocks,
  groups,
  chargers,
  inbound,
  desks,
  ports,
  buffers,
  islands,
  operatorY,
} from "../../domain/map/fulfillment.ts";
import { belt, rack, charger } from "./centerPaint.ts";

type Brush = CanvasRenderingContext2D;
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
    if (!ops || kind === "charge") {
      rect(x + 0.05, y + 0.05, 0.9, 0.9, color + "38");
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.065;
      ctx.strokeRect(x + 0.07, H - y - 0.93, 0.86, 0.86);
    }
  }
  if (ops) {
    for (const c of chargers) rect(c.x, c.y + 1, 1, 1, line);
  } else if (physical) {
    ctx.restore();
    return;
  } else {
    for (const { x, y, w, h, receiving } of belts) {
      const color = receiving ? warm : cool;
      belt(ctx, color, x + 0.5, H - y - h + 0.5, Math.max(w, h), w === 1);
    }
    for (const x of inbound) dock(ctx, H, x, warm, cool);
    for (const { x, y, w } of groups)
      for (let i = 0; i < w; i++)
        if (i % 4 < 2) rack(ctx, x + i + 0.5, H - y - 9.5, 10);
    for (const { x } of desks) {
      for (const side of [-1, 1])
        rect(x - 2, 51.46 + side * 0.36, 5, 0.08, "#677a8f");
      rect(x - 2, 52, 1, operatorY - 51, "#607286");
      rect(x - 1, operatorY, 1, 1, "#677a8f");
      for (let y = 52.1; y < operatorY + 1; y += 0.18)
        rect(x - 1.91, y, 0.82, 0.105, "#b5c3d1");
      operator(ctx, H, operatorY, x, detailed);
    }
    for (const c of chargers) {
      charger(
        ctx,
        c.x + 0.5,
        H - c.y - 0.5,
        c.type === "G" ? cool : c.type === "P" ? warm : "#08796c",
        c.type,
      );
      rect(c.x, c.y + 1, 1, 1, line);
    }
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
