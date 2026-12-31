import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  adaptTraining,
  reconcileTraining,
  isTrainingActive,
} from "../src/contracts/adapters/localTraining.ts";
import { CoreApiClient, ProblemError } from "../src/services/api/client.ts";
import { setLiveMapAvailable } from "../src/services/maps/mapGeneration.ts";
import {
  trainingBounds,
  planPoint,
  labYaw,
} from "../src/components/map/geometry.ts";
import { scenePosition } from "../src/components/map/three/coordinates.ts";

const example = () =>
  JSON.parse(
    readFileSync(
      new URL(
        "../src/contracts/fixtures/live-training.example.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );

test("Core training sample accepts fractional poses and rejects unsafe or partial payloads", () => {
  const x = example();
  const p = x.run.progress;
  assert.equal(adaptTraining(x).run.progress.frame.robots[0].x, 1.25);
  assert.equal(adaptTraining({ ...x, run: null }).run, null);
  assert.throws(() => adaptTraining({ ...x, contractVersion: "2" }));
  for (const patch of [
    { heading: 5 },
    { x: NaN },
    { goal: [1] },
    { held: "no" },
  ]) {
    const copy = example();
    Object.assign(copy.run.progress.frame.robots[0], patch);
    assert.throws(() => adaptTraining(copy));
  }
  p.frame.robots = Array.from({ length: 100 }, () => p.frame.robots[0]);
  assert.equal(adaptTraining(x).run.progress.frame.robots.length, 100);
  p.frame.robots.push(p.frame.robots[0]);
  assert.throws(() => adaptTraining(x));
  p.frame = null;
  p.stage = "FIT";
  assert.equal(adaptTraining(x).run.progress.frame, null);
  p.fit = { table: "secondary", depth: 128, horizon: 3000 };
  assert.equal(adaptTraining(x).run.progress.fit.depth, 128);
  p.fit.depth = 3001;
  assert.throws(() => adaptTraining(x));
  p.fit = null;
  p.results[0].capa = -1;
  assert.throws(() => adaptTraining(x));
});

test("Late samples and a delayed start acknowledgement cannot reopen a stopped run", () => {
  const current = example();
  const late = example();
  assert.equal(reconcileTraining(current, late), current);
  late.run.progress.seq--;
  late.run.progress.frame = null;
  assert.equal(reconcileTraining(current, late), current);
  late.available = false;
  const lost = reconcileTraining(current, late);
  assert.equal(lost.available, false);
  assert.equal(lost.run.progress, current.run.progress);
  assert.equal(reconcileTraining(lost, current).available, true);
  const stopped = example();
  stopped.run.status = "STOPPED";
  assert.equal(isTrainingActive(stopped.run), false);
  assert.equal(reconcileTraining(stopped, current), stopped);
  const fresh = example();
  fresh.run.createdAt = "2026-12-30T00:00:00Z";
  fresh.run.runId = "77777777-1111-4222-8333-123456789012";
  fresh.run.progress.seq = 1;
  assert.equal(reconcileTraining(stopped, fresh), fresh);
  assert.equal(reconcileTraining(fresh, stopped), fresh);
});

test("Both views centre cells and preserve north for negative and fractional coordinates", () => {
  const bounds = trainingBounds([
    [-2, -1],
    [0, 0],
    [2, 1],
  ]);
  const corner = planPoint(bounds, -2, 1);
  assert.equal(corner.x, 0.5);
  assert.ok(Math.abs(corner.y - 0.5) < 1e-12);
  assert.deepEqual(scenePosition(bounds, { x: -2, y: 1 }), { x: -2, z: -1 });
  assert.deepEqual(planPoint(bounds, 1.25, 0), { x: 3.75, y: 1.5 });
  assert.deepEqual([0, 1, 2, 3].map(labYaw), [
    Math.PI / 2,
    0,
    -Math.PI / 2,
    -Math.PI,
  ]);
});

test("The offline trainer uses the authenticated client independently of live map control", async (t) => {
  const calls = [];
  const prior = globalThis.fetch;
  setLiveMapAvailable(false);
  t.after(() => {
    globalThis.fetch = prior;
    setLiveMapAvailable(true);
  });
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return Response.json(example(), {
      status: init.method === "GET" ? 200 : 202,
    });
  };
  const client = new CoreApiClient("", () => "csrf");
  const start = {
    requestId: example().run.runId,
    robots: 20,
    maxGenerations: 6,
  };
  const stop = {
    requestId: "00000000-0000-4000-8000-000000000002",
    runId: start.requestId,
  };
  await client.fetchTraining();
  await client.commandTraining(start);
  await client.commandTraining(stop);
  await assert.rejects(
    new CoreApiClient("", () => null).commandTraining(start),
    (e) =>
      e instanceof ProblemError && e.problem.code === "CSRF_TOKEN_UNAVAILABLE",
  );
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      "/api/v1/local-training",
      "/api/v1/local-training/start",
      "/api/v1/local-training/stop",
    ],
  );
  for (const [i, body] of [start, stop].entries()) {
    const { init } = calls[i + 1];
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.headers["X-CSRF-Token"], "csrf");
    assert.deepEqual(JSON.parse(init.body), body);
  }
});

import { adaptTrajectory } from "../src/contracts/adapters/localTraining.ts";
import { inspection, poseAt } from "../src/components/training/playback.ts";
const demo = adaptTrajectory(
  JSON.parse(
    readFileSync(
      new URL("../public/models/preview-24.json", import.meta.url),
      "utf8",
    ),
  ),
  "preview",
);
const at = (tick) => poseAt(demo, tick * demo.tickMs);

test("The complete 24-robot loop keeps raised loads centred, with no simultaneous owners or cartons", () => {
  const kinds = Array.from({ length: 24 }, () => new Set());
  assert.equal(demo.periodTicks, 914);
  for (let t = 0; t < demo.periodTicks; t += 0.5) {
    const f = at(t),
      owners = new Set(f.cartons);
    assert.equal(f.robots.length, 24);
    assert.equal(f.conveyors.length, 8);
    for (const [kind, x, y, yaw, lift, i, extension] of f.cargo) {
      if (i < 0) {
        assert.equal(lift + extension, 0);
        continue;
      }
      assert.ok(!owners.has(i));
      owners.add(i);
      if (!lift) continue;
      assert.equal(extension, 1);
      const r = f.robots[i];
      kinds[i].add(kind);
      assert.equal(Math.hypot(r.x - x, r.y - y), 0);
      assert.ok(Math.cos(r.yawRadians - yaw) > 0.999999);
    }
  }
  assert.ok(kinds.every((k) => k.size === 3));
  for (const k of [1, 2, 3]) {
    const { slot, tick } = inspection(demo, k);
    assert.ok(!at(tick).cargo.some((p) => p[5] === slot));
    const raised = at(tick + 54).cargo.find((p) => p[5] === slot);
    assert.equal(raised[0], k);
    assert.equal(raised[4], 1);
  }
  assert.deepEqual(at(demo.periodTicks), at(0));
});

test("Each carton has one location from roller infeed through suction and transport to outfeed, including wrapped drops", () => {
  assert.equal(demo.transfers.length, 12);
  assert.ok(demo.transfers.some((t) => t.place > demo.periodTicks));
  const start = inspection(demo, 4);
  assert.equal(
    at(start.tick).conveyors.find((s) => s.slot === start.slot).pick,
    true,
  );
  for (const { slot, pick, place, from, to } of demo.transfers) {
    for (let t = pick - 19; t <= place + 43; t += 0.5) {
      const f = at(t);
      const stations = f.conveyors.filter(
        (p) => p.slot === slot && p.boxZ !== null,
      );
      const loaded = f.cartons.includes(slot);
      assert.equal(Number(loaded) + stations.length, 1);
      assert.equal(loaded, t >= pick + 19 && t <= place + 5);
      if (!stations.length) continue;
      const [s] = stations;
      assert.equal(s.pick, t < pick + 19);
      if (s.vacuum) {
        assert.equal(s.boxZ, s.headZ);
        assert.ok(Math.abs(s.boxY + 0.24 - s.headY) < 1e-6);
        const robot = f.robots[slot],
          dock = s.pick ? from : to;
        assert.ok(Math.hypot(robot.x - dock[0], robot.y - dock[1]) < 0.001);
      } else assert.equal(s.boxY, 0.315);
    }
  }
});

test("DEV playback uses the shortest rotation and ends at the recorded final tick", async (t) => {
  const record = {
    contractVersion: "1.0.0",
    kind: "continuous",
    scene: "fixture",
    free: [
      [0, 0],
      [1, 0],
    ],
    periodTicks: 1,
    tickMs: 100,
    frames: [
      [[0, 0, Math.PI - 0.1, 1, 0, 0, false]],
      [[1, 0, -Math.PI + 0.1, 0, 0, 1, true]],
    ],
  };
  const previous = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = previous;
  });
  const id = example().run.runId;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/v1/local-training/" + id + "/replay/0");
    assert.equal(options.credentials, "same-origin");
    return Response.json(record);
  };
  const value = await new CoreApiClient("").trainingReplay(
    id,
    0,
    new AbortController().signal,
  );
  const long = {
    ...record,
    periodTicks: 3010,
    frames: Array(3011).fill(record.frames[0]),
  };
  assert.equal(adaptTrajectory(long, "continuous", true).periodTicks, 3010);
  assert.throws(() => adaptTrajectory(long, "continuous"));
  const half = poseAt(value, 50);
  assert.equal(half.robots[0].x, 0.5);
  assert.ok(Math.abs(half.robots[0].yawRadians - Math.PI) < 1e-6);
  assert.equal(half.robots[0].jobs, 0);
  assert.equal(half.robots[0].held, false);
  assert.equal(half.cargo, undefined);
  const end = poseAt(value, 15000);
  assert.equal(end.tick, 1);
  assert.equal(end.robots[0].x, 1);
  assert.equal(end.robots[0].held, true);
  assert.throws(() =>
    adaptTrajectory({ ...value, frames: value.frames.slice(1) }, "continuous"),
  );
  assert.throws(() =>
    adaptTrajectory({ ...value, cargoFrames: demo.cargoFrames }, "continuous"),
  );
  assert.throws(() =>
    adaptTrajectory(
      { ...demo, transfers: [{ ...demo.transfers[0], slot: 24 }] },
      "preview",
    ),
  );
  assert.throws(() =>
    adaptTrajectory(
      { ...demo, cargoFrames: demo.cargoFrames.slice(1) },
      "preview",
    ),
  );
});
