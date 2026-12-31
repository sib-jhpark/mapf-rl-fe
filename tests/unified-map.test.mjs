import assert from "node:assert/strict";
import test from "node:test";
import {
  liveFrame,
  liveGrid,
  liveMetrics,
} from "../src/components/map/mapSnapshot.ts";
import { floor } from "../src/components/training/experimentMap.ts";
import { viewMemory } from "../src/components/map/viewMemory.ts";

const map = {
  mapId: "factory",
  revision: 3,
  origin: { xMeters: -1, yMeters: 2 },
  resolutionMeters: 0.5,
  widthCells: 3,
  heightCells: 2,
  cells: [0, 0, 1, 1, 0, 0],
};
const robot = {
  id: "r1",
  pose: { xMeters: -0.25, yMeters: 2.25, yawRadians: Math.PI / 2 },
  currentOrderId: "current",
  freshness: "CURRENT",
  connectivity: "CONNECTED",
  operationalState: "EXECUTING",
  simulationTimeMs: 1000,
  safety: "NORMAL",
};
const order = {
  id: "current",
  mapId: map.mapId,
  mapRevision: map.revision,
  state: "Executing",
  assignments: [{ robotId: robot.id, goalColumn: 2, goalRow: 1 }],
};

test("live and copied maps share the same north-up cells and camera", () => {
  const grid = liveGrid(map, 4, [[0, 0, 1, 0, 1]]);
  assert.deepEqual(grid.rows, ["#..", "..#"]);
  assert.equal(grid.sourceMap.generation, 4);
  const free = floor(grid);
  const copy = floor({ ...grid, name: "experiment" });
  assert.ok(viewMemory(free));
  assert.equal(viewMemory(free), viewMemory(copy));
  const frame = liveFrame(map, free, [robot], [order], 0);
  assert.equal(frame.free, free);
  assert.deepEqual(frame.robotIds, ["r1"]);
  const { x, y, heading, goal, held } = frame.robots[0];
  assert.deepEqual([x, y, heading, goal, held], [1, 0, 0, [2, 1], false]);
});

test("live floors preserve rack types and work cells only for matching occupancy", () => {
  const rows = ["H.W", ">.M"];
  const grid = liveGrid(map, 7, [], rows);
  assert.equal(grid.rows, rows);
  assert.deepEqual(floor(grid), [
    [1, 1],
    [2, 1],
    [0, 0],
    [1, 0],
  ]);
  for (const stale of [[".RW", ">.M"], ["H.W"], ["H.W", ">M"]]) {
    assert.deepEqual(liveGrid(map, 8, [], stale).rows, ["#..", "..#"]);
  }
});

test("disconnected robots do not inherit stale targets or motion", () => {
  const lost = { ...robot, connectivity: "DISCONNECTED" };
  const orders = [
    { ...order, mapRevision: 2 },
    { ...order, id: "other" },
    { ...order, state: "Completed" },
  ];
  const frame = liveFrame(map, floor(liveGrid(map, 1)), [lost], orders, -1);
  assert.equal(frame.noSelection, true);
  assert.equal(frame.robots[0].held, true);
  assert.deepEqual(frame.robots[0].goal, [1, 0]);
  const before = {
    ...robot,
    simulationTimeMs: 500,
    pose: { ...robot.pose, xMeters: -0.5 },
  };
  assert.equal(liveMetrics(map, [lost], orders, [before]).moving, undefined);
  const metrics = liveMetrics(map, [robot], orders, [before]);
  assert.equal(metrics.moving, 1);
  assert.equal(metrics.completed, 1);
});
