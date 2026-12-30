import assert from "node:assert/strict";
import test from "node:test";
import {
  PlanCamera,
  recentPath,
  planGestures,
} from "../src/components/training/planCamera.ts";

const view = { cx: 400, cy: 225, width: 56, height: 34, fit: 10 };
const middle = { x: 28, y: 17 };
const near = (p, q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-8);
test("Wheel and pinch keep the map under the pointer, including a moved midpoint", () => {
  const camera = new PlanCamera();
  camera.configure(view);
  const cursor = { x: 300, y: 241 },
    after = { x: 320, y: 263 };
  const point = camera.unproject(cursor);
  camera.gesture(1.8, cursor);
  near(camera.project(point), cursor);
  camera.gesture(1.4, cursor, after);
  near(camera.project(point), after);
  near(camera.unproject(camera.project(middle)), middle);
});
test("Changing HUD geometry preserves manual map centre and relative zoom, with limits and a real reset", () => {
  const camera = new PlanCamera();
  camera.configure(view);
  const cursor = { x: 360, y: 225 };
  camera.gesture(2, cursor);
  const before = camera.unproject({ x: 400, y: 225 });
  camera.configure({ ...view, cx: 200, cy: 250, fit: 6 });
  near(camera.unproject({ x: 200, y: 250 }), before);
  assert.equal(camera.zoom, 2);
  camera.gesture(100);
  assert.equal(camera.zoom, 32);
  camera.gesture(0.0001, cursor, { x: 100000, y: -100000 });
  assert.equal(camera.zoom, 0.5);
  near(camera.unproject({ x: 200, y: 250 }), { x: 0, y: 34 });
  camera.reset();
  camera.configure(view);
  near(camera.project(middle), { x: 400, y: 225 });
  assert.equal(camera.zoom, 1);
});
test("Follow tracks a moving vehicle until a drag and keeps that position after detaching", () => {
  const camera = new PlanCamera();
  camera.configure(view, { x: 4, y: 12 }, 60);
  camera.gesture(1.25);
  camera.configure(view, { x: 6, y: 10 }, 60);
  assert.equal(camera.zoom, 7.5);
  near(camera.project({ x: 6, y: 10 }), { x: 400, y: 225 });
  assert.equal(camera.gesture(1, { x: 400, y: 225 }, { x: 415, y: 255 }), true);
  camera.configure(view);
  near(camera.project({ x: 6, y: 10 }), { x: 415, y: 255 });
});
test("Recorded trails stop at the displayed tick, use at most five seconds and clear on rewind", () => {
  const frames = Array.from({ length: 100 }, (_, i) => [
    [i, 1],
    [i, 2],
  ]);
  const frame = {
    tick: 72.3,
    robots: [
      { x: 72.3, y: 1 },
      { x: 72.3, y: 2 },
    ],
  };
  const points = recentPath(frame, 1, { frames });
  assert.equal(points.length, 52);
  assert.deepEqual(points[0], { x: 22, y: 2 });
  assert.deepEqual(points.at(-1), frame.robots[1]);
  assert.equal(recentPath({ ...frame, tick: 0 }, 0, { frames }).length, 2);
  const motion = {
    frames: [71, 72, 73].map((tick) => ({ tick, robots: frames[tick] })),
  };
  assert.deepEqual(
    recentPath(frame, 0, undefined, motion).map((p) => p.x),
    [71, 72, 72.3],
  );
  assert.deepEqual(recentPath(frame, 0), [frame.robots[0]]);
});
test("Two-finger zoom never selects a robot, and unmount removes all canvas handlers", () => {
  const canvas = new EventTarget();
  canvas.getBoundingClientRect = () => ({ left: 10, top: 15 });
  canvas.setPointerCapture = () => {};
  const camera = new PlanCamera(),
    life = new AbortController(),
    taps = [];
  camera.configure(view);
  planGestures(
    canvas,
    life.signal,
    camera,
    () => {},
    (i, track) => taps.push([i, track]),
    () => 25,
  );
  const fire = (event, id, x) =>
    canvas.dispatchEvent(
      Object.assign(new Event(event), {
        button: 0,
        pointerId: id,
        clientX: x,
        clientY: 240,
      }),
    );
  fire("pointerdown", 1, 350);
  fire("pointerdown", 2, 470);
  fire("pointermove", 2, 590);
  fire("pointerup", 1, 350);
  fire("pointerup", 2, 590);
  assert.equal(camera.zoom, 2);
  assert.deepEqual(taps, []);
  const tap = () => {
    fire("pointerdown", 1, 370);
    fire("pointerup", 1, 370);
  };
  tap();
  tap();
  life.abort();
  tap();
  assert.deepEqual(taps, [
    [25, false],
    [25, true],
  ]);
});
