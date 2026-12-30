import assert from "node:assert/strict";
import test from "node:test";
import { createVehicles } from "../src/components/map/three/vehicles.ts";
import {
  blendDuration,
  cellPosition,
  isOutdated,
  scenePosition,
  shortestTurn,
} from "../src/components/map/three/coordinates.ts";

const map = {
  origin: { xMeters: -12, yMeters: 30 },
  widthCells: 8,
  heightCells: 6,
  resolutionMeters: 0.5,
};

test("3D map centres the real map origin and points north along negative Z", () => {
  assert.deepEqual(scenePosition(map, { x: -10, y: 31.5 }), { x: 0, z: 0 });
  assert.deepEqual(cellPosition(map, 0, 0), { x: -1.75, z: 1.25 });
  assert.deepEqual(cellPosition(map, 7, 5), { x: 1.75, z: -1.25 });
});

test("rotating across the yaw wrap follows the shortest arc", () => {
  const degrees = Math.PI / 180;
  assert.ok(
    Math.abs(shortestTurn(179 * degrees, -179 * degrees) - 2 * degrees) < 1e-10,
  );
});

const old = {
  id: "agv-1",
  sessionEpoch: 8,
  simulatorBootId: "boot-a",
  currentOrderId: "order",
  stateVersion: 2,
  simulationTimeMs: 1000,
  orderUpdateId: 1,
  pose: { xMeters: 0, yMeters: 0, yawRadians: 0 },
  freshness: "CURRENT",
  connectivity: "CONNECTED",
  safety: "NORMAL",
  operationalState: "EXECUTING",
};
const next = {
  ...old,
  stateVersion: 3,
  simulationTimeMs: 1200,
  pose: { ...old.pose, xMeters: 0.1 },
};

test("the display blends only short continuous confirmed motion", () => {
  assert.equal(blendDuration(old, next, 1), 160);
  assert.equal(isOutdated(next, false), true);
  assert.equal(isOutdated(next, true), false);
  for (const change of [
    { sessionEpoch: 9 },
    { simulatorBootId: "boot-b" },
    { orderUpdateId: 2 },
    { stateVersion: 2 },
    { freshness: "PARTIAL" },
    { simulationTimeMs: 900 },
    { connectivity: "DISCONNECTED" },
    { safety: "EMERGENCY_STOP" },
    { pose: { ...next.pose, yMeters: 0.1 } },
    { pose: { ...next.pose, xMeters: 2 } },
  ]) {
    assert.equal(blendDuration(old, { ...next, ...change }, 1), 0);
  }
});

test("Operational vehicle trim stays inside the chassis and preserves stop and load cues", () => {
  const fleet = createVehicles(24, 1);
  const base = {
    x: 0,
    z: 0,
    yaw: 0,
    selected: false,
    stale: false,
    robot: old,
  };
  fleet.update([
    base,
    {
      ...base,
      robot: {
        ...old,
        safety: "CONTROLLED_STOP",
        stationState: { loaded: true },
      },
    },
  ]);
  assert.equal(fleet.pickTarget.count, 2);
  assert.equal(fleet.group.getObjectByName("Stop symbols").count, 1);
  assert.equal(fleet.group.getObjectByName("Loaded totes").count, 1);
  for (const part of fleet.group.children) {
    if (part.name === "Ground contact") continue;
    part.geometry.computeBoundingBox();
    const { min, max } = part.geometry.boundingBox;
    assert.ok(min.x >= -0.39 && max.x <= 0.39, part.name);
    assert.ok(min.z >= -0.29 && max.z <= 0.29, part.name);
    assert.ok(
      min.y >= -1e-6 && max.y <= (part.name === "Loaded totes" ? 0.49 : 0.32),
      part.name,
    );
  }
  fleet.update([base]);
  assert.equal(fleet.group.getObjectByName("Stop symbols").count, 0);
  assert.equal(fleet.group.getObjectByName("Loaded totes").count, 0);
});
