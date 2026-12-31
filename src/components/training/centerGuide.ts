import type { FacilitySymbol } from "../map/drawMapNode.ts";
import {
  centerDepth,
  centerWidth,
  centerZones,
  chargers,
  equipmentAt,
  lines,
  tableY,
  type Cell,
} from "./centerLayout.ts";

// Positions use the same south-origin cell centres as the warehouse equipment.
type Station = { cell: Cell; type: "pick" | "place" | "buffer" | "charger" };
export const centerStations: Station[] = [
  ...chargers.map(({ x, y }): Station => ({ cell: [x, y], type: "charger" })),
  ...centerZones.flatMap((zone) =>
    lines.flatMap(({ table, shuttle }): Station[] => [
      {
        cell: zone.cell(table, tableY),
        type: zone.incoming ? "pick" : "place",
      },
      { cell: zone.cell(shuttle, tableY), type: "buffer" },
    ]),
  ),
];

export function centerRackCells(free: Cell[]) {
  const open = new Set(free.map(([x, y]) => y * centerWidth + x));
  const racks: Cell[] = [];
  for (let y = 0; y < centerDepth; y++)
    for (let x = 0; x < centerWidth; x++) {
      if (open.has(y * centerWidth + x)) continue;
      const kind = equipmentAt(x, y);
      if (!kind || kind === "bay") racks.push([x, y]);
    }
  return racks;
}

export function bindGuideHover(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  hover: (type?: FacilitySymbol) => void,
  hit: (x: number, y: number) => FacilitySymbol | undefined,
) {
  let hovered: FacilitySymbol | undefined;
  function show(type?: FacilitySymbol) {
    if (type === hovered) return;
    hovered = type;
    hover(type);
  }
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (!event.buttons && event.pointerType !== "touch")
        show(hit(event.offsetX, event.offsetY));
    },
    { signal },
  );
  for (const event of ["pointerleave", "pointerdown", "wheel"])
    canvas.addEventListener(event, () => show(), { signal });
}

export const centerCaptions = [
  {
    row: centerDepth - 1 - tableY,
    ko: "출고 컨베이어",
    en: "Outbound conveyor",
    light: "#0e7490",
    dark: "#67e8f9",
  },
  {
    row: tableY,
    ko: "입고 컨베이어",
    en: "Inbound conveyor",
    light: "#a65307",
    dark: "#fbbf24",
  },
  {
    row: (centerDepth - 1) / 2,
    ko: "충전 구역",
    en: "Charging area",
    light: "#92400e",
    dark: "#fcd34d",
  },
];

export function drawFlowLabels(
  ctx: CanvasRenderingContext2D,
  scale: number,
  dark: boolean,
  ko: boolean,
) {
  if (scale < 8) return;
  ctx.save();
  ctx.scale(1 / scale, 1 / scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = Math.max(10, Math.min(15, Math.round(scale * 0.8)));
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const x = (centerWidth * scale) / 2;
  for (const caption of centerCaptions) {
    const y = (centerDepth - caption.row - 0.5) * scale;
    const text = ko ? caption.ko : caption.en;
    ctx.fillStyle = dark ? caption.dark : caption.light;
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}
