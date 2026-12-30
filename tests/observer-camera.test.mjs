import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera } from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { scenePosition } from "../src/components/map/three/coordinates.ts";
import { trainingBounds } from "../src/components/training/geometry.ts";
import {
  bindCamera,
  floorShot,
  rackCamera,
  rackHeight,
  cameraClearance,
} from "../src/components/training/tracking.ts";
import { retainWarehouse } from "../src/components/training/trainingScene.ts";

test("Live follow updates the camera without queuing a second draw", () => {
  const canvas = new EventTarget();
  canvas.style = {};
  canvas.getRootNode = () => canvas;
  const camera = new PerspectiveCamera();
  camera.position.set(1, 2, 3);
  const controls = new OrbitControls(camera, canvas);
  const lifetime = new AbortController();
  let redraws = 0;
  const update = bindCamera(controls, () => redraws++, lifetime.signal);
  for (let i = 0; i < 10; i++) {
    controls.target.x += 0.1;
    camera.position.x += 0.1;
    update();
  }
  assert.equal(redraws, 0);
  // Direct camera gestures still wake a paused observer.
  camera.position.z += 1;
  controls.update();
  assert.equal(redraws, 1);
  lifetime.abort();
  controls.dispatchEvent({ type: "change" });
  assert.equal(redraws, 1);
  assert.equal(canvas.style.touchAction, "auto");
});

test("Only the continuous layout can survive a small-scene interlude", () => {
  const warehouse = {
    kind: "continuous",
    free: [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  };
  const preview = { ...warehouse, kind: "preview" };
  const small = { kind: "bay", free: [[0, 0]] };
  assert.ok(retainWarehouse(warehouse, small));
  assert.ok(retainWarehouse(warehouse, structuredClone(warehouse)));
  assert.equal(retainWarehouse(warehouse, preview), false);
  assert.equal(retainWarehouse(preview, small), false);
  assert.equal(retainWarehouse(preview, warehouse), false);
  const changed = structuredClone(warehouse);
  changed.free[1] = [0, 1]; // Same extent and cell count, different aisle.
  assert.equal(retainWarehouse(warehouse, changed), false);
});

// The 20-robot continuous DEV workload uses three stacked 12 × 10 zones.
const free = [];
const racks = [];
for (let x = 0; x < 12; x++)
  for (let y = 0; y < 30; y++) {
    const blocked = x % 4 === 3 && ![0, 3, 6, 9].includes(y % 10);
    (blocked ? racks : free).push([x, y]);
  }
const map = trainingBounds(free);
const cameraAt = rackCamera(free, map);
const distance = ({ dx, dy, dz }) => Math.hypot(dx, dy, dz);

test("Floor view rises above the beam at (3, 2) and stays low in open space", () => {
  const p = scenePosition(map, { x: 3, y: 3 });
  const shot = cameraAt(p.x, p.z);
  assert.ok(shot.dy > floorShot.dy);
  assert.ok(Math.abs(distance(shot) - distance(floorShot)) < 1e-9);
  const open = scenePosition(map, { x: 0, y: 0 });
  assert.deepEqual(cameraAt(open.x, open.z), floorShot);
});

test("Low tracking clears racks at cell centres and between adjacent ticks", () => {
  const cells = new Set(free.map(([x, y]) => x + 12 * y));
  const obstacles = racks.map(([x, y]) => scenePosition(map, { x, y }));
  for (const [x, y] of free) {
    const p = scenePosition(map, { x, y });
    const check = (u, v) => {
      const shot = cameraAt(u, v);
      assert.ok(Math.abs(distance(shot) - distance(floorShot)) < 1e-9);
      for (const rack of obstacles) {
        // Trace a ray from the lower chassis to the lens at 1% intervals.
        for (let i = 1; i <= 100; i++) {
          const t = i / 100;
          const height = 0.1 + t * (shot.target + shot.dy - 0.1);
          if (height > rackHeight) break;
          if (
            Math.abs(u + shot.dx * t - rack.x) < 0.5 &&
            Math.abs(v + shot.dz * t - rack.z) < 0.5
          )
            assert.fail("Low camera intersects a rack near " + [u, v]);
        }
      }
    };
    check(p.x, p.z);
    for (const t of [0.25, 0.5, 0.75]) {
      if (x < 11 && cells.has(x + 1 + 12 * y)) check(p.x + t, p.z);
      if (cells.has(x + 12 * (y + 1))) check(p.x, p.z - t);
    }
  }
});

test("Both signs and axis-aligned camera arms clear the full height of storage", () => {
  const cells = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  const bounds = trainingBounds(cells);
  const guard = rackCamera(cells, bounds);
  for (const [x, y] of cells) {
    const p = scenePosition(bounds, { x, y });
    const arm = guard(p.x, p.z, {
      dx: -x * 2,
      dz: y * 2,
      dy: 1.1,
      target: 0.4,
    });
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      if (Math.abs(p.x + t * arm.dx) < 0.5 && Math.abs(p.z + t * arm.dz) < 0.5)
        assert.ok(arm.target + arm.dy * t > rackHeight);
    }
  }
});

test("The lens clears the gantry, raised mobile rack and reserve aisles", () => {
  const frame = {
    conveyors: [{ x: 3.5, z: -5.5, side: -1 }],
    cargo: [[2, 0, 0, 0, 1, 0]],
  };
  const p = scenePosition(map, { x: 0, y: 0 });
  assert.ok(cameraClearance(3.935, -6.817, frame, map) > 2.26);
  assert.ok(cameraClearance(p.x, p.z, frame, map) > 1.45);
  assert.ok(cameraClearance(0, map.heightCells / 2 + 5.5, frame, map) > 7.9);
  assert.ok(cameraClearance(0, 0, frame, map) < 0.5);
});
