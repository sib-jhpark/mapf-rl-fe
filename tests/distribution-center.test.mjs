import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";
import { distributionPreview } from "../src/components/training/centerDemo.ts";
import {
  centerZones,
  equipmentAt,
  coreX,
  coreY,
  rollerHeight,
  shelfHeight,
} from "../src/components/training/centerLayout.ts";
import { trainingBounds } from "../src/components/training/geometry.ts";
import {
  deliverySchedule,
  observerStats,
} from "../src/components/training/observerStats.ts";
import { inspection, poseAt } from "../src/components/training/playback.ts";

const base = adaptTrajectory(
  JSON.parse(
    readFileSync(
      new URL("../public/models/preview-24.json", import.meta.url),
      "utf8",
    ),
  ),
  "preview",
);
const clip = distributionPreview(base);
const at = (tick) => poseAt(clip, tick * clip.tickMs);
const walkable = new Set(clip.free.map(([x, y]) => x + 56 * y));

test("The four working zones share one connected floor, with equipment excluded from travel", () => {
  const bounds = trainingBounds(clip.free);
  assert.deepEqual([bounds.widthCells, bounds.heightCells], [56, 34]);
  assert.equal(base.frames[0].length, 24);
  assert.equal(base.transfers.length, 12);
  assert.equal(clip.frames[0].length, 36);
  assert.equal(clip.transfers, undefined);
  assert.equal(at(0).conveyors, undefined);
  assert.equal(at(0).cartons, undefined);
  assert.throws(() => distributionPreview({ ...base, kind: "continuous" }));
  assert.throws(() =>
    distributionPreview({ ...base, free: base.free.slice(1) }),
  );
  const equipment = {};
  for (let y = 0; y < 34; y++)
    for (let x = 0; x < 56; x++) {
      const type = equipmentAt(x, y);
      if (!type) continue;
      equipment[type] = (equipment[type] ?? 0) + 1;
      assert.ok(!walkable.has(x + 56 * y));
    }
  assert.deepEqual(equipment, { bay: 192, belt: 120, table: 8, charger: 8 });
  const seen = new Set([0]);
  for (const p of seen) {
    for (const next of [p + 1, p - 1, p + 56, p - 56])
      if (walkable.has(next) && Math.abs((p % 56) - (next % 56)) <= 1)
        seen.add(next);
  }
  assert.equal(seen.size, walkable.size);
  for (const t of [0, 176.6, 582.5, 913.99]) {
    const frame = at(t),
      old = poseAt(base, t * 100);
    for (const [i, r] of old.robots.entries()) {
      const { x, y, goal } = frame.robots[i];
      assert.ok(Math.hypot(x - r.x - coreX, y - r.y - coreY) < 1e-8);
      assert.deepEqual(goal, [r.goal[0] + coreX, r.goal[1] + coreY]);
    }
    for (const [kind, x, y, , lift, owner] of frame.cargo) {
      assert.ok(kind >= 1 && kind <= 3 && owner < 24);
      if (lift > 0)
        assert.ok(
          Math.hypot(frame.robots[owner].x - x, frame.robots[owner].y - y) <
            1e-8,
        );
    }
  }
});

test("New AMRs clear the other vehicles, drive with lowered forks and charge only when empty at their docks", () => {
  const charges = new Set(),
    raised = new Set();
  for (let tick = 0; tick < clip.periodTicks; tick += 0.25) {
    const frame = at(tick),
      next = at(tick + 0.25);
    for (let i = 24; i < 36; i++) {
      const { x, y, goal } = frame.robots[i],
        unit = frame.handling[i];
      const speed = Math.hypot(next.robots[i].x - x, next.robots[i].y - y) * 40;
      assert.ok(speed < 1.61);
      assert.ok(walkable.has(Math.round(x) + 56 * Math.round(y)));
      assert.ok(walkable.has(goal[0] + 56 * goal[1]));
      for (let j = 0; j < i; j++) {
        const r = frame.robots[j];
        assert.ok(
          Math.hypot(x - r.x, y - r.y) > 1.5,
          "AMRs " + i + " and " + j + " at " + tick,
        );
      }
      if (unit.height > rollerHeight || unit.reach > 0) {
        assert.equal(speed, 0);
        assert.equal(unit.model, "stacker");
        if (unit.reach > 0) assert.equal(unit.height, shelfHeight(unit.level));
        raised.add(i);
      }
      if (unit.phase === "pick" || unit.phase === "place")
        assert.equal(speed, 0);
      const delta = next.handling[i].battery - unit.battery;
      assert.ok(Math.abs(delta) < 0.002);
      assert.ok(unit.battery > 0 && unit.battery < 100);
      if (unit.phase === "charge") {
        charges.add(i);
        assert.equal(speed, 0);
        assert.ok(!unit.loaded);
        assert.equal(
          equipmentAt(
            x + (unit.model === "roller" ? 1 : -1) * centerZones[unit.zone].sx,
            y,
          ),
          "charger",
        );
        assert.ok(delta > 0);
      } else assert.ok(delta < 0);
    }
  }
  assert.equal(charges.size, 12);
  assert.equal(raised.size, 8);
});

test("Cases have a single continuous position through both tables, storage and the loop seam", () => {
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.height - b.height);
  }
  function underHood(p) {
    return (
      Math.min(Math.abs(p.x - 26), Math.abs(p.x - 29)) < 0.02 &&
      equipmentAt(Math.round(p.x), p.y) === "belt"
    );
  }
  let previous = at(0).parcels,
    entered = 0,
    left = 0;
  for (let tick = 0.5; tick <= clip.periodTicks; tick += 0.5) {
    const cases = at(tick).parcels;
    const matched = new Set();
    for (const p of cases) {
      const match = previous.find((q) => distance(q, p) < 0.09);
      if (!match) {
        assert.ok(underHood(p), "case appeared at " + tick);
        entered++;
      } else {
        assert.ok(!matched.has(match), "duplicated case at " + tick);
        matched.add(match);
      }
    }
    for (const p of previous)
      if (!matched.has(p)) {
        assert.ok(underHood(p), "case disappeared at " + tick);
        left++;
      }
    previous = cases;
  }
  assert.deepEqual([entered, left], [8, 8]);
  for (const zone of centerZones) {
    const high = shelfHeight(zone.bays[0].level);
    for (const [elapsed, x, y, height = rollerHeight] of [
      [0, 12, 2],
      [25, 11, 2],
      [90, 6, 2],
      [115, 5, 2],
      [138, 5, 2],
      [163, 4, 2],
      [333, 4, 14],
      [391, 4, 14, high],
      [405, 3, 14, high],
      [914, 3, 14, high],
      [1112, 3, 14, high],
      [1126, 4, 14, high],
      [1371, 4, 6],
      [1396, 5, 6],
      [1544, 5, 6],
      [1569, 6, 6],
      [1634, 11, 6],
      [1659, 12, 6],
    ]) {
      const [u, v] = zone.cell(x, y);
      const view = at(clip.periodTicks + elapsed - zone.offset);
      assert.equal(
        view.parcels.filter((p) => distance(p, { x: u, y: v, height }) < 1e-7)
          .length,
        1,
      );
    }
  }
});

test("Chapters and completion counts are reproducible after seeks, including charging and both high-bay operations", () => {
  const schedule = deliverySchedule(clip);
  assert.deepEqual(
    schedule.map((row) => row.length),
    [...Array(24).fill(3), ...Array(4).fill(4), ...Array(8).fill(2)],
  );
  const final = observerStats(at(913.99), schedule);
  assert.equal(
    final.reduce((n, r) => n + r.jobs, 0),
    104,
  );
  for (const [kind, phase, delay] of [
    [4, "pick", 20],
    [5, "place", 30],
    [6, "charge", 30],
    [7, "place", 30],
    [8, "pick", 30],
  ]) {
    const { tick, slot } = inspection(clip, kind);
    const frame = at(tick + delay);
    assert.equal(observerStats(frame, schedule)[slot].phase, phase);
    assert.deepEqual(at(tick + delay + clip.periodTicks), frame);
  }
  assert.deepEqual(at(0), at(clip.periodTicks));
  assert.deepEqual(observerStats(at(913.99), schedule), final);
});

test("The 3D scene reserves one contact per charger and fits every moving assembly in its instance buffer", async () => {
  const { Vector3, Color } = await import("three/webgpu");
  const { centerMachinery } = await import(
    "../src/components/training/centerEquipment.ts"
  );
  const { group, update } = centerMachinery();
  const map = trainingBounds(clip.free);
  const eye = new Vector3(0, 4, 0);
  const everything = { intersectsSphere: () => true };
  const count = (name) => group.getObjectByName(name).count;
  const lamps = group.getObjectByName("Charger contacts");
  const lampColor = new Color();
  for (let tick = 0; tick < clip.periodTicks; tick++) {
    const frame = at(tick);
    update(frame, map, everything, eye);
    for (const mesh of group.children) {
      assert.ok(mesh.count <= mesh.instanceMatrix.count, mesh.name);
      assert.equal(mesh.visible, mesh.count > 0);
    }
    assert.equal(count("Bidirectional roller deck"), 4);
    assert.equal(count("Stacker mast"), 8);
    assert.equal(count("Telescoping forks"), 24);
    assert.equal(
      count("Through cartons") + count("Distant cartons"),
      frame.parcels.length,
    );
    assert.equal(lamps.count, 8);
    let active = 0;
    for (let i = 0; i < lamps.count; i++) {
      lamps.getColorAt(i, lampColor);
      if (lampColor.getHex() === 0x43ff96) active++;
    }
    assert.equal(
      active,
      frame.handling.filter((unit) => unit?.phase === "charge").length,
    );
  }
  update(at(0), map, { intersectsSphere: () => false }, eye);
  assert.equal(count("Stacker mast") + count("Bidirectional roller deck"), 0);
  assert.equal(count("Through cartons") + count("Distant cartons"), 0);
  assert.equal(lamps.count, 8);
});

test("Both tracking views pass rack corners smoothly and keep the lens outside high bays", async () => {
  const { centerCamera, rackCamera } = await import(
    "../src/components/training/tracking.ts"
  );
  const { scenePosition } = await import(
    "../src/components/map/three/coordinates.ts"
  );
  const map = trainingBounds(clip.free);
  const guard = rackCamera(clip.free, map, true);
  for (const low of [true, false]) {
    const previous = [];
    for (let tick = 0; tick <= clip.periodTicks; tick += 0.25) {
      const frame = at(tick);
      frame.handling.forEach((unit, i) => {
        const { x, z } = scenePosition(map, frame.robots[i]);
        const { dx, dy, dz, target } = guard(
          x,
          z,
          centerCamera(x, z, unit, low),
        );
        const eye = [x + dx, target + dy, z + dz];
        assert.ok(eye[1] < 9.9, "roof disappears above the lift");
        const obstacle = equipmentAt(
          Math.round(eye[0] + 27.5),
          Math.round(16.5 - eye[2]),
        );
        if (obstacle === "bay") assert.ok(eye[1] > 7.2);
        if (previous[i]) {
          const step = Math.hypot(...eye.map((v, k) => v - previous[i][k]));
          assert.ok(
            step < 0.17,
            "camera jump at " + tick + " for " + i + ": " + step,
          );
        }
        previous[i] = eye;
      });
    }
  }
});
