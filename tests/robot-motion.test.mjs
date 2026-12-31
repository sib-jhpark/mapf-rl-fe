import test from "node:test";
import assert from "node:assert/strict";
import {
  fleetSamples,
  experimentSamples,
  replayReading,
  speedLabel,
  accelerationLabel,
} from "../src/components/map/robotMotion.ts";

function robot(simulationTimeMs, xMeters, id = "a") {
  return {
    id,
    simulationTimeMs,
    pose: { xMeters, yMeters: 0 },
    connectivity: "CONNECTED",
    freshness: "CURRENT",
    sessionEpoch: 1,
    simulatorBootId: "boot",
  };
}

test("fleet readings track IDs and use simulation time across unequal intervals", () => {
  const first = fleetSamples([robot(0, 0), robot(0, 4, "b")]);
  const second = fleetSamples([robot(500, 4, "b"), robot(500, 1)], first);
  assert.equal(second.get("a").speed, 2);
  assert.equal(second.get("b").speed, 0);
  const repeated = fleetSamples([robot(500, 1)], second);
  assert.equal(repeated.get("a").speed, 2);
  const third = fleetSamples([robot(2000, 1)], repeated);
  assert.equal(third.get("a").acceleration, -2);
});

test("stale samples, reconnects, restarts and time resets break the series", () => {
  const first = fleetSamples([robot(100, 0)]);
  for (const change of [
    { freshness: "STALE" },
    { connectivity: "DISCONNECTED" },
    { sessionEpoch: 2 },
    { simulatorBootId: "new" },
    { simulationTimeMs: 0 },
  ]) {
    const next = fleetSamples([{ ...robot(200, 1), ...change }], first);
    assert.equal(next.get("a")?.speed, undefined);
  }
});

test("experiment samples tolerate skipped ticks and reset between runs", () => {
  const packet = { key: "one", frame: { tick: 10, robots: [{ x: 1, y: 0 }] } };
  const first = experimentSamples(packet, 10);
  const next = { key: "one", frame: { tick: 30, robots: [{ x: 1, y: 2 }] } };
  assert.equal(experimentSamples(next, 30, first).points[0].speed, 1);
  assert.equal(
    experimentSamples({ ...next, key: "two" }, 30, first).points[0].speed,
    undefined,
  );
});

test("motion windows and replay use adjacent recorded samples", () => {
  const frames = [[[0, 0]], [[0.1, 0]], [[0.1, 0]]];
  const packet = {
    key: "one",
    frame: { tick: 2, robots: [{ x: 0.1, y: 0 }] },
    motion: {
      tickMs: 100,
      frames: frames.slice(0, 2).map((robots) => ({ robots })),
    },
  };
  const last = experimentSamples(packet, 2).points[0];
  assert.equal(last.speed, 0);
  assert.equal(last.acceleration, -10);
  const clip = { tickMs: 100, periodTicks: 2, frames };
  assert.deepEqual(replayReading(clip, 0, 0), {
    speed: 1,
    acceleration: undefined,
  });
  assert.deepEqual(replayReading(clip, 1, 0), { speed: 0, acceleration: -10 });
  assert.equal(speedLabel({ speed: 0, maximum: 1.5 }, true), "0.00 / 1.50 m/s");
  assert.equal(speedLabel(), "— m/s");
  assert.equal(accelerationLabel({ acceleration: -1e-8 }), "0.00 m/s²");
});
