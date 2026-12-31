import type { MapNodeType } from "../../domain/map/types.ts";

// Tray arrows distinguish pickup and drop-off from travel arrows on graph edges.
const glyphs = {
  pick: "M4 16V20H20V16 M12 15V4 M6.5 9.5L12 4L17.5 9.5",
  place: "M4 16V20H20V16 M12 3V15 M6.5 9.5L12 15L17.5 9.5",
  chute: "M3 4H21L15 12V18L9 21V12Z",
  charger: "M14 1L3 14H10L8 23L21 9H14L16 1Z",
};
const paths: Partial<Record<keyof typeof glyphs, Path2D>> = {};

const colors = {
  pick: ["#F59E0B", "#FBBF24", "#B45309"],
  place: ["#06B6D4", "#22D3EE", "#0E7490"],
  chute: ["#10B981", "#34D399", "#047857"],
  charger: ["#F59E0B", "#FBBF24", "#B45309"],
  buffer: ["#8B5CF6", "#A78BFA", "#7C3AED"],
};

// Display-only variants keep the operational topology contract unchanged.
export type FacilitySymbol = MapNodeType | "mobileRack" | "highBay";

export function drawMapNode(
  bgCtx: CanvasRenderingContext2D,
  type: FacilitySymbol,
  x: number,
  y: number,
  cellW: number,
  cellH: number,
  isDark: boolean,
) {
  const cellMin = Math.min(cellW, cellH);
  const isCompact = cellMin < 22;
  if (type === "waypoint" || type === "pillar" || cellMin <= 0) return;
  const pad = Math.min(cellMin * 0.15, Math.max(1, cellMin * 0.08));
  bgCtx.save();
  if (type === "mobileRack" || type === "highBay") {
    bgCtx.translate(x, y);
    bgCtx.scale(cellW / 24, cellH / 24);
    const mobile = type === "mobileRack";
    const edge = mobile
      ? isDark
        ? "#5eead4"
        : "#0f766e"
      : isDark
        ? "#93c5fd"
        : "#1d4ed8";
    bgCtx.fillStyle = edge + "24";
    bgCtx.strokeStyle = edge;
    bgCtx.lineWidth = isCompact ? 2 : 1.6;
    bgCtx.beginPath();
    bgCtx.roundRect(3, 2, 18, mobile ? 14 : 20, mobile ? 4 : 1);
    bgCtx.fill();
    bgCtx.stroke();
    bgCtx.fillStyle = edge;
    if (mobile) {
      bgCtx.fillRect(6, 8, 12, 2);
      for (const u of [7, 17]) {
        bgCtx.beginPath();
        bgCtx.arc(u, 20, 2.4, 0, 2 * Math.PI);
        bgCtx.fill();
      }
    } else {
      for (const v of [6, 11, 16]) bgCtx.fillRect(3, v, 18, 2);
      bgCtx.fillRect(11, 2, 2, 20);
    }
  } else if (type !== "rack") {
    const symbol = type === "workstation" ? "place" : type;
    const [edge, bright, ink] = colors[symbol];
    bgCtx.fillStyle = edge + (isDark ? "29" : "1f");
    bgCtx.strokeStyle = isDark ? bright : edge;
    bgCtx.lineWidth = isCompact ? 1 : 1.4;
    if (symbol === "buffer") {
      const dash = Math.min(3, cellMin * 0.18);
      bgCtx.setLineDash([dash, dash * 0.75]);
    }
    bgCtx.beginPath();
    bgCtx.roundRect(
      x + pad,
      y + pad,
      cellW - 2 * pad,
      cellH - 2 * pad,
      Math.min(6, cellMin * 0.22),
    );
    bgCtx.fill();
    bgCtx.stroke();

    if (symbol !== "buffer") {
      const path = (paths[symbol] ??= new Path2D(glyphs[symbol]));
      const size = cellMin * (isCompact ? 0.72 : 0.64);
      bgCtx.translate(x + (cellW - size) / 2, y + (cellH - size) / 2);
      bgCtx.scale(size / 24, size / 24);
      bgCtx.fillStyle = bgCtx.strokeStyle = isDark ? bright : ink;
      bgCtx.lineCap = bgCtx.lineJoin = "round";
      bgCtx.lineWidth = isCompact ? 2.8 : 2.3;
      if (symbol === "charger") bgCtx.fill(path);
      else bgCtx.stroke(path);
    }
  } else {
    // Indigo 3D Tiered Storage Rack Pod
    const rw = cellW - pad * 2;
    const rh = cellH - pad * 2;
    const rx = x + pad;
    const ry = y + pad;

    // Outer Pod Enclosure Base
    bgCtx.fillStyle = isDark
      ? "rgba(99, 102, 241, 0.18)"
      : "rgba(99, 102, 241, 0.10)";
    bgCtx.beginPath();
    bgCtx.roundRect(rx, ry, rw, rh, Math.min(4, cellMin * 0.2));
    bgCtx.fill();

    // Metallic Outer Frame Outline
    bgCtx.lineWidth = isCompact ? 0.9 : 1.2;
    bgCtx.strokeStyle = isDark ? "#818CF8" : "#6366F1";
    bgCtx.stroke();

    // Tiered Shelf Dividers
    const tierH = rh / 3;
    bgCtx.strokeStyle = isDark
      ? "rgba(165, 180, 252, 0.4)"
      : "rgba(99, 102, 241, 0.35)";
    bgCtx.lineWidth = 0.8;
    bgCtx.beginPath();
    bgCtx.moveTo(rx + 2, ry + tierH);
    bgCtx.lineTo(rx + rw - 2, ry + tierH);
    bgCtx.moveTo(rx + 2, ry + tierH * 2);
    bgCtx.lineTo(rx + rw - 2, ry + tierH * 2);
    bgCtx.stroke();

    // Small Tote / Package Accents inside shelves
    bgCtx.fillStyle = isDark
      ? "rgba(99, 102, 241, 0.7)"
      : "rgba(99, 102, 241, 0.55)";
    bgCtx.fillRect(
      rx + 2,
      ry + 1.5,
      Math.max(2, rw * 0.42),
      Math.max(1, tierH - 2.5),
    );
    bgCtx.fillStyle = isDark
      ? "rgba(245, 158, 11, 0.7)"
      : "rgba(245, 158, 11, 0.55)";
    bgCtx.fillRect(
      rx + rw * 0.48,
      ry + tierH + 1.5,
      Math.max(2, rw * 0.42),
      Math.max(1, tierH - 2.5),
    );
  }

  bgCtx.restore();
}
