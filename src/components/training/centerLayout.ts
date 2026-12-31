import { previewGeometry, previewShelf } from "./previewLanes.ts";

// All coordinates are cell centres in metres, with north at the top.
export type Cell = [x: number, y: number];
export const centerName = "distribution-center";
export const centerWidth = 60,
  centerDepth = 38;
// Separate the two pairs of recorded circuits to make room for the service aisle.
export const coreX = (centerWidth - 26) / 2,
  coreY = 10,
  serviceGap = centerDepth - 2 * coreY - 14;
export const recordedY = (y: number) => y + coreY + (y >= 7 ? serviceGap : 0);
export const rollerHeight = 0.78;
export const innerMastBase = (height: number) =>
  0.46 + (height - rollerHeight) * 0.71;
export const mastTop = (height: number) => innerMastBase(height) + 2.273;
export const shelfHeight = (level: number) => rollerHeight + (level - 1) * 1.12;
export const highBayHeight = 7.2;
export const rackColumns = [2, 3, 7, 8, 12, 13];

// Each line crosses a perimeter door, turns at a right-angle transfer and
// ends opposite the roller deck. The table is shared with a high-bay aisle.
export const outside = -8,
  tableY = 6;
export const lines = [
  { aisle: 4, row: 1, door: 18 },
  { aisle: 9, row: 4, door: 25 },
].map(({ aisle, row, door }) => ({
  aisle,
  row,
  door,
  table: aisle + 1,
  shuttle: aisle + 2,
  tip: aisle + 3,
}));
export const centerZones = [6, 463, 6, 463].map((offset, index) => {
  const sx = index % 2 === 0 ? 1 : -1;
  const sy = index < 2 ? 1 : -1;
  return {
    index,
    offset,
    sx,
    sy,
    incoming: sy > 0,
    id: ["SW", "SE", "NW", "NE"][index],
    cell(x: number, y: number): Cell {
      return [
        sx > 0 ? x : centerWidth - 1 - x,
        sy > 0 ? y : centerDepth - 1 - y,
      ];
    },
    bays: lines.map(({ aisle }, i) => ({
      x: aisle - 1,
      y: 14 - i,
      level: 6 - ((index + i) % 3),
    })),
    roller: 24 + index,
    stackers: [28 + 2 * index, 29 + 2 * index],
  };
});
export type CenterZone = (typeof centerZones)[number];
export const centerCount = 24 + 3 * centerZones.length;

export const chargerLabel = { low: "L", roller: "CV", stacker: "HB" };
type ChargerModel = keyof typeof chargerLabel;
export const chargers = [1, -1].flatMap((sy) => {
  const y = sy > 0 ? 16 : centerDepth - 1 - 16;
  function contact(model: ChargerModel, x: number, n: number) {
    return {
      id: chargerLabel[model] + n,
      model,
      x,
      y,
      dockY: y + (model === "low" ? -sy : sy),
    };
  }
  // The low-lift pads face the four loop corners. The other contacts
  // face the shared service aisle, with one roller dock on each side.
  const first = sy > 0 ? 1 : 3;
  return [
    contact("stacker", 25, first),
    contact("low", 28, first),
    contact("roller", sy > 0 ? 29 : 30, sy > 0 ? 1 : 2),
    contact("low", 31, first + 1),
    contact("stacker", 34, first + 1),
  ];
});
export const chargerCounts = (["low", "roller", "stacker"] as const).map(
  (model) => ({
    model,
    count: chargers.filter((c) => c.model === model).length,
  }),
);

export function equipmentAt(x: number, y: number) {
  if (chargers.some((c) => c.x === x && c.y === y)) return "charger";
  x = Math.min(x, centerWidth - 1 - x);
  y = Math.min(y, centerDepth - 1 - y);
  if (y >= 8 && y <= 15 && rackColumns.includes(x)) return "bay";
  for (const line of lines) {
    if (x === line.table && y === tableY) return "table";
    if (
      (x === line.door && y >= outside && y <= line.row) ||
      (y === line.row && x >= line.tip && x <= line.door)
    )
      return "belt";
  }
}

export function centerFloor(free: Cell[]): Cell[] {
  const core = new Set(free.map(([x, y]) => x + 26 * y));
  if (
    core.size !== free.length ||
    !free.every(([x, y]) => x >= 0 && x < 26 && y >= 0 && y < 14) ||
    !previewGeometry(26, 14, (x, y) => !core.has(x + y * 26))
  )
    throw new Error("Unexpected source warehouse layout");
  return centerCells;
}

export const centerCells = buildCenterFloor();
function buildCenterFloor() {
  const floor: Cell[] = [];
  for (let x = 0; x < centerWidth; x++) {
    for (let y = 0; y < centerDepth; y++) {
      const u = x - coreX;
      const v = y - coreY - (y >= centerDepth / 2 ? serviceGap : 0);
      if (
        u >= 0 &&
        u < 26 &&
        v >= 0 &&
        v < 14 &&
        y === recordedY(v) &&
        previewShelf(u, v)
      )
        continue;
      if (!equipmentAt(x, y)) floor.push([x, y]);
    }
  }
  return floor;
}
