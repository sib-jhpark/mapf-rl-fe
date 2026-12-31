import {
  belts,
  chargers,
  desks,
  fulfillmentCells,
  H,
  inbound,
  operatorY,
  ports,
  portSymbol,
  slots,
  W,
} from "../../domain/map/fulfillment.ts";
import type { FacilitySymbol } from "./drawMapNode.ts";
import { centerRackCells, centerStations } from "../training/centerGuide.ts";
import {
  centerCells,
  centerDepth,
  centerWidth,
  centerZones,
  equipmentAt,
  lines,
  outside,
  type Cell,
} from "../training/centerLayout.ts";
import { isRackCell } from "../../utils/map/topology.ts";
import { grids } from "../training/experimentMap.ts";

export const rackSymbols = {
  R: "rack",
  M: "mobileRack",
  H: "highBay",
} as const;
export type RackSymbol = (typeof rackSymbols)[keyof typeof rackSymbols];
export function gridSymbol(c: string) {
  if (c === "R" || c === "M" || c === "H") return rackSymbols[c];
  if (c === "W") return "place";
}

// All equipment uses south-origin cell coordinates. The index is north-up,
// shared by the canvas, guide hover and keyboard / pointer inspection.
type Position = { x: number; y: number };
export class FacilityLayout {
  readonly symbols = new Map<number, FacilitySymbol>();
  readonly legend = new Set<FacilitySymbol>();
  readonly conveyors: typeof belts = [];
  readonly benches: Position[] = [];
  readonly docks: number[] = [];
  readonly headings: (Position & { arrow: string })[] = [];
  readonly width: number;
  readonly height: number;
  readonly profile: "fulfillment" | "center" | "grid";

  constructor(
    width: number,
    height: number,
    profile: FacilityLayout["profile"],
  ) {
    this.width = width;
    this.height = height;
    this.profile = profile;
  }
  add(x: number, y: number, symbol: FacilitySymbol) {
    this.symbols.set((this.height - 1 - y) * this.width + x, symbol);
    this.legend.add(symbol);
  }
}

function fulfillmentLayout() {
  const plan = new FacilityLayout(W, H, "fulfillment");
  for (const { x, y, type } of slots)
    plan.add(x, y, type === "P" ? "highBay" : "mobileRack");
  for (const { x, y, kind } of Object.values(ports))
    plan.add(x, y, portSymbol(kind));
  for (const { x, y } of chargers) plan.add(x, y, "charger");
  for (const { x } of desks) plan.benches.push({ x, y: operatorY });
  plan.conveyors.push(...belts);
  plan.docks.push(...inbound);
  return plan;
}

function distributionLayout() {
  const plan = new FacilityLayout(centerWidth, centerDepth, "center");
  for (const [x, y] of centerRackCells(centerCells))
    plan.add(x, y, equipmentAt(x, y) === "bay" ? "highBay" : "rack");
  for (const {
    cell: [x, y],
    type,
  } of centerStations)
    plan.add(x, y, type);
  for (const zone of centerZones)
    for (const { door, tip, row } of lines) {
      const [x, y] = zone.cell(door, row);
      const [left, bottom] = zone.cell(tip, outside);
      const receiving = zone.incoming;
      plan.conveyors.push(
        { x, y: Math.min(y, bottom), w: 1, h: row - outside + 1, receiving },
        { x: Math.min(x, left), y, w: door - tip + 1, h: 1, receiving },
      );
    }
  return plan;
}

const fc = fulfillmentLayout();
const center = distributionLayout();
const layouts = new WeakMap<Cell[], FacilityLayout>([
  [fulfillmentCells, fc],
  [centerCells, center],
]);

// Bind a static design only to its complete footprint. The API's raster has
// no equipment layer. Names, revisions and robot order cannot establish one.
function matches(rows: string[], plan: FacilityLayout, cells: Cell[]) {
  if (rows.length !== plan.height || rows[0].length !== plan.width)
    return false;
  let count = 0;
  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i < plan.width; i++) {
      const c = rows[j][i];
      if (c === "#") continue;
      const symbol = gridSymbol(c);
      if (symbol && (c !== "W" || !plan.symbols.has(j * plan.width + i)))
        return false;
      count++;
    }
  return (
    count === cells.length &&
    cells.every(([x, y]) => rows[plan.height - 1 - y][x] !== "#")
  );
}

export function facilityLayout(free: Cell[]) {
  const cached = layouts.get(free);
  if (cached) return cached;
  const grid = grids.get(free);
  if (!grid) return;
  const { rows } = grid;
  let plan: FacilityLayout;
  if (matches(rows, fc, fulfillmentCells)) plan = fc;
  else if (matches(rows, center, centerCells)) plan = center;
  else {
    plan = new FacilityLayout(rows[0].length, rows.length, "grid");
    rows.forEach((row, j) => {
      const y = rows.length - 1 - j;
      for (let x = 0; x < row.length; x++) {
        const c = row[x];
        const symbol = gridSymbol(c);
        if (symbol) plan.add(x, y, symbol);
        else if (
          grid.sourceMap &&
          c === "#" &&
          isRackCell(x, y, plan.width, plan.height).isRack
        )
          plan.add(x, y, "rack");
        else if ("^>v<".includes(c))
          plan.headings.push({ x, y, arrow: "↑→↓←"["^>v<".indexOf(c)] });
      }
    });
  }
  if (grid.sourceMap && plan.profile === "grid") {
    const { stations, buffers } = grid.sourceMap;
    for (const { column: x, row: y, type } of [
      ...stations,
      ...buffers.map((b) => ({ ...b, type: "buffer" as const })),
    ]) {
      const tile = rows[plan.height - 1 - y]?.[x];
      if (tile && ".^>v<W".includes(tile)) plan.add(x, y, type);
    }
  }
  layouts.set(free, plan);
  return plan;
}
