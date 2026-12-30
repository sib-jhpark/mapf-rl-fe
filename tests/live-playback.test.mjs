import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  adaptTraining,
  reconcileTraining,
} from "../src/contracts/adapters/localTraining.ts";
import {
  LivePlayback,
  livePacket,
  livePoseAt,
  needsLiveDraw,
  sameScene,
} from "../src/components/training/livePlayback.ts";
import {
  advanceReplay,
  lastSeekTick,
  nextFrameTime,
} from "../src/components/training/playback.ts";
import { CoreApiClient } from "../src/services/api/client.ts";

const example = JSON.parse(
  readFileSync(
    new URL(
      "../src/contracts/fixtures/live-training.example.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

test("Visible dropped frames retain replay speed, loop the demo and stop DEV at its terminal sample", () => {
  const demo = { kind: "preview", periodTicks: 914, tickMs: 100 };
  const dev = { ...demo, kind: "continuous" };
  assert.equal(lastSeekTick(demo), 913.9);
  assert.equal(lastSeekTick(dev), 914);
  assert.equal(advanceReplay(demo, 0, 625, 2), 1250);
  assert.equal(advanceReplay(demo, 410, 1800, 0.5), 1310);
  assert.equal(advanceReplay(demo, 91400 - 20, 100, 1.5), 130);
  assert.equal(advanceReplay(dev, 91400 - 20, 100, 1.5), 91400);
  assert.equal(advanceReplay(dev, 1850, -40, 1), 1850);
});

function sample(tick = 12, count = 20) {
  const data = structuredClone(example);
  data.contractVersion = "1.1.0";
  data.run.robots = count;
  const p = data.run.progress;
  p.seq = 1000 + tick;
  const frame = p.frame;
  frame.tick = tick;
  frame.robots = Array.from({ length: count }, (_, i) => ({
    ...frame.robots[0],
    x: tick / 10,
    y: i,
    jobs: tick,
    held: false,
  }));
  const length = Math.min(12, tick);
  p.motion = !length
    ? null
    : {
        tickMs: 100,
        frames: Array.from({ length }, (_, i) => {
          const at = tick - length + i;
          return {
            tick: at,
            robots: frame.robots.map((r) => [
              at / 10,
              r.y,
              0,
              1,
              3,
              1,
              at,
              false,
            ]),
          };
        }),
      };
  return data;
}

function packet(data, live = true) {
  const { runId, progress } = adaptTraining(data).run;
  return livePacket(runId, progress, "G1", live);
}

test("motion is opt-in and the original snapshot still displays without animation", async (t) => {
  const previous = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = previous;
  });
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    return Response.json(url.endsWith("?motion=1") ? sample() : example);
  };
  const client = new CoreApiClient();
  const initial = packet(await client.fetchTraining());
  assert.equal(initial.motion, undefined);
  assert.equal(new LivePlayback().draw(initial, 0).frame, initial.frame);
  assert.equal(
    packet(await client.fetchTraining({ motion: true })).motion.frames.length,
    12,
  );
  assert.deepEqual(urls, [
    "/api/v1/local-training",
    "/api/v1/local-training?motion=1",
  ]);
  assert.equal(packet(sample(0)).motion, null);
});

test("only contiguous ticks immediately before this fleet frame are accepted", () => {
  for (const mutate of [
    (p) => {
      p.motion.tickMs = 50;
    },
    (p) => {
      p.motion.frames[3].tick++;
    },
    (p) => {
      p.motion.frames[0].robots.pop();
    },
    (p) => {
      p.motion.frames[0].robots[0][0] = NaN;
    },
    (p) => {
      p.motion.frames[0].robots[0][3] = 4;
    },
    (p) => {
      p.motion.frames[0].robots[0][7] = 0;
    },
    (p) => {
      p.motion.frames = [];
    },
    (p) => {
      p.motion.frames.unshift({ ...p.motion.frames[0], tick: 0 });
    },
    (p) => {
      p.frame = null;
    },
    (p) => {
      p.stage = "FIT";
    },
  ]) {
    const data = sample(13);
    mutate(data.run.progress);
    assert.throws(() => adaptTraining(data));
  }
  assert.throws(() => adaptTraining({ ...sample(), contractVersion: "1.0.0" }));
});

test("use the short arc across +/- pi and change discrete fields only at the boundary", () => {
  const data = sample();
  const p = data.run.progress;
  p.motion.frames.at(-1).robots[0][2] = Math.PI - 0.1;
  Object.assign(p.frame.robots[0], { yawRadians: -Math.PI + 0.1, held: true });
  const current = packet(data);
  const before = livePoseAt(current, 11.5).robots[0];
  assert.ok(Math.abs(before.x - 1.15) < 1e-10);
  assert.ok(Math.abs(before.yawRadians - Math.PI) < 1e-10);
  assert.equal(before.jobs, 11);
  assert.equal(before.held, false);
  assert.deepEqual(before.goal, [3, 1]);
  assert.equal(livePoseAt(current, -10).tick, 0);
  assert.equal(livePoseAt(current, 12), p.frame);
  assert.equal(livePoseAt(current, 99), p.frame);
  assert.equal(new LivePlayback().draw(current, 0).frame, p.frame);
});

test("overlapping position packets advance at both display caps without extrapolating", () => {
  // Synthetic rAF timestamps exercise the clock, not device performance.
  for (const n of [20, 24, 30, 100]) {
    for (const cap of [30, 60]) {
      const clock = new LivePlayback();
      let state = sample(12, n);
      let current = packet(state);
      let due = 0,
        last = 0,
        draws = 0,
        tick = -1;
      for (let i = 0; i < 180; i++) {
        if (i && i % 15 === 0) {
          state = reconcileTraining(state, sample(12 + Math.floor(i / 6), n));
          const next = packet(state);
          assert.ok(sameScene(current, next));
          current = next;
        }
        const time = (i * 1000) / 60;
        const deadline = nextFrameTime(time, due, cap, false);
        if (deadline === undefined) continue;
        due = deadline;
        const view = clock.draw(current, time - last);
        last = time;
        assert.ok(
          view.frame.tick > tick && view.frame.tick <= current.frame.tick,
        );
        assert.equal(view.frame.robots.length, n);
        assert.equal(view.skipped, 0);
        tick = view.frame.tick;
        draws++;
      }
      assert.equal(draws, 3 * cap);
      let view;
      for (let i = 0; i < 20; i++) view = clock.draw(current, 100);
      assert.equal(view.frame, current.frame);
      assert.equal(needsLiveDraw(view, current), false);
    }
  }
});

test("a quick resume stays at the head even before another position packet arrives", () => {
  const clock = new LivePlayback();
  const current = packet(sample());
  const initial = clock.draw(current, 0);
  assert.equal(initial.frame.tick, 8);
  assert.equal(clock.draw(current, 100).frame.tick, 9);
  assert.equal(clock.draw(current, Infinity).frame, current.frame);
  assert.equal(needsLiveDraw(clock.draw(current, 16), current), false);
  clock.reset();
  assert.equal(clock.draw(current, Infinity).frame, current.frame);
});

test("an accelerated trainer drops intermediate windows, never draws across a gap", () => {
  const clock = new LivePlayback();
  const start = sample();
  const frozen = clock.draw(packet(start), 0);
  assert.equal(frozen.frame.tick, 8);
  for (let i = 1; i <= 4; i++) {
    const next = packet(reconcileTraining(start, sample(12 + i * 20)));
    const view = clock.draw(next, 100);
    assert.equal(view.packet, frozen.packet);
    assert.equal(view.frame.tick, 8 + i);
    assert.equal(needsLiveDraw(view, next), true);
  }
  const latest = packet(reconcileTraining(start, sample(100)));
  const cut = clock.draw(latest, 16);
  assert.equal(cut.frame.tick, 88);
  assert.equal(cut.skipped, 75);
  assert.equal(frozen.frame.tick, 8);
  assert.equal(clock.draw(latest, Infinity).frame, latest.frame);
  assert.equal(clock.draw(latest, 400).frame, latest.frame);
});

test("stop coasting on hold, an unavailable worker, a new case, or a map change", () => {
  const start = sample();
  const clock = new LivePlayback();
  const first = packet(start);
  clock.draw(first, 0);
  const hold = sample(15);
  hold.run.progress.frame.robots[3].held = true;
  const held = packet(reconcileTraining(start, hold));
  assert.equal(clock.draw(held, 17).frame, held.frame);
  const stale = packet(reconcileTraining(start, sample(19)), false);
  assert.equal(clock.draw(stale, 17).frame, stale.frame);
  assert.equal(needsLiveDraw(clock.draw(stale, 17), stale), false);

  const late = sample(3);
  late.run.progress.seq = 9999;
  assert.equal(reconcileTraining(start, late), start);
  late.run.status = "STOPPED";
  const stopped = reconcileTraining(start, late);
  assert.equal(stopped.run.status, "STOPPED");
  assert.equal(stopped.run.progress, start.run.progress);
  late.run.status = "RUNNING";
  late.run.progress.caseIndex++;
  const next = packet(reconcileTraining(start, late));
  assert.equal(sameScene(first, next), false);
  assert.equal(clock.draw(next, 17).frame.tick, 0);
  const changed = sample(15);
  changed.run.progress.frame.free[0][0] = -1;
  assert.equal(
    sameScene(first, packet(reconcileTraining(start, changed))),
    false,
  );
  assert.equal(livePacket(start.run.runId, null, "", true), null);
});
