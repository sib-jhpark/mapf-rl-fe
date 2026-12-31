import { starts } from "../../domain/map/fulfillment.ts";
import { isFulfillmentFrame } from "./fulfillmentDemo.ts";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { mastTop, rollerHeight } from "./centerLayout.ts";

export type ProjectedVehicle = {
  slot: number;
  x: number;
  y: number;
  top: number;
  depth: number;
  radius: number;
  labelY: number | null;
  labelHalfWidth?: number;
};

// Include the object on the deck in both the click target and the label height.
// Held, parked and incoming objects never become independent vehicle IDs.
export function vehicleHeights(frame: TrainingFrame, heights: Float32Array) {
  heights.fill(0.315);
  if (frame.robotIds) {
    frame.robots.forEach(({ robotModel }, i) => {
      if (robotModel === "stacker") heights[i] = mastTop(rollerHeight);
      if (robotModel === "roller" || robotModel === "G")
        heights[i] = rollerHeight + 0.06;
    });
  }
  for (const [kind, , , , lift, owner] of frame.cargo ?? []) {
    if (owner >= 0)
      heights[owner] = [0, 1.111, 1.341, 0.968][kind] + lift * 0.11;
  }
  for (const slot of frame.cartons ?? []) heights[slot] = 0.555;
  if (isFulfillmentFrame(frame)) {
    for (const [i, r] of starts.entries())
      if (r.type === "G") {
        heights[i] =
          rollerHeight +
          (frame.services[i]?.action === "pick" || frame.cartons?.includes(i)
            ? 0.24
            : 0.06);
      }
  }
  if (isCenterFrame(frame)) {
    frame.handling.forEach((unit, i) => {
      if (unit)
        heights[i] =
          unit.model === "stacker"
            ? mastTop(unit.height)
            : unit.height + (unit.loaded ? 0.24 : 0.04);
    });
  }
}

// Hit test the last *presented* frame, not the slower React telemetry sample.
// A visible number takes precedence over a vehicle behind it.
export function pickVehicle(points: ProjectedVehicle[], x: number, y: number) {
  let best: number | undefined;
  let nearest = Infinity;
  for (const p of points) {
    if (
      p.labelY !== null &&
      Math.abs(p.x - x) <= (p.labelHalfWidth ?? 13) &&
      y >= p.labelY - 20 &&
      y <= p.labelY + 1
    )
      return p.slot;
    const dy = Math.max(p.top - y, 0, y - p.y);
    if ((p.x - x) ** 2 + dy ** 2 > p.radius ** 2) continue;
    if (p.depth < nearest) {
      nearest = p.depth;
      best = p.slot;
    }
  }
  return best;
}
