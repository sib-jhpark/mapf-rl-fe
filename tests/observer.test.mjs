import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";
import {
  deliverySchedule,
  observerStats,
  replaySpeed,
} from "../src/components/training/observerStats.ts";
import { previewCamera } from "../src/components/training/tracking.ts";
import {
  vehicleHeights,
  pickVehicle,
} from "../src/components/training/observerProjection.ts";
import { nextFrameTime, poseAt } from "../src/components/training/playback.ts";
import { previewGeometry } from "../src/components/training/previewLanes.ts";

const demo = adaptTrajectory(
  JSON.parse(
    readFileSync(
      new URL("../public/models/preview-24.json", import.meta.url),
      "utf8",
    ),
  ),
  "preview",
);
const schedule = deliverySchedule(demo);
const at = (tick) => observerStats(poseAt(demo, tick * demo.tickMs), schedule);

test("Both maps use the demo's floor markings only on its north-up 26 by 14 layout", () => {
  const cells = new Set(demo.free.map(([x, y]) => x + 26 * (13 - y)));
  const occupied = (x, y) => !cells.has(x + 26 * y);
  assert.ok(previewGeometry(26, 14, occupied));
  assert.equal(previewGeometry(26, 15, occupied), false);
  cells.add(2 + 26 * 2);
  assert.equal(previewGeometry(26, 14, occupied), false);
});

test("Preview counts 72 parked loads and 12 carton discharges per loop without accumulating seek state", () => {
  assert.equal(schedule.length, 24);
  assert.equal(schedule.flat().length, 84);
  for (const [slot, ticks] of schedule.entries()) {
    const boxes = demo.transfers.filter((t) => t.slot === slot);
    assert.equal(ticks.length, 3 + boxes.length);
    assert.deepEqual(
      ticks,
      [...ticks].sort((a, b) => a - b),
    );
    assert.ok(ticks.every((t) => t >= 0 && t < demo.periodTicks));
    for (const tick of ticks) {
      assert.equal(at(tick)[slot].jobs, ticks.indexOf(tick) + 1);
      if (tick > 0)
        assert.equal(at(tick - 0.25)[slot].jobs, ticks.indexOf(tick));
    }
  }
  const midpoint = at(350.25);
  assert.equal(
    at(demo.periodTicks - 0.5).reduce((n, row) => n + row.jobs, 0),
    84,
  );
  assert.deepEqual(at(demo.periodTicks), at(0));
  assert.deepEqual(at(350.25), midpoint);
  assert.deepEqual(at(demo.periodTicks + 350.25), midpoint);
  assert.deepEqual(deliverySchedule(demo), schedule);
});

test("Carton pickup and placement override carry until the head has cleared, including wrap", () => {
  assert.ok(demo.transfers.some(({ place }) => place > demo.periodTicks));
  for (const { slot, pick, place } of demo.transfers) {
    for (const [tick, phase] of [
      [pick - 0.25, "empty"],
      [pick, "pick"],
      [pick + 24, "pick"],
      [pick + 24.25, "carry"],
      [place, "place"],
      [place + 24, "place"],
      [place + 24.25, "empty"],
    ]) {
      const row = at(tick)[slot];
      assert.equal(row.phase, phase);
      assert.equal(row.kind, phase === "empty" ? 0 : 4);
    }
    const release = (place + 19) % demo.periodTicks;
    assert.ok(schedule[slot].includes(release));
    assert.equal(at(release)[slot].jobs, at(release - 0.25)[slot].jobs + 1);
  }
});

test("Only attached cargo is reported and a hold overrides any preview action", () => {
  const frame = {
    ...poseAt(demo, 0),
    cargo: [
      [2, 0, 0, 0, 0, -1, 0],
      [1, 0, 0, 0, 0, 0, 0],
      [2, 0, 0, 0, 0, 1, 0.1],
      [3, 0, 0, 0, 0.9, 2, 1],
      [1, 0, 0, 0, 1, 3, 1],
    ],
    cartons: [4],
    conveyors: [{ slot: 4, elapsed: 2, pick: true }],
  };
  frame.robots[4].held = true;
  const before = structuredClone(frame);
  assert.deepEqual(
    observerStats(frame)
      .slice(0, 6)
      .map((r) => [r.kind, r.phase]),
    [
      [1, "engage"],
      [2, "lift"],
      [3, "lift"],
      [1, "carry"],
      [4, "held"],
      [0, "empty"],
    ],
  );
  assert.deepEqual(frame, before);
});

test("Live and DEV use recorded jobs, held and measured yaw or cardinal fallback only", () => {
  for (const kind of ["queue", "continuous"]) {
    const frame = {
      ...poseAt(demo, 0),
      kind,
      robots: [0, 1, 2, 3, 0, 3].map((heading, slot) => ({
        heading,
        yawRadians: [null, undefined, null, undefined, 0, 2.7][slot],
        jobs: slot + 10,
        held: slot === 2,
      })),
    };
    const yaw = [Math.PI / 2, 0, -Math.PI / 2, -Math.PI, 0, 2.7];
    assert.deepEqual(
      observerStats(frame, schedule),
      yaw.map((angle, slot) => ({
        slot,
        jobs: slot + 10,
        kind: 0,
        phase: slot === 2 ? "held" : "active",
        yaw: angle,
      })),
    );
  }
  assert.deepEqual(
    deliverySchedule({ ...demo, kind: "continuous" }),
    demo.frames[0].map(() => []),
  );
});

test("Speed uses only the adjacent recorded interval, including the preview seam", () => {
  const clip = {
    kind: "continuous",
    periodTicks: 2,
    tickMs: 100,
    frames: [[[0, 0]], [[0.03, 0.04]], [[0.03, 0.04]]],
  };
  assert.equal(replaySpeed(clip, 0.99, 0), 0.5);
  assert.equal(replaySpeed(clip, 1, 0), 0);
  assert.equal(replaySpeed(clip, 2, 0), undefined);
  assert.equal(replaySpeed(clip, 0, 2), undefined);
  const last = demo.frames.at(-1)[0],
    first = demo.frames[0][0];
  assert.equal(
    replaySpeed(demo, demo.periodTicks - 0.1, 0),
    (Math.hypot(first[0] - last[0], first[1] - last[1]) * 1000) / demo.tickMs,
  );
});

test("Picking prioritizes the visible label, then the nearest vehicle", () => {
  const back = {
    slot: 3,
    x: 62,
    y: 110,
    top: 60,
    depth: 10,
    radius: 15,
    labelY: 55,
  };
  const front = {
    slot: 1,
    x: 62,
    y: 80,
    top: 46,
    depth: 6,
    radius: 20,
    labelY: null,
  };
  assert.equal(pickVehicle([front, back], 62, 43), 3);
  assert.equal(pickVehicle([back, front], 62, 67), 1);
  assert.equal(pickVehicle([front, back], 62, 111), 3);
  assert.equal(pickVehicle([front, back], 180, 80), undefined);
  assert.equal(pickVehicle([], 62, 43), undefined);
});

test("Picking includes raised loads, ignores parked cargo and clears old heights", () => {
  const heights = new Float32Array(4);
  vehicleHeights(
    {
      cargo: [
        [1, 0, 0, 0, 1, 0],
        [2, 0, 0, 0, 1, 1],
        [3, 0, 0, 0, 0, -1],
      ],
      cartons: [2],
    },
    heights,
  );
  assert.deepEqual(heights, new Float32Array([1.221, 1.451, 0.555, 0.315]));
  vehicleHeights({}, heights);
  assert.deepEqual(heights, new Float32Array(4).fill(0.315));
});

test("Thirty and sixty FPS retain cadence through jitter and discard stale deadlines", () => {
  for (const hz of [60, 120])
    for (const cap of [30, 60]) {
      let due = 0;
      const drawn = [];
      for (let i = 0; i < hz * 3; i++) {
        const t = 1000 + (i * 1000) / hz + [0, 1.4, -1.2, -0.4][i % 4];
        const next = nextFrameTime(t, due, cap, i === 0);
        if (next === undefined) continue;
        due = next;
        drawn.push(i);
      }
      assert.deepEqual(
        drawn,
        Array.from({ length: cap * 3 }, (_, i) => (i * hz) / cap),
      );
      assert.equal(nextFrameTime(5400, due, cap, false), 5400 + 1000 / cap);
      assert.equal(nextFrameTime(3999, due, cap, true), 3999 + 1000 / cap);
    }
});

test("Both tracking cameras clear the conveyor masts throughout the recording", () => {
  for (const low of [true, false]) {
    const previous = [];
    for (const list of demo.frames)
      for (const [slot, [x, y]] of list.entries()) {
        const px = x - 12.5,
          pz = 6.5 - y;
        const shot = previewCamera(px, pz, low);
        const { dx, dy, dz } = shot;
        assert.ok(Number.isFinite(dx + dy + dz) && dy > 0);
        const prior = previous[slot];
        if (prior) {
          const angle = Math.atan2(
            dx * prior.dz - dz * prior.dx,
            dx * prior.dx + dz * prior.dz,
          );
          assert.ok(
            Math.abs(angle) < Math.PI / 30,
            "automated camera swung over six degrees per 100 ms",
          );
        }
        previous[slot] = shot;
        // Each mast is 1.317 m outside the 5.5 m transfer lane. Its
        // half-diagonal is below 0.1 m. Check the whole sight line.
        for (const bay of [-9.5, -7.5, 3.5, 5.5])
          for (const side of [1, -1])
            for (const offset of [-0.435, 0.435]) {
              const u = bay + offset - px,
                v = side * 6.817 - pz;
              const t = Math.min(
                1,
                Math.max(0, (u * dx + v * dz) / (dx * dx + dz * dz)),
              );
              if (0.15 + t * (shot.target + dy - 0.15) > 2.2) continue;
              assert.ok((u - t * dx) ** 2 + (v - t * dz) ** 2 > 0.1 ** 2);
            }
      }
  }
});

test("The monitor summary follows a seek, rewind and repeated preview loop", () => {
  for (const tick of [320, 0, demo.periodTicks + 320]) {
    const rows = at(tick);
    assert.equal(rows.length, 24);
    assert.equal(
      rows.reduce((total, row) => total + row.jobs, 0),
      tick === 0 ? 0 : 27,
    );
    if (tick === 0) continue;
    assert.equal(rows.filter((row) => row.phase === "carry").length, 11);
    assert.equal(rows[0].kind, 3);
    assert.equal(rows[0].phase, "carry");
    assert.equal(rows[0].jobs, 1);
  }
});

test("The roster keeps the 100th vehicle and reports its protective hold", () => {
  const frame = {
    kind: "continuous",
    robots: Array.from({ length: 100 }, (_, slot) => ({
      heading: 1,
      jobs: slot,
      held: slot === 99,
    })),
  };
  const rows = observerStats(frame);
  assert.equal(rows.length, 100);
  assert.deepEqual(
    rows.filter((row) => row.phase === "held").map((row) => row.slot),
    [99],
  );
  assert.equal(
    rows.reduce((total, row) => total + row.jobs, 0),
    4950,
  );
});
