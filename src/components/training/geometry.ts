import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import {
  worldToScreen,
  type MapDimensions,
} from "../../utils/coordinates/coordinates.ts";

// The lab puts metre coordinates at cell centres. A raster starts at its SW edge.
export function trainingBounds(free: TrainingFrame["free"]): MapDimensions {
  const xs = free.map((p) => p[0]),
    ys = free.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return {
    origin: { xMeters: x - 0.5, yMeters: y - 0.5 },
    widthCells: Math.max(...xs) - x + 1,
    heightCells: Math.max(...ys) - y + 1,
    resolutionMeters: 1,
  };
}

export function planPoint(map: MapDimensions, x: number, y: number) {
  return worldToScreen({ x, y }, map, map.widthCells, map.heightCells);
}

export function labYaw(heading: number) {
  return ((1 - heading) * Math.PI) / 2;
}
