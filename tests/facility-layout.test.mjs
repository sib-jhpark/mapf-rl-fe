import test from "node:test";
import assert from "node:assert/strict";
import {
  fulfillmentCells,
  H,
  W,
  isFulfillment,
  ports,
} from "../src/domain/map/fulfillment.ts";
import {
  centerCells,
  centerDepth,
  centerWidth,
} from "../src/components/training/centerLayout.ts";
import { facilityLayout } from "../src/components/map/facilityLayout.ts";
import { viewMemory } from "../src/components/map/viewMemory.ts";
import { liveSource } from "../src/components/map/liveSource.ts";
import {
  floor,
  importMap,
  experimentViews,
} from "../src/components/training/experimentMap.ts";
import { planNodeAt } from "../src/components/map/planNode.ts";
import { planPoint, trainingBounds } from "../src/components/map/geometry.ts";

function raster(width, height, free) {
  const rows = Array.from({ length: height }, () => Array(width).fill("#"));
  for (const [x, y] of free) rows[height - 1 - y][x] = ".";
  return rows;
}

function inspect(free, x, y) {
  const bounds = trainingBounds(free);
  return planNodeAt(bounds, free, false, planPoint(bounds, x, y));
}

test("FC-100 uses the same equipment on a north-up experiment grid without assuming demo telemetry", () => {
  const cells = raster(W, H, fulfillmentCells);
  for (const { x, y, kind } of Object.values(ports))
    if (["outbound", "pickup", "drop", "collect"].includes(kind))
      cells[H - 1 - y][x] = "W";
  cells[H - 1 - 15][4] = ">";
  const free = floor({ name: "renamed", rows: cells.map((r) => r.join("")) });
  const plan = facilityLayout(free);
  assert.equal(plan, facilityLayout(fulfillmentCells));
  assert.equal(isFulfillment({ free }), false);
  assert.equal(facilityLayout(fulfillmentCells.slice()), undefined);
  assert.equal(plan.benches.length, 4);
  assert.equal(plan.conveyors.length, 32);
  assert.equal(inspect(free, 6, 18).rack, "highBay");
  assert.equal(inspect(free, 32, 33).rack, "mobileRack");
  assert.equal(inspect(free, 38, 55).service, "pickup");
  assert.equal(inspect(free, 15, 5).type, "conveyor");
  assert.equal(inspect(free, 0, 17).type, "charger");
  // Even an equal-size swap invalidates the equipment footprint.
  cells[H - 1 - 18][6] = ".";
  cells[H - 1 - 18][8] = "#";
  const edited = floor({ name: "FC-100", rows: cells.map((r) => r.join("")) });
  assert.equal(facilityLayout(edited).profile, "grid");
  assert.equal(inspect(edited, 6, 18).type, "waypoint");
});

test("Distribution Center retains fixed storage and high bays on replay", () => {
  const rows = raster(centerWidth, centerDepth, centerCells).map((r) =>
    r.join(""),
  );
  const free = floor({ name: "replay", rows });
  assert.equal(facilityLayout(free), facilityLayout(centerCells));
  assert.equal(inspect(free, 2, 8).rack, "highBay");
  assert.equal(inspect(free, 13, 11).rack, "highBay");
  assert.ok(facilityLayout(free).legend.has("rack"));
});

test("JSON rack types share inspection, hover and blocked cells on large custom grids", () => {
  const rows = ["RMHW#".padEnd(80, "."), ...Array(60).fill(".".repeat(80))];
  const grid = importMap(
    "racks.json",
    JSON.stringify({
      contractVersion: "1.0.0",
      resolutionMeters: 1,
      name: "racks",
      rows,
    }),
  );
  const free = floor(grid);
  const plan = facilityLayout(free);
  for (const [x, kind] of ["rack", "mobileRack", "highBay"].entries()) {
    assert.equal(plan.symbols.get(x), kind);
    assert.ok(plan.legend.has(kind));
    const rack = inspect(free, x, 60);
    assert.equal(rack.rack, kind);
    assert.equal(rack.traversable, false);
  }
  assert.equal(inspect(free, 3, 60).type, "place");
  assert.equal(inspect(free, 3, 60).traversable, true);
  assert.equal(inspect(free, 4, 60), undefined);
});

test("live facilities, view and node survive an independent experiment or replay", () => {
  const sourceMap = liveSource(
    {
      mapId: "live",
      revision: 2,
      stationCatalog: [
        { column: 0, row: 1, type: "pick" },
        { column: 1, row: 1, type: "charger" },
      ],
      bufferCatalog: { buffers: [{ column: 2, row: 0 }] },
    },
    4,
  );
  const live = { name: "live", sourceMap, rows: ["...", "..."] };
  const copy = {
    ...live,
    builtin: false,
    name: "copy",
    rows: ["..W", ">.."],
    edges: [[0, 0, 1, 0, 1]],
  };
  assert.deepEqual(experimentViews(copy), { classic: true, spatial: true });
  const a = floor(live),
    b = floor(copy);
  for (const cells of [a, b]) {
    assert.equal(inspect(cells, 0, 1).type, "pick");
    assert.equal(inspect(cells, 1, 1).type, "charger");
    assert.equal(inspect(cells, 2, 0).type, "buffer");
  }
  viewMemory(a).node = 4;
  assert.equal(viewMemory(b).node, 4);
  assert.notEqual(
    viewMemory(a),
    viewMemory(floor({ ...copy, rows: ["..#", "..."] })),
  );
  assert.notEqual(
    viewMemory(a),
    viewMemory(floor({ ...copy, sourceMap: undefined })),
  );
});
