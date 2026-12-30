import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";
import { distributionPreview } from "../src/components/training/centerDemo.ts";
import {
  centerZones,
  equipmentAt,
  coreX,
  recordedY,
  centerWidth,
  centerDepth,
  chargers,
  lines,
  outside,
  tableY,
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
const walkable = new Set(clip.free.map(([x, y]) => x + centerWidth * y));

test("The four working zones share one connected floor, with equipment excluded from travel", () => {
  const bounds = trainingBounds(clip.free);
  assert.deepEqual([bounds.widthCells, bounds.heightCells], [60, 38]);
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
  for (let y = 0; y < centerDepth; y++)
    for (let x = 0; x < centerWidth; x++) {
      const type = equipmentAt(x, y);
      if (!type) continue;
      equipment[type] = (equipment[type] ?? 0) + 1;
      assert.ok(!walkable.has(x + centerWidth * y));
    }
  assert.deepEqual(equipment, { bay: 192, belt: 124, table: 8, charger: 10 });
  const seen = new Set([0]);
  for (const p of seen) {
    for (const next of [p + 1, p - 1, p + centerWidth, p - centerWidth])
      if (
        walkable.has(next) &&
        Math.abs((p % centerWidth) - (next % centerWidth)) <= 1
      )
        seen.add(next);
  }
  assert.equal(seen.size, walkable.size);
  for (const t of [0, 176.6, 582.5, 913.99, 914, 914.5, 1511.34, 1827.99]) {
    const frame = at(t),
      old = poseAt(base, t * 100);
    for (const [i, r] of old.robots.entries()) {
      const { x, y, goal } = frame.robots[i];
      assert.ok(Math.hypot(x - r.x - coreX, y - recordedY(r.y)) < 1e-8);
      assert.deepEqual(goal, [r.goal[0] + coreX, recordedY(r.goal[1])]);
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

test("The travel arrow follows each leg and holds its arrival bearing through stops and replay wrap", () => {
  const bearings = new Map();
  for (let tick = 0; tick < clip.periodTicks * 2; tick++) {
    const frame = at(tick);
    const next = clip.frames[(tick + 1) % clip.periodTicks];
    frame.handling.forEach((unit, slot) => {
      if (!unit) return;
      const robot = frame.robots[slot];
      const dx = next[slot][0] - robot.x;
      const dy = next[slot][1] - robot.y;
      if (dx || dy) bearings.set(slot, Math.atan2(dy, dx));
      if (bearings.has(slot))
        assert.ok(Math.cos(unit.travelYaw - bearings.get(slot)) > 0.999999);
      assert.equal(robot.yawRadians, clip.frames[0][slot][2]);
    });
  }
  assert.equal(bearings.size, 12);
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
      assert.ok(walkable.has(Math.round(x) + centerWidth * Math.round(y)));
      assert.ok(walkable.has(goal[0] + centerWidth * goal[1]));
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
        assert.ok(frame.dockSlots.includes(i));
        assert.ok(delta > 0);
      } else assert.ok(delta < 0);
    }
  }
  assert.equal(charges.size, 12);
  assert.equal(raised.size, 8);
});

test("One central bank has ten type-specific contacts shared by multiple vehicles", () => {
  const contacts = chargers.map(() => new Set());
  assert.equal(new Set(chargers.map((c) => c.id)).size, 10);
  assert.deepEqual(chargers.map((c) => c.model).sort(), [
    ...Array(4).fill("low"),
    ...Array(2).fill("roller"),
    ...Array(4).fill("stacker"),
  ]);
  for (const { x, y, dockY } of chargers) {
    assert.ok(Math.abs(x - (centerWidth - 1) / 2) <= 4.5);
    assert.ok(Math.abs(y - (centerDepth - 1) / 2) <= 2.5);
    assert.equal(Math.abs(y - dockY), 1);
    assert.equal(equipmentAt(x, y), "charger");
    assert.ok(walkable.has(x + centerWidth * dockY));
  }
  for (let tick = 0; tick < clip.periodTicks; tick++) {
    const frame = at(tick),
      stats = observerStats(frame);
    const occupied = frame.dockSlots.filter((s) => s >= 0);
    assert.deepEqual(
      occupied.sort((a, b) => a - b),
      stats.filter((s) => s.phase === "charge").map((s) => s.slot),
    );
    frame.dockSlots.forEach((slot, i) => {
      if (slot < 0) return;
      const { x, y } = frame.robots[slot],
        c = chargers[i];
      assert.deepEqual([x, y], [c.x, c.dockY]);
      assert.equal(stats[slot].charger, c.id);
      assert.equal(frame.handling[slot]?.model ?? "low", c.model);
      assert.ok(!frame.cargo.some((p) => p[5] === slot));
      contacts[i].add(slot);
    });
  }
  assert.ok(contacts.every((slots) => slots.size >= 2));
});

test("Each infeed crosses the southern wall and each discharge crosses the northern wall", () => {
  for (const zone of centerZones) {
    for (const { tip, row, door, table } of lines) {
      assert.equal(equipmentAt(...zone.cell(table, tableY)), "table");
      for (let x = tip; x <= door; x++)
        assert.equal(equipmentAt(...zone.cell(x, row)), "belt");
      for (let y = outside; y <= row; y++)
        assert.equal(equipmentAt(...zone.cell(door, y)), "belt");
      assert.ok(
        zone.incoming
          ? zone.cell(door, outside)[1] < 0
          : zone.cell(door, outside)[1] >= centerDepth,
      );
    }
  }
  for (let tick = 0; tick < clip.periodTicks; tick++) {
    const f = at(tick);
    for (const [slot, unit] of f.handling.entries()) {
      if (!unit || unit.level || !["pick", "place"].includes(unit.phase))
        continue;
      const { x, y } = f.robots[slot];
      const south = y < centerDepth / 2;
      const zone = centerZones[unit.zone];
      if (unit.model === "stacker") {
        assert.equal(
          y,
          unit.phase === "pick" ? tableY : centerDepth - 1 - tableY,
        );
        assert.equal(equipmentAt(x + zone.sx, y), "table");
      } else {
        // The shuttle unloads onto the south table for a stacker to pick.
        // In the north the stacker places, then the shuttle loads for export.
        assert.equal(south, zone.incoming);
        const onBelt = (unit.phase === "pick") === south;
        assert.equal(
          equipmentAt(x + (onBelt ? 1 : -1) * zone.sx, y),
          onBelt ? "belt" : "table",
        );
      }
    }
  }
});

test("Cases have a single continuous position through both tables, storage and the loop seam", () => {
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.height - b.height);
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
        assert.ok(
          Math.abs(p.y - outside) < 0.02 &&
            equipmentAt(p.x, outside) === "belt",
          "case appeared at " + tick,
        );
        entered++;
      } else {
        assert.ok(!matched.has(match), "duplicated case at " + tick);
        matched.add(match);
      }
    }
    for (const p of previous)
      if (!matched.has(p)) {
        assert.ok(
          Math.abs(p.y - (centerDepth - 1 - outside)) < 0.02 &&
            equipmentAt(p.x, centerDepth - 1 - outside) === "belt",
          "case disappeared at " + tick,
        );
        left++;
      }
    previous = cases;
  }
  assert.deepEqual([entered, left], [8, 8]);
  // Trace one case from a southern conveyor to its opposite northern
  // conveyor, including the handoff between the two stackers at the bay.
  for (const zone of centerZones.slice(0, 2)) {
    const high = shelfHeight(zone.bays[0].level);
    for (const [elapsed, x, y, height = rollerHeight] of [
      [0, 7, 1],
      [25, 6, 1],
      [65, 6, 6],
      [90, 5, 6],
      [120, 5, 6],
      [145, 4, 6],
      [305, 4, 14],
      [363, 4, 14, high],
      [377, 3, 14, high],
      [914, 3, 14, high],
      [1531, 3, 14, high],
      [1545, 4, 14, high],
      [1764, 4, 31],
      [1789, 5, 31],
      [2038, 5, 31],
      [2063, 6, 31],
      [2103, 6, 36],
      [2128, 7, 36],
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
    [...Array(24).fill(6), ...Array(4).fill(4), ...Array(8).fill(2)],
  );
  const final = observerStats(at(clip.periodTicks - 0.01), schedule);
  assert.equal(
    final.reduce((n, r) => n + r.jobs, 0),
    176,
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
  assert.deepEqual(observerStats(at(clip.periodTicks - 0.01), schedule), final);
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
    assert.equal(lamps.count, chargers.length);
    let active = 0;
    for (let i = 0; i < lamps.count; i++) {
      lamps.getColorAt(i, lampColor);
      if (lampColor.getHex() === 0x43ff96) active++;
    }
    assert.equal(active, frame.dockSlots.filter((s) => s >= 0).length);
  }
  update(at(0), map, { intersectsSphere: () => false }, eye);
  assert.equal(count("Stacker mast") + count("Bidirectional roller deck"), 0);
  assert.equal(count("Through cartons") + count("Distant cartons"), 0);
  assert.equal(lamps.count, chargers.length);
});

test("Both tracking views pass rack corners smoothly and keep the lens outside high bays", async () => {
  const { centerCamera, rackCamera, previewCamera } = await import(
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
      frame.robots.forEach((_, i) => {
        const unit = frame.handling[i];
        const { x, z } = scenePosition(map, frame.robots[i]);
        const { dx, dy, dz, target } = guard(
          x,
          z,
          unit ? centerCamera(x, z, unit, low) : previewCamera(x, z, low, true),
        );
        const eye = [x + dx, target + dy, z + dz];
        assert.ok(eye[1] < 9.9, "roof disappears above the lift");
        const obstacle = equipmentAt(
          Math.round(eye[0] + (centerWidth - 1) / 2),
          Math.round((centerDepth - 1) / 2 - eye[2]),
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
