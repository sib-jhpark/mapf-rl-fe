import { previewGeometry } from "./previewLanes.ts";

// Metres in the same north-up frame as the recording. Each corner has one
// conveyor shuttle and two high-bay aisles sharing a pair of transfer tables.
export type Cell = [x: number, y: number];
export const centerName = "distribution-center";
export const centerWidth = 56,
  centerDepth = 34;
export const coreX = (centerWidth - 26) / 2,
  coreY = (centerDepth - 14) / 2;
export const rollerHeight = 0.78;
export const innerMastBase = (height: number) =>
  0.46 + (height - rollerHeight) * 0.71;
export const mastTop = (height: number) => innerMastBase(height) + 2.273;
export const shelfHeight = (level: number) => rollerHeight + (level - 1) * 1.12;
export const highBayHeight = 7.2;
export const beltStart = 12,
  beltEnd = 26;
export const inbound = 2,
  outbound = 6;
export const rackColumns = [2, 3, 7, 8, 12, 13];
export const aisleX = [4, 9];
export const centerZones = [6, 137, 396, 713].map((offset, index) => {
  const sx = index % 2 === 0 ? 1 : -1;
  const sy = index < 2 ? 1 : -1;
  return {
    index,
    offset,
    sx,
    sy,
    id: ["SW", "SE", "NW", "NE"][index],
    cell(x: number, y: number): Cell {
      return [
        sx > 0 ? x : centerWidth - 1 - x,
        sy > 0 ? y : centerDepth - 1 - y,
      ];
    },
    // One reserved position per aisle. The two stackers replenish each
    // other's pick faces, with different rack levels in adjacent zones.
    bays: aisleX.map((x, i) => ({
      x: x - 1,
      y: 14 - i,
      level: 6 - ((index + i) % 3),
    })),
    roller: 24 + index,
    stackers: [28 + 2 * index, 29 + 2 * index],
  };
});
export type CenterZone = (typeof centerZones)[number];
export const centerCount = 24 + 3 * centerZones.length;

export function equipmentAt(x: number, y: number) {
  // Fold the four mirrored quadrants onto the south-west footprint.
  x = Math.min(x, centerWidth - 1 - x);
  y = Math.min(y, centerDepth - 1 - y);
  if (y >= 8 && y <= 15 && rackColumns.includes(x)) return "bay";
  if (y === inbound || y === outbound) {
    if (x >= beltStart && x <= beltEnd) return "belt";
    if (x === 5) return "table";
  }
  if (y === 4 && (x === 3 || x === 12)) return "charger";
}

export function centerFloor(free: Cell[]): Cell[] {
  const core = new Set(free.map(([x, y]) => x + 26 * y));
  if (
    core.size !== free.length ||
    !free.every(([x, y]) => x >= 0 && x < 26 && y >= 0 && y < 14) ||
    !previewGeometry(26, 14, (x, y) => !core.has(x + y * 26))
  )
    throw new Error("Unexpected source warehouse layout");
  const floor: Cell[] = [];
  for (let x = 0; x < centerWidth; x++) {
    for (let y = 0; y < centerDepth; y++) {
      const u = x - coreX,
        v = y - coreY;
      if (u >= 0 && u < 26 && v >= 0 && v < 14 && !core.has(u + 26 * v))
        continue;
      if (!equipmentAt(x, y)) floor.push([x, y]);
    }
  }
  return floor;
}
