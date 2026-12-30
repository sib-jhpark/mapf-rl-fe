import { rollerHeight } from "../src/components/training/centerLayout.ts";
import { vehicleHeights } from "../src/components/training/observerProjection.ts";
import { fulfillmentCamera } from "../src/components/training/tracking.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  adaptTrajectory,
  maxTrainingCells,
} from "../src/contracts/adapters/localTraining.ts";
import {
  W,
  H,
  allowed,
  bands,
  cell,
  chargers,
  desks,
  fulfillmentCells,
  isFulfillment,
  pathTo,
  operatorY,
  portByCell,
  ports,
  slots,
  starts,
} from "../src/domain/map/fulfillment.ts";
import {
  fulfillmentOverview,
  fulfillmentPlanHome,
  planPoint,
  trainingBounds,
} from "../src/components/training/geometry.ts";
import { PlanCamera } from "../src/components/training/planCamera.ts";
import { planNodeAt } from "../src/components/training/planNode.ts";
import {
  deliverySchedule,
  observerStats,
} from "../src/components/training/observerStats.ts";
import { fulfillmentPreview } from "../src/components/training/fulfillmentDemo.ts";
import { brief } from "../src/components/training/fulfillmentScenarios.ts";
import { inspection, poseAt } from "../src/components/training/playback.ts";

const clip = fulfillmentPreview();
const bounds = trainingBounds(clip.free);
const at = (x, y) =>
  planNodeAt(bounds, clip.free, false, planPoint(bounds, x, y));
const frame = (tick) => poseAt(clip, tick * clip.tickMs);
const profile = (list) =>
  ["P", "M", "G"].map((type) => list.filter((r) => r.type === type).length);
const key = (p) => cell(p.x, p.y);

test("FC-100 opens and resets to the robot floor, with the truck yards beyond it", () => {
  const camera = new PlanCamera();
  const edges = () => [0, 620].map((y) => camera.unproject({ x: 492, y }).y);
  for (const fit of [5, 3]) {
    const view = {
      cx: 492,
      cy: 310,
      width: W,
      height: H,
      fit,
      home: fulfillmentPlanHome(620, fit),
    };
    camera.configure(view);
    assert.deepEqual(edges(), [13, 93]);
    camera.gesture(0.8);
    camera.gesture(0.8);
    camera.configure(view);
    assert.ok(edges()[0] < -9 && edges()[1] > H + 9);
    camera.reset();
    camera.configure(view);
    assert.deepEqual(edges(), [13, 93]);
  }
});

test("FC-100 perspective view covers the same north and south floor limits as the plan", () => {
  const { z, distance } = fulfillmentOverview(34, 0.69);
  const tilt = Math.atan(0.69);
  const height = distance * Math.cos(tilt);
  const eye = z + distance * Math.sin(tilt);
  const edges = [17, -17].map((angle) =>
    Math.round(eye - height * Math.tan(tilt + (angle * Math.PI) / 180) + H / 2),
  );
  assert.deepEqual(edges, [13, 93]);
});

test("FC-100 is a local floor with four staffed positions and two unmanned buffers", () => {
  assert.deepEqual([bounds.widthCells, bounds.heightCells], [120, 100]);
  assert.equal(clip.free.length, 7291);
  assert.equal(brief.freeCells, clip.free.length);
  assert.ok(clip.free.length > maxTrainingCells);
  assert.equal(isFulfillment(clip), true);
  assert.equal(isFulfillment({ ...clip, free: clip.free.slice() }), false);
  assert.throws(() => adaptTrajectory(clip, "preview"), /24-AMR preview/);
  const pose = [0, 0, 0, 0, 0, 0, false];
  const recording = {
    contractVersion: "1.0.0",
    kind: "continuous",
    scene: clip.scene,
    tickMs: 100,
    periodTicks: 1,
    frames: [[pose], [pose]],
    free: [[0, 0]],
  };
  assert.equal(isFulfillment(adaptTrajectory(recording, "continuous")), false);
  assert.throws(
    () =>
      adaptTrajectory({ ...recording, free: clip.free.slice() }, "continuous"),
    /Invalid AMR trajectory/,
  );
  assert.deepEqual(
    desks.map((d) => d.id),
    ["R10a", "R10b", "R11a", "R11b"],
  );
  assert.deepEqual(
    brief.workers.map((w) => w.desk),
    desks.map((d) => d.id),
  );
  assert.deepEqual(profile(starts), [20, 40, 40]);
  assert.deepEqual(profile(slots), [400, 480, 0]);
  assert.equal(new Set(starts.map(key)).size, 100);
  assert.equal(new Set(starts.map((r) => r.id)).size, 100);
  const stations = Object.values(ports);
  assert.equal(stations.length, 172);
  assert.equal(portByCell.size, stations.length);
  assert.ok(stations.every((p) => at(p.x, p.y).traversable));
  for (const section of ["amrWait", "agvWait"]) {
    const bays = desks.flatMap((d) => d[section]);
    assert.equal(new Set(bays).size, 24);
    assert.ok(bays.every((b) => ports[b].kind === section));
  }
  for (const { zone, x, drop, collect, pickups } of desks) {
    assert.equal(at(x, operatorY).zone, zone);
    assert.equal(at(x, operatorY).type, "workstation");
    assert.equal(at(x, operatorY).traversable, false);
    assert.deepEqual([ports[drop].x, ports[drop].y], [x, operatorY - 1]);
    assert.deepEqual(
      pickups.map((id) => [ports[id].x, ports[id].y]),
      [
        [x, operatorY + 1],
        [x + 1, operatorY + 1],
      ],
    );
    for (const id of pickups) {
      assert.equal(ports[id].kind, "pickup");
      assert.equal(ports[id].type, "G");
    }
    for (const name of [drop, collect, ...pickups]) {
      const p = ports[name];
      const face = at(p.x, p.y);
      assert.equal(face.zone, name);
      assert.equal(face.service, p.kind);
    }
  }
  assert.equal(at(14, operatorY).zone, "R9");
  assert.equal(at(99, operatorY).zone, "R12");
  for (const x of [14, 99]) assert.equal(at(x, operatorY).type, "buffer");
  assert.equal(at(15, 0).zone, "IN1");
  assert.equal(at(15, 5).type, "conveyor");
  assert.equal(at(105, 99).zone, "OUT4");
  assert.equal(at(6, 18).model, "P");
  assert.equal(at(32, 33).model, "M");
  assert.equal(at(59, 54).traversable, false);
  assert.equal(at(60, 54).traversable, true);
});

test("Each high bay has four two-metre through aisles serving both rack faces", () => {
  for (const zone of ["R1", "R4", "R5", "R8"]) {
    const racks = slots.filter((s) => s.zone === zone);
    const { x, y } = racks[0];
    for (const rack of racks) {
      assert.equal(Math.abs(rack.x - rack.accessX), 1);
      assert.equal(rack.y, rack.accessY);
    }
    for (const dx of [2, 6, 10, 14])
      for (const lane of [x + dx, x + dx + 1]) {
        const path = pathTo({ x: lane, y: y - 1 }, { x: lane, y: y + 10 }, "P");
        assert.equal(path.length, 12);
        assert.ok(path.every(([u, v]) => u === lane && at(u, v).traversable));
      }
  }
});

test("Only AGVs can reach the six northern charger sets, including each queue", () => {
  assert.deepEqual(profile(chargers), [4, 6, 6]);
  const agv = chargers.filter((c) => c.type === "G");
  assert.deepEqual(
    agv.map((c) => c.x),
    [0, 0, 0, W - 1, W - 1, W - 1],
  );
  for (const [i, c] of chargers.entries()) {
    assert.equal(at(c.x, c.y).type, "charger");
    assert.equal(at(c.x, c.y).chargerIndex, i);
    const dock = ports[c.dock],
      wait = ports[c.wait];
    assert.equal(at(dock.x, dock.y).chargerIndex, i);
    assert.equal(at(wait.x, wait.y).service, "chargeWait");
    for (const p of [dock, wait]) {
      assert.equal(p.type, c.type);
      if (c.type === "G") {
        assert.ok(p.y > bands.P[1] && p.y > bands.M[1]);
        assert.throws(() => pathTo(starts[0], p, "P"), /접근 불가/);
      } else assert.ok(p.y < bands.G[0]);
    }
  }
});

test("The closure preserves access to every assigned slot, start, goal and endpoint", () => {
  const adjacent = (x, y) => [
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ];
  for (const closed of [true, false])
    for (const model of ["P", "M", "G"]) {
      const queue = [[60, 51]],
        reached = new Set([cell(60, 51)]);
      for (const [x, y] of queue) {
        for (const [a, b] of adjacent(x, y)) {
          if (!allowed(a, b, model, closed)) continue;
          const k = cell(a, b);
          if (reached.has(k) || portByCell.has(k)) continue;
          reached.add(k);
          queue.push([a, b]);
        }
      }
      for (const p of Object.values(ports))
        if (p.type.includes(model)) {
          assert.ok(allowed(p.x, p.y, model, closed));
          assert.ok(
            adjacent(p.x, p.y).some(
              ([x, y]) =>
                x >= 0 && x < W && y >= 0 && y < H && reached.has(cell(x, y)),
            ),
            p.name,
          );
        }
      for (const p of slots)
        if (p.type === model)
          assert.ok(reached.has(cell(p.accessX, p.accessY)), p.zone);
      for (const [i, r] of starts.entries())
        if (r.type === model) {
          assert.ok(reached.has(key(r)), r.id);
          assert.ok(reached.has(key(brief.S5.goals[i])), r.id);
        }
    }
  const start = brief.S2.probes[0],
    end = ports[start.target];
  assert.equal(pathTo(start, end, "M").length - 1, 13);
  assert.equal(pathTo(start, end, "M", true).length - 1, 75);
});

test("All six exported scenarios use the same desks, fleet and grid as the viewer", () => {
  assert.equal(brief.scenarios.length, 6);
  assert.equal(brief.S5.goals.length, 100);
  assert.equal(new Set([...starts, ...brief.S5.goals].map(key)).size, 200);
  const orders = brief.continuous.orders;
  assert.equal(orders.length, 750);
  assert.equal(new Set(orders.map((o) => o.store)).size, orders.length);
  assert.equal(orders.filter((o) => o.S3arrival === 1800).length, 20);
  assert.equal(
    orders.filter(
      (o) =>
        o.release >= 1800 && o.release < 2400 && o.S1output.startsWith("O3"),
    ).length,
    70,
  );
  assert.equal(new Set(orders.map((o) => o.pickup)).size, 8);
  for (const o of orders) {
    const desk = desks.find((d) => d.id === o.desk);
    assert.ok(desk.pickups.includes(o.pickup));
    assert.ok(ports[o.input].type.includes(slots[o.store].type));
    assert.equal(ports[o.output].type, "G");
    assert.equal(ports[o.S1output].type, "G");
  }
});

test("The scripted loop stays on the four-neighbour grid and keeps its clearance between samples", () => {
  const moved = new Set();
  for (const [t, poses] of clip.frames.entries()) {
    const next = clip.frames[(t + 1) % clip.periodTicks];
    const occupied = new Set();
    for (const [i, [x, y]] of poses.entries()) {
      const [u, v] = next[i],
        r = starts[i];
      const a = Math.round(x),
        b = Math.round(y),
        k = cell(a, b);
      assert.ok(allowed(a, b, r.type));
      assert.ok(!occupied.has(k));
      occupied.add(k);
      const p = portByCell.get(k);
      if (p)
        assert.ok(
          clip.visits[i].some((visit) => visit.name === p.name),
          p.name,
        );
      assert.ok((x === u || y === v) && Math.hypot(x - u, y - v) < 0.15);
      if (x !== u || y !== v) moved.add(i);
      // Minimise squared separation over each linear interpolation interval.
      for (let j = 0; j < i; j++) {
        const dx = x - poses[j][0],
          dy = y - poses[j][1];
        if (Math.abs(dx) > 1.3 || Math.abs(dy) > 1.3) continue;
        const vx = u - next[j][0] - dx,
          vy = v - next[j][1] - dy;
        const f = Math.max(
          0,
          Math.min(1, -(vx * dx + vy * dy) / (vx * vx + vy * vy || 1)),
        );
        assert.ok(Math.hypot(dx + f * vx, dy + f * vy) >= 1 - 1e-8);
      }
    }
  }
  assert.equal(moved.size, 100);
});

test("Seeking preserves handoff order, empty returns, service phases and job counts", () => {
  const schedule = deliverySchedule(clip);
  const visit = (name) => clip.visits.flat().find((v) => v.name === name);
  for (const [i, desk] of desks.entries()) {
    const drop = visit(desk.drop),
      pickup = clip.handoffs[i].pickup,
      collect = visit(desk.collect);
    assert.ok(pickup.start >= drop.end + brief.continuous.workerSeconds * 10);
    assert.ok(collect.start >= pickup.end);
    const waiting = frame(collect.start - 1).cargo.find(
      (pose) => pose[5] === -1 && pose[1] === desk.x + 2,
    );
    assert.equal(waiting[2], ports[desk.collect].y);
    const index = clip.visits.findIndex((list) => list.includes(pickup));
    assert.equal(starts[index].type, "G");
    assert.ok(desk.pickups.includes(pickup.name));
    assert.ok(
      frame(pickup.start).parcels.some(
        (p) => p.scanning && p.x === desk.x + 1 && p.y === operatorY,
      ),
    );
    const lower = frame(pickup.start + 17);
    assert.equal(lower.reaches[i], 1);
    assert.ok(
      lower.parcels.some(
        (p) =>
          p.x === ports[pickup.name].x &&
          p.y === ports[pickup.name].y &&
          Math.abs(p.height - rollerHeight) < 1e-6,
      ),
    );
    assert.equal(observerStats(lower)[index].phase, "pick");
    const carrying = frame(pickup.end + 0.25);
    assert.equal(observerStats(carrying)[index].phase, "carry");
    assert.ok(carrying.cartons.includes(index));
    const heights = new Float32Array(100);
    vehicleHeights(carrying, heights);
    assert.ok(Math.abs(heights[index] - rollerHeight - 0.24) < 1e-5);
    const out = frame(clip.visits[index][1].start + 20);
    assert.ok(
      out.parcels.some(
        (p) =>
          p.x === out.robots[index].x && p.y > 81 && p.height === rollerHeight,
      ),
    );
    const returning = clip.visits.findIndex((list) => list.includes(collect));
    assert.ok(frame(collect.end).emptyCarriers.has(returning));
  }
  for (const [id, expected] of [
    [10, "G017"],
    [11, "G021"],
    [6, "G002"],
    [7, "G021"],
    [2, "M020"],
    [3, "P015"],
    [9, "P005"],
    [4, "P001"],
  ]) {
    const { slot, tick } = inspection(clip, id);
    assert.equal(starts[slot].id, expected);
    assert.ok(tick >= 0 && tick < clip.periodTicks);
  }
  const charge = visit("CH06");
  const row = observerStats(frame(charge.start)).find(
    (r) => r.charger === "CH06",
  );
  assert.equal(row.vehicle.id, "G002");
  assert.equal(row.phase, "charge");
  const completed = (t) =>
    observerStats(frame(t), schedule).reduce((sum, r) => sum + r.jobs, 0);
  // 8 putaways, 4 desk deliveries, 4 outbound drops, 4 carrier returns.
  assert.equal(completed(clip.periodTicks - 0.1), 20);
  assert.equal(completed(clip.periodTicks), 0);
});

test("FC follow shots face the operator from the aisle and the trucks from inside", () => {
  for (const low of [false, true]) {
    assert.ok(fulfillmentCamera(0, -8.5, true, low).dz < 0);
    assert.ok(fulfillmentCamera(0, -31.5, true, low).dz > 0);
    assert.ok(fulfillmentCamera(0, -0.5, false, low).dz > 0);
    assert.ok(fulfillmentCamera(0, 37.5, false, low).dz < 0);
    assert.ok(fulfillmentCamera(-58.5, -18.5, true, low).dx > 0);
    assert.ok(fulfillmentCamera(58.5, -18.5, true, low).dx < 0);
  }
});
