import assert from "node:assert/strict";
import test from "node:test";
import { trainingViewport } from "../src/components/training/trainingViewport.ts";

function fixture() {
  const requests = [],
    frames = [],
    events = [];
  const display = (backend) => ({
    backend,
    draw(frame, slot, follow) {
      frames.push([backend, frame.tick, slot, follow]);
    },
  });
  const plan = display("2D");
  const viewport = trainingViewport(
    plan,
    (signal, lost, forceWebGL) => {
      const pending = Promise.withResolvers();
      requests.push({ signal, lost, forceWebGL, ...pending });
      return pending.promise;
    },
    () => events.push("refresh"),
    () => events.push("unavailable"),
  );
  return {
    requests,
    frames,
    events,
    plan,
    display,
    draw: (spatial, tick) => viewport.draw(spatial, { tick }, 28, true, {}),
    close: viewport.release,
  };
}

test("One viewport keeps the plan running while 3D loads and reuses both cameras", async () => {
  const { draw, plan, display, requests, events, frames, close } = fixture();
  assert.equal(draw(false, 360), plan);
  assert.equal(requests.length, 0);
  assert.equal(draw(true, 361), plan);
  assert.equal(draw(true, 362), plan);
  assert.equal(draw(false, 363), plan);
  const scene = display("WebGPU");
  requests[0].resolve(scene);
  await requests[0].promise;
  assert.deepEqual(events, [], "A late result cannot take over the map");
  assert.equal(draw(false, 364), plan);
  assert.equal(draw(true, 365), scene);
  assert.equal(draw(false, 366), plan);
  assert.equal(draw(true, 366), scene);
  assert.equal(requests.length, 1);
  assert.equal(frames.length, 8);
  assert.deepEqual(frames.slice(-2), [
    ["2D", 366, 28, true],
    ["WebGPU", 366, 28, true],
  ]);
  close();
  assert.equal(requests[0].signal.aborted, true);
});

test("Losing a WebGPU device retries WebGL once and ignores stale loss callbacks", async () => {
  const { draw, plan, display, requests, events, close } = fixture();
  draw(true, 1);
  requests[0].resolve(display("WebGPU"));
  await requests[0].promise;
  assert.deepEqual(events, ["refresh"]);
  requests[0].lost();
  requests[0].lost();
  assert.equal(requests[0].signal.aborted, true);
  assert.deepEqual(
    requests.map((r) => r.forceWebGL),
    [false, true],
  );
  assert.equal(draw(true, 2), plan);
  const scene = display("WebGL 2");
  requests[1].resolve(scene);
  await requests[1].promise;
  assert.equal(draw(true, 3), scene);
  requests[1].lost();
  assert.equal(requests.length, 2);
  assert.equal(events.filter((e) => e === "unavailable").length, 1);
  assert.equal(draw(false, 3), plan);
  close();
});

test("A failed 3D frame uses the same tick on the plan and leaves retry available", async () => {
  const { draw, plan, display, requests, events, frames, close } = fixture();
  draw(true, 10);
  requests[0].resolve({
    backend: "WebGL 2",
    draw() {
      throw new Error("Device lost");
    },
  });
  await requests[0].promise;
  assert.equal(draw(true, 11), plan);
  assert.deepEqual(frames.at(-1), ["2D", 11, 28, true]);
  assert.ok(events.includes("unavailable"));
  draw(false, 11);
  draw(true, 11);
  const scene = display("WebGPU");
  requests[1].resolve(scene);
  await requests[1].promise;
  assert.equal(draw(true, 11), scene);
  close();
});

test("An inactive or closed scene cannot replace the current plan or trigger a retry", async () => {
  const { draw, display, requests, events, close } = fixture();
  draw(true, 100);
  draw(false, 101);
  requests[0].reject(new Error("Unsupported GPU"));
  await requests[0].promise.catch(() => {});
  assert.deepEqual(events, []);
  draw(true, 102);
  close();
  assert.equal(requests[1].signal.aborted, true);
  requests[1].resolve(display("WebGPU"));
  await requests[1].promise;
  requests[1].lost();
  assert.deepEqual(events, []);
  assert.equal(requests.length, 2);
});
