import assert from "node:assert/strict";
import test from "node:test";
import { allRobotModels } from "../src/domain/robot/types.ts";
import { robotModelLabel } from "../src/components/map/robotSymbols.ts";
import { liveFrame } from "../src/components/map/mapSnapshot.ts";
import { observerStats } from "../src/components/training/observerStats.ts";
import { vehicleHeights } from "../src/components/training/observerProjection.ts";
import { adaptOperationsSnapshot } from "../src/contracts/adapters/snapshotAdapter.ts";
import { CANONICAL_OPERATIONS_SNAPSHOT_FIXTURE } from "../src/contracts/fixtures/canonical.ts";
import { NOMINAL_ROBOT_EVENT_1421 } from "../src/contracts/fixtures/reconciliationFixtures.ts";
import {
  INITIAL_RECONCILIATION_STATE,
  reconciliationReducer as reduce,
} from "../src/state/reconciliation/reducer.ts";

test("a late boot event supplies the model without rolling back a newer pose", () => {
  const initial = reduce(INITIAL_RECONCILIATION_STATE, {
    type: "SNAPSHOT_REPLACED",
    snapshot: adaptOperationsSnapshot(CANONICAL_OPERATIONS_SNAPSHOT_FIXTURE),
  });
  const event = structuredClone(NOMINAL_ROBOT_EVENT_1421);
  event.payload.entityId = "new-robot";
  const live = reduce(initial, {
    type: "TELEMETRY_RECEIVED",
    robotId: "new-robot",
    data: { ...event.payload.data, stateVersion: 55, robotModel: "lift" },
  });
  event.payload.data.robotModel = "G";
  const updated = reduce(live, { type: "STREAM_EVENT_RECEIVED", event });
  const robot = updated.snapshot.robots.find((r) => r.id === "new-robot");
  assert.equal(robot.stateVersion, 55);
  assert.equal(robot.robotModel, "G");
});

test("registered models survive telemetry and reach the live map", () => {
  const source = structuredClone(CANONICAL_OPERATIONS_SNAPSHOT_FIXTURE);
  source.entities.find((e) => e.entityId === "robot-01").data.robotModel =
    "stacker";
  const initial = reduce(INITIAL_RECONCILIATION_STATE, {
    type: "SNAPSHOT_REPLACED",
    snapshot: adaptOperationsSnapshot(source),
  });
  const { snapshot } = reduce(initial, {
    type: "TELEMETRY_BATCH_RECEIVED",
    reports: new Map([
      [
        "robot-01",
        { ...NOMINAL_ROBOT_EVENT_1421.payload.data, stateVersion: 101 },
      ],
    ]),
  });
  assert.equal(snapshot.robots[0].stateVersion, 101);
  assert.equal(snapshot.robots[0].robotModel, "stacker");
  assert.equal(snapshot.robots[1].robotModel, "lift");
  const robots = allRobotModels.map((robotModel, i) => ({
    ...snapshot.robots[0],
    id: String(i),
    robotModel,
  }));
  const frame = liveFrame(snapshot.map, [], robots, [], -1);
  assert.deepEqual(
    observerStats(frame).map((r) => r.robotModel),
    allRobotModels,
  );
  const heights = new Float32Array(robots.length);
  vehicleHeights(frame, heights);
  assert.ok(heights[2] > heights[1] && heights[1] > heights[0]);
  assert.equal(heights[5], heights[1]);
  assert.deepEqual(
    allRobotModels.map((m) => robotModelLabel(m, true)),
    [
      "저상형 AMR",
      "컨베이어 AMR",
      "고층 랙 AMR",
      "팔레트 AMR",
      "이동랙 AMR",
      "분류 AGV",
    ],
  );
});
