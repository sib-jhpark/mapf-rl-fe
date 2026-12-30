import assert from "node:assert/strict";
import test from "node:test";
import { adaptOperationsSnapshot } from "../src/contracts/adapters/snapshotAdapter.ts";
import { CANONICAL_OPERATIONS_SNAPSHOT_FIXTURE } from "../src/contracts/fixtures/canonical.ts";
import {
  GAP_STREAM_EVENT_1425,
  NOMINAL_ROBOT_EVENT_1421,
} from "../src/contracts/fixtures/reconciliationFixtures.ts";
import {
  INITIAL_RECONCILIATION_STATE,
  reconciliationReducer as reduce,
  selectReconciliationView as view,
} from "../src/state/reconciliation/reducer.ts";

const boot = "123e4567-e89b-42d3-a456-426614174000";
const otherBoot = "123e4567-e89b-42d3-a456-426614174001";
const report = (fields = {}) => ({
  ...NOMINAL_ROBOT_EVENT_1421.payload.data,
  stateVersion: 100,
  simulatorBootId: boot,
  ...fields,
});
const flush = (state, entries) =>
  reduce(state, {
    type: "TELEMETRY_BATCH_RECEIVED",
    reports: new Map(entries),
  });
const loaded = () =>
  reduce(INITIAL_RECONCILIATION_STATE, {
    type: "SNAPSHOT_REPLACED",
    snapshot: adaptOperationsSnapshot(CANONICAL_OPERATIONS_SNAPSHOT_FIXTURE),
  });

test("a mixed flush preserves fleet order, stop indications and durable state", () => {
  const state = loaded();
  const snapshot = state.snapshot;
  const original = Object.freeze(snapshot.robots);
  const entries = [
    ["new-B", report({ safety: "FAULT" })],
    ["robot-03", report({ safety: "CONTROLLED_STOP" })],
    ["robot-02", report({ stateVersion: 39 })],
    ["new-A", report()],
    ["robot-01", report({ safety: "EMERGENCY_STOP" })],
  ];
  const updated = flush(state, entries);
  const { robots } = updated.snapshot;
  assert.deepEqual(robots.map((r) => r.id), [
    ...original.map((r) => r.id),
    "new-B",
    "new-A",
  ]);
  assert.equal(robots[0].safety, "EMERGENCY_STOP");
  assert.equal(robots[2].safety, "CONTROLLED_STOP");
  assert.equal(robots.at(-2).safety, "FAULT");
  assert.equal(original[0].safety, "NORMAL");
  assert.equal(robots[1], original[1]);
  assert.equal(robots[3], original[3]);
  assert.equal(updated.cursor, state.cursor);
  assert.equal(updated.snapshot.entityVersions, snapshot.entityVersions);
  assert.equal(updated.snapshot.incidents, snapshot.incidents);
  assert.equal(updated.snapshot.orders, snapshot.orders);
  assert.equal(flush(updated, entries), updated);
});

test("only valid telemetry can clear an outage and it cannot clear a durable gap", () => {
  const current = flush(loaded(), [
    ["robot-01", report()],
    ["robot-02", report()],
  ]);
  const stale = reduce(current, { type: "TELEMETRY_STALE" });
  const rejected = [
    ["robot-01", report({ stateVersion: 101, simulatorBootId: otherBoot })],
    ["robot-02", report({ stateVersion: 105, sessionEpoch: 3 })],
    ["robot-03", report({ stateVersion: 12 })],
    ["robot-04", report({ stateVersion: 1.5 })],
  ];
  assert.equal(flush(stale, []), stale);
  assert.equal(flush(stale, rejected), stale);
  assert.equal(view(stale).connectionState, "Stale");
  const gap = reduce(stale, {
    type: "STREAM_EVENT_RECEIVED",
    event: GAP_STREAM_EVENT_1425,
  });
  const next = flush(gap, [
    rejected[0],
    [
      "robot-02",
      report({ stateVersion: 1, sessionEpoch: 5, simulatorBootId: otherBoot }),
    ],
  ]);
  assert.equal(next.snapshot.robots[0], current.snapshot.robots[0]);
  assert.equal(next.snapshot.robots[1].simulatorBootId, otherBoot);
  assert.equal(next.snapshot.robots[1].stateVersion, 1);
  assert.equal(next.telemetryStale, false);
  assert.equal(view(next).connectionState, "Reconciling");
  assert.equal(next.cursor, gap.cursor);
  assert.equal(next.diagnostics, gap.diagnostics);
});

test("a full 1,000-robot flush visits the fleet a linear number of times", () => {
  const state = loaded();
  const base = state.snapshot.robots[0];
  const count = 1000;
  let reads = 0;
  const robots = Array.from({ length: count }, (_, i) => ({
    ...base,
    get id() {
      reads++;
      return `robot-${i}`;
    },
  }));
  const entries = Array.from({ length: count }, (_, i) => [
    `robot-${count - 1 - i}`,
    report({ simulationTimeMs: i }),
  ]);
  const next = flush(
    { ...state, snapshot: { ...state.snapshot, robots } },
    entries,
  );
  assert.ok(reads <= 3 * count, "per-report fleet scan detected");
  assert.equal(next.snapshot.robots.length, count);
  next.snapshot.robots.forEach((robot, i) => {
    assert.equal(robot.id, `robot-${i}`);
    assert.equal(robot.simulationTimeMs, count - 1 - i);
  });
});
