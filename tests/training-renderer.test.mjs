import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three/webgpu";
import {
  adaptiveQuality,
  pixelBudget,
  profiles,
} from "../src/components/training/quality.ts";
import { hiddenBody } from "../src/components/training/silhouette.ts";
import { overviewCache } from "../src/components/training/overviewCache.ts";
import {
  trainingBounds,
  planPoint,
} from "../src/components/training/geometry.ts";
import { scenePosition } from "../src/components/map/three/coordinates.ts";

test("The plan and north-up minimap preserve centred scene coordinates on offset maps", () => {
  const cells = [
    [-19, -3],
    [41, 7],
    [28, -2],
  ];
  const map = trainingBounds(cells);
  for (const [x, y] of [...cells, [-3.25, 0.375]]) {
    const point = planPoint(map, x, y),
      scene = scenePosition(map, { x, y });
    assert.ok(Math.abs(point.x - map.widthCells / 2 - scene.x) < 1e-10);
    assert.ok(Math.abs(point.y - map.heightCells / 2 - scene.z) < 1e-10);
  }
  assert.ok(planPoint(map, 0, 0).y > planPoint(map, 0, 1).y);
});

test("Occluded samples share body geometry, respect visible fragments and blend only once", () => {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial(),
    100,
  );
  const overlay = hiddenBody(mesh);
  assert.equal(overlay.instanceMatrix, mesh.instanceMatrix);
  assert.equal(overlay.geometry, mesh.geometry);
  assert.ok(mesh.material.stencilWrite && overlay.material.stencilWrite);
  assert.equal(mesh.material.stencilZPass, THREE.ReplaceStencilOp);
  assert.equal(mesh.material.stencilZFail, THREE.KeepStencilOp);
  assert.ok(overlay.renderOrder > mesh.renderOrder);
  assert.equal(overlay.material.depthFunc, THREE.GreaterDepth);
  assert.equal(overlay.material.depthWrite, false);
  assert.equal(overlay.material.stencilFunc, THREE.EqualStencilFunc);
  assert.equal(overlay.material.stencilRef, 0);
  assert.equal(overlay.material.stencilZPass, THREE.InvertStencilOp);
  const { stencilWriteMask, stencilRef } = mesh.material;
  const mask = overlay.material.stencilFuncMask;
  assert.equal(overlay.material.stencilWriteMask, mask);
  for (const clear of [0, 1]) {
    assert.equal(clear & mask, 0, "A clear pixel accepts an occluded fragment");
    const visible =
      (clear & ~stencilWriteMask) | (stencilRef & stencilWriteMask);
    assert.notEqual(visible & mask, 0, "A visible chassis rejects the overlay");
    assert.notEqual(
      (clear ^ mask) & mask,
      0,
      "An already tinted sample rejects a second pass",
    );
  }
});

test("The overview reuses only a settled camera and restores the main pass on changes", () => {
  const scene = new THREE.Scene(),
    fixed = new THREE.Group(),
    mobile = new THREE.Group();
  scene.add(fixed, mobile);
  const camera = new THREE.PerspectiveCamera();
  const owner = new AbortController();
  let target = null,
    passes = 0,
    disposed = 0;
  const renderer = {
    domElement: { width: 960, height: 540 },
    samples: 4,
    setRenderTarget(next) {
      target = next;
    },
    render() {
      assert.ok(target.depthTexture);
      assert.equal(target.samples, 4);
      assert.equal(target.width, this.domElement.width);
      assert.ok(fixed.visible && !mobile.visible);
      if (!passes) target.addEventListener("dispose", () => disposed++);
      passes++;
    },
  };
  const prepare = overviewCache(
    scene,
    camera,
    renderer,
    fixed,
    mobile,
    owner.signal,
  );
  const plane = scene.children.at(-1);
  for (const change of [
    () => {},
    () => camera.matrixWorld.makeTranslation(3, 1, 0),
    () => {
      camera.fov = 58;
      camera.updateProjectionMatrix();
    },
    () => {
      renderer.domElement.width = 840;
    },
  ]) {
    const before = passes;
    change();
    prepare(true);
    assert.equal(passes, before);
    assert.ok(fixed.visible && !plane.visible);
    prepare(true);
    prepare(true);
    assert.equal(passes, before + 1);
    assert.ok(plane.visible && !fixed.visible && mobile.visible);
    assert.equal(target, null);
  }
  prepare(false);
  assert.ok(!plane.visible && fixed.visible);
  const atRelease = disposed;
  owner.abort();
  assert.equal(disposed, atRelease + 1);
});

test("Automatic quality reacts to sustained missed deadlines and ignores prolonged idle periods", () => {
  const adapt = adaptiveQuality();
  assert.equal(adapt("auto", 0, 60, false), "balanced");
  assert.equal(adapt("auto", 10000, 60), "balanced");
  let profile;
  for (let t = 10050; t <= 11600; t += 50) profile = adapt("auto", t, 60);
  assert.equal(profile, "performance");
  for (let t = 11616; t < 18000; t += 16) profile = adapt("auto", t, 60);
  assert.equal(profile, "balanced");
  assert.equal(adapt("high", 18500, 30), "high");
  assert.deepEqual(
    Object.values(profiles).map((p) => p.shadow),
    [1024, 2048, 4096],
  );
});

test("Performance tracking saves pixels without sacrificing paused or higher quality views", () => {
  assert.ok(
    pixelBudget("performance", true) < pixelBudget("performance", false),
  );
  for (const [profile, { pixels }] of Object.entries(profiles)) {
    assert.equal(pixelBudget(profile, false), pixels);
    if (profile !== "performance")
      assert.equal(pixelBudget(profile, true), pixels);
  }
});
