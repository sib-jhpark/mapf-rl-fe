import {
  fulfillmentCells,
  groups,
  blocks,
} from "../../domain/map/fulfillment.ts";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "../map/three/coordinates.ts";
import type { trainingBounds } from "../map/geometry.ts";
import { angleBetween } from "./playback.ts";
import { isCenterFrame, type Handling } from "./centerDemo.ts";
import {
  centerWidth,
  serviceGap,
  centerZones,
  equipmentAt,
  highBayHeight,
  mastTop,
} from "./centerLayout.ts";

function smoothstep(value: number, from: number, to: number) {
  const v = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return v * v * (3 - 2 * v);
}

// OrbitControls emits change synchronously when the camera follows a robot.
// That position is rendered in the current draw. User gestures still wake it.
export function bindCamera(
  controls: OrbitControls,
  requestDraw: () => void,
  signal: AbortSignal,
) {
  let updating = false;
  const changed = () => {
    if (!updating) requestDraw();
  };
  controls.addEventListener("change", changed);
  signal.addEventListener(
    "abort",
    () => {
      controls.removeEventListener("change", changed);
      controls.dispose();
    },
    { once: true },
  );
  return () => {
    updating = true;
    try {
      controls.update();
    } finally {
      updating = false;
    }
  };
}

export const rackHeight = 2.42;
export const floorShot = { dx: 1.63, dy: 0.72, dz: 2.13, target: 0.78 };

// The continuous warehouse places a rack in every non-traversable cell.
// Build its occupancy once. Only the cells along the short camera arm matter.
export function rackCamera(
  free: TrainingFrame["free"],
  map: ReturnType<typeof trainingBounds>,
  center = false,
) {
  const { widthCells: w, heightCells: h } = map;
  const racks = new Float64Array(w * h).fill(rackHeight);
  const fc = free === fulfillmentCells;
  if (fc) {
    // Only the fixed pallet bays have a high mast. The low dock belts must
    // not force a near-vertical camera when following a sorter up to them.
    for (const b of blocks) {
      const rack = groups.find((g) => g.zone === b.kind);
      const height =
        rack?.type === "P"
          ? highBayHeight
          : rack
            ? 1.48
            : b.kind === "column"
              ? 3.2
              : b.kind === "shipping" || b.kind === "receiving"
                ? 1.25
                : 1.85;
      for (let j = b.y; j < b.y + b.h; j++) {
        const start = (h - 1 - j) * w + b.x;
        racks.fill(height, start, start + b.w);
      }
    }
  }
  if (center) {
    for (let i = 0; i < racks.length; i++) {
      const type = equipmentAt(i % w, h - 1 - Math.floor(i / w));
      if (type)
        racks[i] =
          type === "bay"
            ? highBayHeight
            : type === "charger"
              ? 1.15
              : type === "belt"
                ? 1.55
                : 0.84;
    }
  }
  for (const [x, y] of free) {
    const p = scenePosition(map, { x, y });
    racks[Math.floor(p.z + h / 2) * w + Math.floor(p.x + w / 2)] = 0;
  }
  return (x: number, z: number, shot = floorShot) => {
    const { dx, dy, dz, target } = shot;
    const distance = Math.hypot(dx, dy, dz);
    const u = x + w / 2,
      v = z + h / 2;
    let rise = dy;
    // Include a small margin around the ray to ease into the higher angle
    // before a rack enters the centre of the picture.
    const margin = 0.16;
    const right = Math.min(w - 1, Math.floor(u + Math.max(0, dx) + margin));
    const bottom = Math.min(h - 1, Math.floor(v + Math.max(0, dz) + margin));
    const left = Math.max(0, Math.floor(u + Math.min(0, dx) - margin));
    const top = Math.max(0, Math.floor(v + Math.min(0, dz) - margin));
    const ax = dx || 1e-9,
      az = dz || 1e-9;
    for (let j = top; j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        const height = racks[j * w + i];
        if (!height) continue;
        const tx = (i + 0.5 - u) / ax,
          tz = (j + 0.5 - v) / az;
        const rx = 0.5 / Math.abs(ax),
          rz = 0.5 / Math.abs(az);
        const enter = Math.max(0, tx - rx, tz - rz);
        const exit = Math.min(1, tx + rx, tz + rz);
        const weight = smoothstep(
          (exit - enter) * Math.hypot(dx, dz),
          -margin,
          0,
        );
        const needed =
          (height + 0.12 - (center || fc ? target : 0)) / Math.max(0.05, enter);
        rise = Math.max(rise, dy + weight * (needed - dy));
      }
    }
    if (rise === dy) return shot;
    const scale = distance / Math.hypot(dx, rise, dz);
    return { dx: dx * scale, dy: rise * scale, dz: dz * scale, target };
  };
}

export function fulfillmentCamera(
  x: number,
  z: number,
  sorter: boolean,
  low: boolean,
) {
  // Follow each fleet from its own aisle, swinging behind it at the dock.
  const turn = sorter ? smoothstep(-z, 25, 31) : smoothstep(z, 31, 37);
  return {
    dx:
      (1 - 2 * smoothstep(x, 40, 55)) *
      ((low ? 1.06 : 1.65) + 1.7 * Math.sin(Math.PI * turn)),
    dy: low ? 1.74 : 5.3,
    dz: (sorter ? -1 : 1) * (1 - 2 * turn) * (low ? 2.7 : 3.4),
    target: sorter ? 0.89 : 0.76,
  };
}

export function centerCamera(
  x: number,
  z: number,
  unit: Handling,
  low: boolean,
) {
  const { sx, sy } = centerZones[unit.zone];
  const u = x * sx + centerWidth / 2 - 0.5;
  if (unit.model === "roller") {
    // Approach the charging bank along the open cross aisle. Keep the lens
    // east of the end posts while passing through the narrow return lane.
    return {
      dx: sx * 1.56,
      dy: low ? 1.42 : 4.6,
      dz: -sy * (1.35 + smoothstep(Math.abs(z), 12.5, 14.5) * 1.25),
      target: 0.72,
    };
  }
  // Look down the aisle as the mast rises. Swing out along the cross-aisle
  // for the return trip, so the lens stays outside both banks of racking.
  const cross = 1 - smoothstep(Math.abs(z), 1.51, 4.5);
  const side =
    1 - 2 * (smoothstep(u, 4, 6) - smoothstep(u, 6, 9) + smoothstep(u, 9, 11));
  const top = mastTop(unit.height);
  // Follow the fork at working height. The upper view frames the whole mast.
  const raised = smoothstep(unit.height, 0.78, 2.7);
  const reach = low ? 3.35 - raised * 0.65 : 1.31 * top + 1.8;
  const angle = side * (low ? 0.38 + raised * 0.52 : 0.19);
  // A circular sweep clips the rack corner and forces an abrupt rise.
  // Keep the lateral offset within the clear aisle and trade reach for
  // elevation before crossing to the adjacent bank.
  const dx = (1 - cross) * reach * Math.sin(angle) + cross * 0.36;
  const dz = (1 - cross) * reach * Math.cos(angle);
  // At full travel keep the lens under the 9.9 m roof cutaway threshold.
  const rise = low ? 1.2 - 0.32 * raised : 3 + top * 0.52;
  return {
    dx: sx * dx,
    dz: sy * dz,
    dy: Math.sqrt(rise * rise + Math.max(0, reach * reach - dx * dx - dz * dz)),
    target: low ? unit.height + 0.31 - 0.2 * raised : top * 0.48,
  };
}

// Look into the four closed circuits from the open side of each aisle.
// At conveyors sight along the belt-side lane to keep the gripper in view.
export function previewCamera(
  x: number,
  z: number,
  low: boolean,
  center = false,
) {
  if (center) z -= (Math.sign(z) * serviceGap) / 2;
  const outer = smoothstep(Math.abs(z), 4.1, 5.48);
  const dx = x - Math.sign(x) * 6.5,
    dz = z - Math.sign(z) * 3.5;
  const corner = smoothstep(Math.abs(dx), 3.25, 5);
  const azimuth = Math.atan2(dx * 0.17, dz * 0.54) + 0.4;
  const side = Math.atan2(Math.sign(dx), dz * 0.29);
  // Sight across the lane at the outer transfer stops, where parked
  // loads can sit only one metre beyond the selected chassis.
  const skew =
    0.24 +
    0.47 *
      smoothstep(Math.abs(dx), 1.55, 2.9) *
      (1 - smoothstep(Math.abs(dx), 3.65, 4.9));
  const lane = Math.atan2(Math.sign(dx), -Math.sign(z) * skew);
  const start = angleBetween(azimuth, side, corner);
  // At the mid-point the heading blends through the outside of the aisle.
  const sweep = smoothstep(dx, -2.5, 2.5);
  const finish =
    Math.abs(dx) < 2.5
      ? Math.sign(z) * (sweep - 0.5) * (Math.PI + 2 * Math.atan(skew)) +
        (z < 0 ? Math.PI : 0)
      : lane;
  const yaw = angleBetween(start, finish, outer);
  const arm = low ? 2.75 + outer * 0.33 : 3.7 - 0.65 * outer;
  const rise = low ? 0.68 + outer * 0.08 : 1.82 + outer * 1.55;
  const target = low ? 0.87 + 0.08 * outer : 0.48 + 0.31 * outer;
  // Retain the subject distance while swinging over the centre of the outer
  // lane. The nearest gantry uprights start 1.24 m outside the robot centre.
  // The new charging bank sits one cell off the inner circuit. Rise
  // gradually above it before the ray from the lens reaches a cabinet.
  const inner = center
    ? (1 - smoothstep(Math.abs(z), 1.5, 4)) *
      (1 - smoothstep(Math.abs(x), 7, 11))
    : 0;
  const outward =
    Math.max(outer / 0.98, inner / 0.73) * Math.abs(Math.cos(yaw));
  const reach = arm / Math.hypot(1, arm * outward);
  return {
    target,
    dx: reach * Math.sin(yaw),
    dy: Math.sqrt(rise * rise + arm * arm - reach * reach),
    dz: reach * Math.cos(yaw),
  };
}

// Keep the near plane outside solid objects even during a manual orbit or a
// transition between two subjects. The automatic arm clears the sight line.
// Here only the lens moves, so an intervening load can still hide the AMR.
export function cameraClearance(
  x: number,
  z: number,
  frame: TrainingFrame,
  map: ReturnType<typeof trainingBounds>,
) {
  let height = 0.14;
  const edgeX = Math.abs(x) - map.widthCells / 2;
  const edgeZ = Math.abs(z) - map.heightCells / 2;
  if (
    !isCenterFrame(frame) &&
    ((edgeZ > 4.7 && edgeZ < 9.8) || (edgeX > 4.8 && edgeX < 12 && edgeZ < 1.5))
  )
    height = 8.1;
  if (edgeX > 0.85 && edgeX < 3.75 && edgeZ < 0.9) height = 2.15;
  for (const station of frame.conveyors ?? []) {
    const offset = (z - station.z) * station.side;
    if (offset < -0.49 || offset > 2.31) continue;
    const lateral = Math.abs(x - station.x);
    if (lateral < 0.34 || (lateral < 0.69 && Math.abs(offset - 1.32) < 0.29))
      height = Math.max(height, 2.46);
    else if (lateral < 0.55 && offset > 0.45) height = Math.max(height, 1.04);
  }
  for (const [kind, cx, cy, , lift] of frame.cargo ?? []) {
    const p = scenePosition(map, { x: cx, y: cy });
    if (Math.hypot(x - p.x, z - p.z) < 0.8)
      height = Math.max(
        height,
        [0, 1.111, 1.341, 0.968][kind] + lift * 0.11 + 0.15,
      );
  }
  return height;
}
