import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";
import {
  centerFloor,
  centerZones,
  chargers,
  lines,
  tableY,
} from "../src/components/training/centerLayout.ts";
import {
  trainingBounds,
  planPoint,
} from "../src/components/training/geometry.ts";
import {
  PlanCamera,
  planGestures,
} from "../src/components/training/planCamera.ts";
import {
  planNodeAt,
  nodeCardPosition,
} from "../src/components/training/planNode.ts";

const base = adaptTrajectory(
  JSON.parse(
    readFileSync(
      new URL("../public/models/preview-24.json", import.meta.url),
      "utf8",
    ),
  ),
  "preview",
);
const floor = centerFloor(base.free);
const bounds = trainingBounds(floor);
const at = (x, y) => planNodeAt(bounds, floor, true, planPoint(bounds, x, y));

test("The control plan inspects every mirrored handoff, aisle, conveyor and rack at its painted location", () => {
  for (const zone of centerZones) {
    const cell = (x, y) => at(...zone.cell(x, y));
    for (const { table, shuttle, door, tip, row } of lines) {
      assert.equal(cell(table, tableY).type, zone.incoming ? "pick" : "place");
      assert.equal(cell(shuttle, tableY).type, "buffer");
      assert.equal(cell(shuttle, tableY).traversable, true);
      for (const end of [cell(door, 0), cell(tip, row)]) {
        assert.equal(end.type, "conveyor");
        assert.equal(end.zone, zone.id);
        assert.equal(end.incoming, zone.incoming);
        assert.equal(end.traversable, false);
      }
      assert.equal(cell(door, -1), undefined);
    }
    for (const { x, y, level } of zone.bays) {
      assert.equal(cell(x, y).type, "rack");
      assert.equal(cell(x, y).level, level);
    }
  }
  assert.equal(at(0, 0).id, 0);
  assert.equal(at(59, 37).id, 2279);
  assert.equal(at(0, 0).type, "waypoint");
  assert.equal(at(0, 0).traversable, true);
  assert.equal(at(13, 11).type, "rack");
});

test("Charger contacts resolve to the matching live slot, separate from vehicle positions", () => {
  for (const [i, { x, y, dockY }] of chargers.entries()) {
    const node = at(x, y);
    assert.equal(node.type, "charger");
    assert.equal(node.chargerIndex, i);
    assert.equal(node.traversable, false);
    assert.equal(at(x, dockY).type, "waypoint");
  }
});

test("Camera inversion keeps IDs local and world coordinates absolute on shifted replay grids", () => {
  const free = [
    [-16, 7],
    [-15, 7],
    [-14, 8],
  ];
  const map = trainingBounds(free);
  const camera = new PlanCamera();
  camera.configure({ cx: 323, cy: 220, width: 3, height: 2, fit: 56 });
  camera.gesture(2.5, { x: 300, y: 200 }, { x: 285, y: 220 });
  const screen = camera.project(planPoint(map, -14, 8));
  const node = planNodeAt(map, free, false, camera.unproject(screen));
  assert.deepEqual(node, {
    column: 2,
    row: 1,
    x: -14,
    y: 8,
    id: 5,
    traversable: true,
    type: "waypoint",
  });
  assert.equal(planNodeAt(map, free, false, { x: 0, y: 0 }).type, "rack");
  for (const point of [
    { x: -0.01, y: 1 },
    { x: 1, y: -0.02 },
    { x: 3, y: 1 },
    { x: 0, y: 2 },
    { x: NaN, y: 0 },
  ])
    assert.equal(planNodeAt(map, free, false, point), undefined);
});

test("Sparse grids never expose unpainted gaps as racks", () => {
  const free = [
    [-10000, 2],
    [10000, 2],
  ];
  const map = trainingBounds(free);
  assert.equal(planNodeAt(map, free, false, { x: 1, y: 0 }), undefined);
  assert.equal(planNodeAt(map, free, false, { x: 20000.5, y: 0 }).id, 20000);
});

test("Node cards stay on the map at the edges and clear adjacent stations and charging banks", () => {
  for (const [w, h] of [
    [986, 620],
    [320, 420],
    [630, 184],
  ]) {
    for (const x of [1, w / 2, w - 2])
      for (const y of [0, h / 2, h - 1]) {
        const card = nodeCardPosition("waypoint", { x, y }, 14, w, h);
        assert.ok(card.left >= 8 && card.left + card.width <= w - 8);
        assert.ok(card.top >= 8 && card.top + card.height <= h - 8);
        assert.ok(
          x < card.left ||
            x > card.left + card.width ||
            y < card.top ||
            y > card.top + card.height,
        );
      }
  }
  const top = nodeCardPosition("charger", { x: 490, y: 258 }, 16, 986, 620);
  const bottom = nodeCardPosition("charger", { x: 490, y: 338 }, 16, 986, 620);
  assert.ok(top.top + top.height < 250);
  assert.ok(bottom.top > 346);
  const phone = nodeCardPosition("pick", { x: 50, y: 340 }, 6, 372, 556);
  assert.ok(phone.top + phone.height < 160);
  const pick = nodeCardPosition("pick", { x: 130, y: 490 }, 16, 986, 620);
  assert.ok(pick.top + pick.height < 482);
});

test("Only a clean non-robot tap inspects a cell and it interrupts robot double taps", () => {
  const canvas = new EventTarget();
  canvas.getBoundingClientRect = () => ({ left: 15, top: 23 });
  canvas.setPointerCapture = () => {};
  const life = new AbortController();
  const events = [];
  const camera = new PlanCamera();
  camera.configure({ cx: 100, cy: 100, width: 10, height: 10, fit: 20 });
  planGestures(
    canvas,
    life.signal,
    camera,
    () => {},
    (slot, track) => events.push([slot, track]),
    (p) => (p.x === 100 ? 0 : -1),
    (p) => events.push(p),
  );
  const fire = (event, x, id = 1) =>
    canvas.dispatchEvent(
      Object.assign(new Event("pointer" + event), {
        button: 0,
        pointerId: id,
        clientX: x + 15,
        clientY: 44,
      }),
    );
  const tap = (x) => {
    fire("down", x);
    fire("up", x);
  };
  tap(100);
  tap(45);
  tap(100);
  fire("down", 20);
  fire("up", 40);
  fire("down", 20);
  fire("move", 35);
  fire("up", 20);
  fire("down", 15);
  fire("cancel", 15);
  fire("down", 20);
  fire("down", 55, 2);
  fire("move", 67, 2);
  fire("up", 20);
  fire("up", 67, 2);
  life.abort();
  tap(50);
  assert.deepEqual(events, [[0, false], { x: 45, y: 21 }, [0, false]]);
});
