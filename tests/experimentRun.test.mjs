import test from "node:test";
import assert from "node:assert/strict";
import {
  baselineIds,
  defaultSettings,
  inRange,
  limits,
  reconcileActive,
  runConfig,
  settingsFrom,
  workloadFrom,
} from "../src/components/training/experimentRun.ts";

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
