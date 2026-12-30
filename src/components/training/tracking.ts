import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "../map/three/coordinates.ts";
import type { trainingBounds } from "./geometry.ts";
import { angleBetween } from "./playback.ts";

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

export const floorShot = { dx: 1.26, dy: 1.08, dz: 1.64, target: 0.21 };

// The continuous warehouse places a rack in every non-traversable cell.
// Build its occupancy once. Only the cells along the short camera arm matter.
export function rackCamera(
  free: TrainingFrame["free"],
  map: ReturnType<typeof trainingBounds>,
) {
  const { widthCells: w, heightCells: h } = map;
  const racks = new Uint8Array(w * h).fill(1);
  for (const [x, y] of free) {
    const p = scenePosition(map, { x, y });
    racks[Math.floor(p.z + h / 2) * w + Math.floor(p.x + w / 2)] = 0;
  }
  const { dx, dy, dz, target } = floorShot;
  const distance = Math.hypot(dx, dy, dz);
  return (x: number, z: number) => {
    const u = x + w / 2,
      v = z + h / 2;
    let rise = dy;
    // Include a small margin around the ray to ease into the higher angle
    // before a rack enters the centre of the picture.
    const margin = 0.5;
    const right = Math.min(w - 1, Math.floor(u + dx));
    const bottom = Math.min(h - 1, Math.floor(v + dz));
    for (let j = Math.max(0, Math.floor(v - margin)); j <= bottom; j++) {
      for (let i = Math.max(0, Math.floor(u - margin)); i <= right; i++) {
        if (!racks[j * w + i]) continue;
        const enter = Math.max((i - u) / dx, (j - v) / dz, 0);
        const exit = Math.min((i + 1 - u) / dx, (j + 1 - v) / dz);
        const weight = smoothstep(exit - enter, -margin / dz, 0);
        // The tallest rack is 1.019 m. Clear its top even on the sight line
        // to the lower chassis, without changing camera-to-subject distance.
        const needed = 1.04 / Math.max(0.26, enter);
        rise = Math.max(rise, dy + weight * (needed - dy));
      }
    }
    if (rise === dy) return floorShot;
    const scale = distance / Math.hypot(dx, rise, dz);
    return { dx: dx * scale, dy: rise * scale, dz: dz * scale, target };
  };
}

// Look into the four closed circuits from the open side of each aisle.
// At conveyors sight along the belt-side lane to keep the gripper in view.
export function previewCamera(x: number, z: number, low: boolean) {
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
  const rise = low ? 0.9 + outer * 0.71 : 1.82 + outer * 1.55;
  const target = low ? 0.65 + 0.08 * outer : 0.48 + 0.31 * outer;
  // Retain the subject distance while swinging over the centre of the outer
  // lane. The nearest gantry uprights start 1.24 m outside the robot centre.
  const outward = outer * Math.abs(Math.cos(yaw));
  const reach = arm / Math.hypot(1, (arm * outward) / 0.98);
  return {
    target,
    dx: reach * Math.sin(yaw),
    dy: Math.sqrt(rise * rise + arm * arm - reach * reach),
    dz: reach * Math.cos(yaw),
  };
}
