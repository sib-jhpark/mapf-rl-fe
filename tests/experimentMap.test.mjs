import test from "node:test";
import assert from "node:assert/strict";
import {
  cloneGrid,
  editableVersions,
  experimentViews,
  floor,
  importMap,
  checkGrid,
} from "../src/components/training/experimentMap.ts";
import {
  overviewCellPixels,
  trainingBounds,
} from "../src/components/map/geometry.ts";
import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";

test("experiment rows preserve outer walls, racks, and north-up coordinates", () => {
  const data = { name: "grid", rows: ["#####", "#>R.#", "#..W#", "#####"] };
  const grid = importMap(
    "grid.json",
    JSON.stringify({
      ...data,
      contractVersion: "1.0.0",
      resolutionMeters: 1,
      builtin: true,
    }),
  );
  assert.deepEqual(grid, data);
  const free = floor(grid);
  assert.deepEqual(free, [
    [1, 2],
    [3, 2],
    [1, 1],
    [2, 1],
    [3, 1],
  ]);
  assert.equal(trainingBounds(free).widthCells, 5);
  assert.equal(trainingBounds(free).heightCells, 4);
  assert.throws(() => checkGrid({ name: "broken", rows: ["..", "#"] }));
});
test("raster and Moving AI imports agree on row order", () => {
  const map = importMap(
    "m.map",
    "type octile\nheight 2\nwidth 3\nmap\n.@.\n...",
  );
  const json = importMap(
    "m.json",
    JSON.stringify({
      contractVersion: "1.0.0",
      resolutionMeters: 1,
      widthCells: 3,
      heightCells: 2,
      cells: [0, 0, 0, 0, 1, 0],
    }),
  );
  assert.deepEqual(map, json);
  assert.throws(() =>
    importMap("x.map", "type octile\nheight 2\nwidth 2\nmap\n..."),
  );
});
test("large experiment clips do not relax original DEV contract", () => {
  const free = floor({ name: "large", rows: Array(100).fill(".".repeat(100)) });
  const pose = Array.from({ length: 100 }, (_, i) => [i, 1, 0, 1, 2, 0, false]);
  const clip = {
    contractVersion: "1.0.0",
    kind: "continuous",
    scene: "fleet",
    free,
    tickMs: 100,
    periodTicks: 1,
    frames: [pose, pose],
  };
  assert.throws(() => adaptTrajectory(clip, "continuous"));
  assert.equal(adaptTrajectory(clip, "continuous", true).frames.length, 2);
});

test("view availability reflects map origin and the 3D warehouse budget", () => {
  const rows = Array(64).fill(".".repeat(64));
  assert.deepEqual(experimentViews({ builtin: false, rows }), {
    classic: false,
    spatial: false,
  });
  assert.deepEqual(experimentViews({ builtin: true, rows }), {
    classic: true,
    spatial: true,
  });
  assert.deepEqual(
    experimentViews({ builtin: true, rows: [...rows, rows[0]] }),
    { classic: true, spatial: false },
  );
});

test("overview textures cover the 2x detail threshold and respect the previous cap", () => {
  assert.equal(overviewCellPixels(4, 1), 9);
  assert.equal(overviewCellPixels(5.14, 1), 18);
  assert.equal(overviewCellPixels(9, 1), 18);
  assert.equal(overviewCellPixels(5.14, 2), 36);
  assert.equal(overviewCellPixels(60, 2), 36);
});

test("edge drag, area reversal, discontinuities and JSON round trips", async () => {
  const { editEdges, connectivity } = await import(
    "../src/components/map/edges.ts"
  );
  const grid = { name: "paired lanes", rows: [">..W", ">..W"] };
  grid.edges = editEdges(grid, [0, 0], [3, 1], 1, "horizontal");
  assert.equal(grid.edges.length, 6);
  assert.equal(connectivity(grid).marked.length, 2);
  grid.edges = editEdges(grid, [3, 0], [0, 0], "reverse", "line");
  assert.equal(connectivity(grid).cells.length, 0);
  grid.edges = editEdges(grid, [0, 0], [3, 1], 0, "both");
  assert.equal(grid.edges.length, 10);
  assert.equal(connectivity(grid).cells.length, 7);
  const json = JSON.stringify({
    ...grid,
    contractVersion: "1.0.0",
    resolutionMeters: 1,
  });
  assert.deepEqual(importMap("lanes.json", json), grid);
  assert.throws(() =>
    checkGrid({ ...grid, edges: [grid.edges[0], grid.edges[0]] }),
  );
  assert.throws(() => checkGrid({ ...grid, edges: [[0, 0, 2, 0, 1]] }));
  assert.deepEqual(editEdges(grid, [0, 0], [3, 1], 3, "both"), []);
});

test("live incoming and outgoing links match editor rules and default to two-way", async () => {
  const { deriveMapTopology } = await import("../src/utils/map/topology.ts");
  const { nodeLinks } = await import("../src/components/map/edges.ts");
  const edges = [
    [0, 0, 1, 0, 2],
    [1, 0, 2, 0, 0],
  ];
  const graph = deriveMapTopology(
    {
      widthCells: 3,
      heightCells: 2,
      resolutionMeters: 1,
      origin: { xMeters: 0, yMeters: 0 },
      cells: [0, 0, 0, 0, 0, 0],
    },
    edges,
  );
  assert.deepEqual(nodeLinks({ rows: ["...", "..."], edges }, [1, 0]), [
    3,
    0,
    null,
    1,
  ]);
  assert.deepEqual(
    graph.nodeOutgoingEdges
      .get(1)
      .map((e) => e.toNodeId)
      .sort(),
    [0, 4],
  );
  assert.deepEqual(
    graph.nodeIncomingEdges.get(1).map((e) => e.fromNodeId),
    [4],
  );
});

test("only the latest user map can receive a new revision, regardless of display order", () => {
  const latest = editableVersions([
    { mapId: "a", revision: 3 },
    { mapId: "a", revision: 1 },
    { mapId: "b", revision: 1 },
    { mapId: "demo", revision: 4, builtin: true },
    { mapId: "b", revision: 2 },
  ]);
  assert.deepEqual(
    [...latest],
    [
      ["a", 3],
      ["b", 2],
    ],
  );
});

test("a copy keeps geometry and routing without inheriting live identity", () => {
  const rows = ["...", "..."];
  const edges = [[0, 0, 1, 0, 1]];
  const copy = cloneGrid({
    mapId: "live",
    revision: 4,
    name: "A".repeat(80),
    builtin: true,
    sourceMap: { mapId: "live", generation: 8 },
    rows,
    edges,
  });
  assert.deepEqual(copy, { name: "A".repeat(75) + " copy", rows, edges });
});
