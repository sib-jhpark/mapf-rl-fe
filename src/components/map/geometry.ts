import { grids } from "../training/experimentMap.ts";
import {
  bands,
  fulfillmentBounds,
  fulfillmentCells,
} from "../../domain/map/fulfillment.ts";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import {
  worldToScreen,
  type MapDimensions,
} from "../../utils/coordinates/coordinates.ts";

// Fit the robot lanes and the first five metres of conveyor at either end.
// Plan Y starts at the north edge, and scene Z starts at the floor centre.
const south = bands.P[0] - 5;
const north = bands.G[1] + 1 + 5;
const viewDepth = north - south;
const viewY = fulfillmentBounds.heightCells - (north + south) / 2;

export function fulfillmentPlanHome(height: number, fit: number) {
  return {
    x: fulfillmentBounds.widthCells / 2,
    y: viewY,
    zoom: height / (viewDepth * fit),
  };
}

// An oblique camera sees more floor beyond its target than in front of it.
// Intersect the top and bottom rays with the floor to match the plan crop.
export function fulfillmentOverview(fovDegrees: number, slope: number) {
  const half = viewDepth / 2;
  const tangent = Math.tan((fovDegrees * Math.PI) / 360);
  const skew = slope * tangent;
  return {
    z: viewY - fulfillmentBounds.heightCells / 2 + half * skew,
    distance: (half * (1 - skew * skew)) / (tangent * Math.hypot(1, slope)),
  };
}

// An overview can zoom up to 2x before switching to detailed artwork.
// Use discrete sizes so resizing within a band keeps the cached floor.
export function overviewCellPixels(fit: number, pixelRatio: number) {
  const required = 2 * fit * pixelRatio;
  return required <= 9 ? 9 : required <= 18 ? 18 : 36;
}

// The lab puts metre coordinates at cell centres. A raster starts at its SW edge.
export function trainingBounds(free: TrainingFrame["free"]): MapDimensions {
  const grid = grids.get(free);
  if (grid)
    return {
      origin: { xMeters: -0.5, yMeters: -0.5 },
      widthCells: grid.rows[0].length,
      heightCells: grid.rows.length,
      resolutionMeters: 1,
    };
  if (free === fulfillmentCells) return fulfillmentBounds;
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
