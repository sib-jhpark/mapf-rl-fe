import assert from "node:assert/strict";
import test from "node:test";
import {
  drawNodeHighlights,
  drawFleetOverlays,
} from "../src/components/map/drawMapOverlays.ts";

function canvas() {
  const ops = [];
  const ctx = {};
  for (const name of [
    "beginPath",
    "save",
    "restore",
    "fill",
    "stroke",
    "arc",
    "roundRect",
    "fillText",
    "lineTo",
    "moveTo",
    "setLineDash",
  ]) {
    ctx[name] = (...args) => ops.push([name, ...args]);
  }
  return {
    ctx,
    calls: (name) =>
      ops.filter(([op]) => op === name).map(([, ...args]) => args),
  };
}
const view = {
  baseWidth: 100,
  baseHeight: 60,
  mapDim: {
    widthCells: 10,
    heightCells: 6,
    resolutionMeters: 1,
    origin: { xMeters: 0, yMeters: 0 },
  },
  isDark: false,
};
test("operations views use north-up cells and keep placement numbers in selection order", () => {
  const { ctx, calls } = canvas();
  const node = { column: 2, row: 1, type: "waypoint" };
  drawNodeHighlights(ctx, {
    ...view,
    topology: { nodeMap: new Map([[1, node]]) },
    selectedNodeId: 1,
    robotPlacementNodeIds: [3, 1],
    hoverCell: node,
    glow: true,
  });
  assert.deepEqual(calls("fillText"), [["2", 25, 45]]);
  assert.deepEqual(calls("roundRect"), [
    [21, 41, 8, 8, 5],
    [21, 41, 8, 8, 5],
    [20, 40, 10, 10, 7],
  ]);
  assert.equal(calls("save").length, calls("restore").length);
});
test("goal overlays respect revision, visibility and selected robot priority", () => {
  const robots = ["a", "b", "c", "d"].map((id) => ({ id, currentOrderId: id }));
  const orders = robots.map(({ id }, i) => ({
    id,
    state: "Executing",
    mapId: "map",
    mapRevision: i === 2 ? 2 : 1,
    assignments: [{ robotId: id, goalColumn: i === 3 ? 20 : i, goalRow: 0 }],
  }));
  const options = {
    ...view,
    robots,
    orders,
    map: { mapId: "map", revision: 1 },
    selectedRobotId: "a",
    zoom: 2,
    viewLeft: 0,
    viewRight: 100,
    viewTop: 0,
    viewBottom: 60,
  };
  const { ctx, calls } = canvas();
  drawFleetOverlays(ctx, { ...options, showGoals: true });
  assert.deepEqual(
    calls("arc").map(([x, y]) => [x, y]),
    [
      [15, 55],
      [15, 55],
      [5, 55],
      [5, 55],
    ],
  );
  const hidden = canvas();
  drawFleetOverlays(hidden.ctx, {
    ...options,
    showGoals: false,
    trails: new Map([
      [
        "a",
        {
          points: [
            { x: 1, y: 2 },
            { x: 2, y: 2 },
          ],
        },
      ],
    ]),
  });
  assert.deepEqual(
    hidden.calls("arc").map(([x]) => x),
    [5, 5],
  );
  for (const [operation, expectedX] of [
    ["moveTo", 10],
    ["lineTo", 20],
  ]) {
    const [[x, y]] = hidden.calls(operation);
    assert.equal(x, expectedX);
    assert(Math.abs(y - 40) < 1e-9);
  }
});
