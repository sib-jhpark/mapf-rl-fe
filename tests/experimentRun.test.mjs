import test from "node:test";
import assert from "node:assert/strict";
import {
  baselineIds,
  defaultSettings,
  experimentSpeedLimit,
  episodeRange,
  trainingSummary,
  finalPolicy,
  fleetDefaults,
  fleetKey,
  fleetSlots,
  fleetTotal,
  inRange,
  limits,
  liveCapa,
  reconcileActive,
  runConfig,
  settingsFrom,
  workloadFrom,
} from "../src/components/training/experimentRun.ts";

import {
  automaticProfile,
  motionKey,
  validMotion,
} from "../src/components/training/experimentMotion.ts";

const map = { mapId: "FC-100", revision: 2, rows: ["...."] };
test("map training round-trips its settings without leaking comparison selections", () => {
  const values = {
    ...defaultSettings,
    robots: 24,
    seconds: 240,
    seed: 17,
    fast: true,
    auto: true,
  };
  const cfg = runConfig(map, values, "train", ["yield"], "old/5");
  assert.deepEqual(cfg.methods, [
    "astar",
    "yield",
    "yield-north",
    "yield-east",
    "yield-south",
    "yield-west",
    "core",
    "space_time_astar",
    "sipp",
    "lacam",
    "rolling_sipp",
  ]);
  assert.deepEqual(cfg, {
    mapId: "FC-100",
    revision: 2,
    mode: "train",
    robots: 24,
    seed: 17,
    ticks: 2400,
    maxGenerations: 6,
    fast: true,
    methods: baselineIds,
  });
  assert.deepEqual(settingsFrom(cfg), values);
  assert.deepEqual(
    runConfig(map, defaultSettings, "train", baselineIds, "").methods,
    [],
  );
});
test("comparison restores just the workload when viewing results and ignores hidden attempts", () => {
  const cfg = runConfig(
    map,
    { ...defaultSettings, maxGenerations: NaN, auto: true },
    "compare",
    ["yield"],
    "previous/4",
  );
  assert.equal(cfg.policyRun, "previous");
  assert.equal(cfg.generation, 4);
  assert.equal(cfg.maxGenerations, 1);
  assert.deepEqual(cfg.methods, ["yield"]);
  assert.equal(settingsFrom(cfg).auto, false);
  assert.deepEqual(workloadFrom(cfg), { robots: 20, seconds: 300, seed: 6601 });
});
test("shared training field limits reject empty, fractional and out of range inputs", () => {
  for (const range of Object.values(limits)) {
    assert(inRange(range.min, range));
    assert(inRange(range.max, range));
    for (const n of [NaN, range.min - 1, range.max + 1, range.min + 0.5])
      assert(!inRange(n, range));
  }
});

test("unchanged polls retain the sample, while run, status and frame changes propagate", () => {
  const idle = { available: true, busy: false, run: null };
  assert.equal(reconcileActive(undefined, idle), idle);
  assert.equal(reconcileActive(idle, { ...idle }), idle);
  const run = { runId: "a", status: "RUNNING", progress: { seq: 12 } };
  const active = { ...idle, busy: true, run };
  assert.equal(reconcileActive(active, structuredClone(active)), active);
  for (const next of [
    idle,
    { ...active, available: false },
    { ...active, busy: false },
    ...[
      { runId: "b" },
      { status: "STOPPING" },
      { error: "failed" },
      { progress: { seq: 13 } },
      { progress: null },
    ].map((change) => ({ ...active, run: { ...run, ...change } })),
  ])
    assert.equal(reconcileActive(active, next), next);
});

test("live CAPA uses only the displayed sample's simulated time and robot counters", () => {
  const robots = [
    { jobs: 20, held: false },
    { jobs: 30, held: true },
  ];
  assert.deepEqual(liveCapa({ tick: 1200, robots }), {
    completed: 50,
    held: 1,
    hourly: 1500,
  });
  const reset = [{ jobs: 0, held: false }];
  assert.deepEqual(liveCapa({ tick: 0, robots: reset }), {
    completed: 0,
    held: 0,
    hourly: undefined,
  });
  assert.equal(liveCapa({ tick: 20, robots: reset }).hourly, 0);
  assert.equal(
    liveCapa({ tick: 3000, robots: [{ jobs: 107, held: false }] }).hourly,
    1284,
  );
});

test("CAPA separates model counts independently of key order and preserves slot order", () => {
  const mixed = {
    ...map,
    fleetOptions: [
      { model: "lift", count: 2, speed: 1 },
      { model: "roller", count: 1, speed: 0.8 },
      { model: "stacker", count: 0, speed: 0.6 },
    ],
  };
  const fleet = fleetDefaults(mixed);
  assert.deepEqual(fleet, { lift: 2, roller: 1 });
  assert.equal(fleetTotal(fleet), 3);
  assert.equal(fleetKey(fleet), fleetKey({ roller: 1, lift: 2 }));
  assert.notEqual(fleetKey(fleet), fleetKey({ roller: 2, lift: 1 }));
  assert.deepEqual(fleetSlots(mixed, fleet), ["lift", "lift", "roller"]);
  assert.equal(fleetSlots(mixed, undefined), undefined);
  for (const n of [-1, NaN, 1.5, 101]) {
    assert(Number.isNaN(fleetTotal({ lift: 10, roller: n })));
  }
});

test("map training and comparison send the same mixed fleet", () => {
  const fleet = { P: 21, M: 40, G: 39 };
  const settings = { ...defaultSettings, fleet, robots: fleetTotal(fleet) };
  for (const mode of ["train", "compare"]) {
    const config = runConfig(map, settings, mode, ["yield"], "");
    assert.deepEqual(config.fleet, fleet);
    assert.equal(config.robots, 100);
  }
});

test("motion limits scale from the model reference, round once and respect caps", () => {
  const half = automaticProfile(0.6, 0.3);
  assert.deepEqual(half, {
    speed: 0.3,
    acceleration: 1,
    deceleration: 1.5,
    jerk: 15,
  });
  assert.deepEqual(automaticProfile(0.8, 1.6), {
    speed: 1.6,
    acceleration: 3,
    deceleration: 3,
    jerk: 30,
  });
  assert(validMotion({ P: half }));
  for (const speed of [0, NaN, 0.25, 3.1])
    assert(!validMotion({ P: { ...half, speed } }));
  assert(!validMotion({ G: { ...half, jerk: 31 } }));
});

test("custom motion survives a run and distinguishes cache entries independently of JSON key order", () => {
  const fleet = { P: 1, M: 1 };
  const P = { speed: 0.5, acceleration: 1, deceleration: 1.5, jerk: 12 };
  const M = automaticProfile(0.8, 1.2);
  const motion = { P, M };
  assert.equal(
    motionKey(motion),
    motionKey({
      M,
      P: { jerk: 12, deceleration: 1.5, acceleration: 1, speed: 0.5 },
    }),
  );
  assert.notEqual(motionKey(motion), motionKey({ P: { ...P, jerk: 11 }, M }));
  for (const mode of ["train", "compare"]) {
    const c = runConfig(
      map,
      { ...defaultSettings, robots: 2, fleet, motion },
      mode,
      ["yield"],
      "",
    );
    assert.deepEqual(c.motion, motion);
    assert.deepEqual(settingsFrom(c).motion, motion);
    assert.deepEqual(
      experimentSpeedLimit(
        {
          ...c,
          physicsEngine: "warehouse-v1",
          motionProfile: "warehouse-default-v1",
        },
        {
          ...map,
          fleetOptions: [
            { model: "P", speed: 0.6 },
            { model: "M", speed: 0.8 },
          ],
        },
      ),
      { P: 0.5, M: 1.2 },
    );
  }
});

test("latest accepted policy wins over newer unaccepted attempts and incomplete runs", () => {
  const config = {
    mode: "train",
    physicsEngine: "warehouse-v1",
    motionProfile: "warehouse-default-v1",
  };
  const older = {
    runId: "older",
    createdAt: "2026-01-01",
    status: "COMPLETED",
    config,
    policies: [
      { generation: 4, accepted: true },
      { generation: 1, accepted: true },
      { generation: 5, accepted: false },
    ],
  };
  const recent = {
    ...older,
    runId: "newer",
    createdAt: "2026-01-02",
    policies: [
      { generation: 3, accepted: false },
      { generation: 2, accepted: false },
    ],
  };
  assert.equal(finalPolicy([older, recent]).id, "older/4");
  assert.equal(finalPolicy([recent]).id, "newer/3");
  assert.equal(finalPolicy([recent]).accepted, false);
  assert.equal(
    finalPolicy([
      { ...older, status: "FAILED" },
      { ...older, config: { ...config, mode: "compare" } },
      { ...older, config: { ...config, physicsEngine: "legacy" } },
    ]),
    undefined,
  );
  const policy = finalPolicy([recent]).id;
  for (const methods of [[], ["astar"]]) {
    const c = runConfig(map, defaultSettings, "compare", methods, policy);
    assert.deepEqual(c.methods, methods);
    assert.equal(c.policyRun, "newer");
    assert.equal(c.generation, 3);
  }
});

test("episode estimates exclude G0 and use the advertised map training budget", () => {
  const budget = { first: 45, subsequent: 90, extraPerIteration: 18 };
  assert.deepEqual(episodeRange(1, budget), { minimum: 45, maximum: 63 });
  assert.deepEqual(episodeRange(6, budget), { minimum: 495, maximum: 603 });
  assert.deepEqual(episodeRange(100, budget), {
    minimum: 8955,
    maximum: 10755,
  });
  assert.deepEqual(
    episodeRange(3, { first: 1, subsequent: 2, extraPerIteration: 4 }),
    { minimum: 5, maximum: 17 },
  );
  for (const n of [0, NaN, 1.5, 101])
    assert.equal(episodeRange(n, budget), undefined);
  assert.equal(episodeRange(6), undefined);
  const cfg = runConfig(map, defaultSettings, "train", [], "");
  assert.equal(
    trainingSummary(cfg, true),
    "최대 학습 반복 6회 · 에피소드당 최대 300초 · 난수 시드 6601",
  );
});

test("long scenes retain their duration for both training and CAPA", () => {
  for (const seconds of [301, 3600, 86400]) {
    assert(inRange(seconds, limits.seconds));
    for (const mode of ["train", "compare"]) {
      const config = runConfig(
        map,
        { ...defaultSettings, seconds },
        mode,
        ["astar"],
        "",
      );
      assert.equal(config.ticks, seconds * 10);
      assert.equal(settingsFrom(config).seconds, seconds);
    }
  }
});
