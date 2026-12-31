import * as THREE from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hiddenBody } from "../training/silhouette.ts";
import { chassisPlates } from "../training/chassisPlates.ts";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  maxTrainingRobots,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "./three/coordinates.ts";
import { release } from "./three/release.ts";
import { labYaw, type trainingBounds } from "./geometry.ts";
import { isCenterFrame } from "../training/centerDemo.ts";

// The small on-screen silhouette retains the GLB footprint, two-tone shell,
// scanner belt and deck. One vertex-coloured draw serves every distant AMR.
function compactChassis() {
  const parts: THREE.BufferGeometry[] = [];
  function layer(
    color: number,
    width: number,
    base: number,
    height: number,
    depth: number,
    radius: number,
  ) {
    const shape = new RoundedBoxGeometry(width, height, depth, 1, radius);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(shape.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(shape.translate(0, base + height * 0.5, 0));
  }
  layer(0x182432, 0.777, 0.018, 0.179, 0.557, 0.063);
  layer(0x39845b, 0.789, 0.197, 0.023, 0.569, 0.011);
  layer(0xf3f6f8, 0.8, 0.22, 0.073, 0.58, 0.036);
  layer(0x293540, 0.7, 0.293, 0.007, 0.475, 0.003);
  const body = mergeGeometries(parts);
  for (const shape of parts) shape.dispose();
  return body;
}

// Soft wheel contact on a shared quad.
function footprint() {
  const size = 96;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs(((i % size) + 0.5) / size - 0.5) * 1.24;
    const z = Math.abs((Math.floor(i / size) + 0.5) / size - 0.5) * 1.03;
    const d = Math.hypot(Math.max(0, x - 0.293), Math.max(0, z - 0.19));
    const shadow = 1 - THREE.MathUtils.smoothstep(d, 0.012, 0.188);
    pixels.set([16, 14, 10, Math.round(232 * shadow)], i * 4);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// One instance buffer per model primitive shared by every AMR. The mesh is
// visual only; kinematics, permissions and dimensions used by the lab are unchanged.
let modelBytes: Promise<ArrayBuffer> | undefined;
async function readModel() {
  const response = await fetch("/models/training-amr.glb");
  if (!response.ok) throw new Error("Missing MiR250 geometry");
  return response.arrayBuffer();
}
export async function loadFleet(signal: AbortSignal) {
  const bytes = await (modelBytes ??= readModel().catch((error) => {
    modelBytes = undefined;
    throw error;
  }));
  if (signal.aborted) return;
  const { scene } = await new GLTFLoader().parseAsync(bytes.slice(0), "");
  if (signal.aborted) {
    release(scene);
    return;
  }
  const group = new THREE.Group();
  const batches: THREE.InstancedMesh[] = [];
  const model: { mesh: THREE.InstancedMesh; local: THREE.Matrix4 }[] = [];
  function instances(
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
  ) {
    const mesh = new THREE.InstancedMesh(geometry, material, maxTrainingRobots);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    batches.push(mesh);
    return mesh;
  }
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const finish = node.material;
    if (finish instanceof THREE.MeshStandardMaterial) {
      if (finish.name === "Powdercoat") {
        finish.roughness = 0.26;
        finish.metalness = 0.36;
      } else if (finish.name === "Optics") {
        finish.roughness = 0.095;
        finish.envMapIntensity = 1.65;
      } else if (finish.name === "Status") {
        finish.emissive.setHex(0);
        finish.color.setHex(0x39845b);
        finish.roughness = 0.34;
      } else if (finish.name === "Rubber") {
        finish.metalness = 0;
        finish.roughness = 0.92;
      } else if (finish.name === "Machined") {
        finish.metalness = 0.78;
        finish.roughness = 0.24;
      }
    }
    const mesh = instances(node.geometry, finish);
    mesh.receiveShadow = true;
    model.push({ mesh, local: node.matrixWorld.clone() });
  });
  if (!model.length) {
    release(scene);
    throw new Error("Invalid MiR250 model");
  }
  const plates = chassisPlates();
  group.add(plates.mesh);
  const compact = instances(
    compactChassis(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.26,
      roughness: 0.37,
    }),
  );
  compact.receiveShadow = true;
  const contactTexture = footprint();
  const pads = instances(
    new THREE.PlaneGeometry(1.24, 1.03)
      .rotateX(-Math.PI / 2)
      .translate(0, 0.012, 0),
    new THREE.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
    }),
  );
  const holds = instances(
    new THREE.RingGeometry(0.47, 0.53, 32)
      .rotateX(-Math.PI / 2)
      .translate(0, 0.05, 0),
    new THREE.MeshBasicMaterial({ color: 0xcc4037, toneMapped: false }),
  );
  const bodies = [compact, ...model.map((m) => m.mesh)];
  const silhouettes = bodies.map(hiddenBody);
  group.add(...silhouettes);
  const tint = new THREE.Color();
  const pose = new THREE.Matrix4(),
    work = new THREE.Matrix4();
  const envelope = new THREE.Sphere(new THREE.Vector3(), 0.82);
  const stackerScale = new THREE.Vector3(1.18, 1, 1.34);
  function update(
    frame: TrainingFrame,
    map: ReturnType<typeof trainingBounds>,
    camera: THREE.PerspectiveCamera,
    frustum: THREE.Frustum,
    cssHeight: number,
    selected: number,
    clean: boolean,
    detailPixels: number,
    showMasks = !clean,
  ) {
    // At ~60 CSS pixels the wheel and scanner details become subpixel.
    const focalLength = 0.5 * camera.projectionMatrix.elements[5] * cssHeight;
    const detailDistance = (0.8 * focalLength) / detailPixels;
    const center = isCenterFrame(frame) ? frame : undefined;
    let detailed = 0,
      numbered = 0;
    pads.count = holds.count = compact.count = 0;
    frame.robots.forEach((r, i) => {
      const { x, z } = scenePosition(map, r);
      envelope.center.set(x, 0.15, z);
      if (!frustum.intersectsSphere(envelope)) return;
      pose
        .makeRotationY(r.yawRadians ?? labYaw(r.heading))
        .setPosition(x, 0, z);
      if (
        r.robotModel === "stacker" ||
        center?.handling[i]?.model === "stacker"
      )
        pose.scale(stackerScale);
      pads.setMatrixAt(pads.count++, pose);
      if (!clean && r.held) holds.setMatrixAt(holds.count++, pose);
      const depth = -envelope.center.applyMatrix4(camera.matrixWorldInverse).z;
      tint.setHex(r.held ? 0xcc4037 : i === selected ? 0xffcb22 : 0xf6f5f1);
      if (detailDistance === 0 || (i !== selected && depth > detailDistance)) {
        if (showMasks) silhouettes[0].setColorAt(compact.count, tint);
        compact.setMatrixAt(compact.count++, pose);
        return;
      }
      if (showMasks)
        for (let j = 1; j < silhouettes.length; j++)
          silhouettes[j].setColorAt(detailed, tint);
      for (const { mesh, local } of model)
        mesh.setMatrixAt(detailed, work.multiplyMatrices(pose, local));
      if (depth <= detailDistance) plates.place(i, numbered++, pose);
      detailed++;
    });
    for (const { mesh } of model) mesh.count = detailed;
    silhouettes.forEach((mask, i) => {
      mask.count = showMasks ? bodies[i].count : 0;
      mask.visible = mask.count > 0;
      if (mask.visible) mask.instanceColor!.needsUpdate = true;
    });
    plates.finish(numbered);
    for (const batch of batches) {
      batch.visible = batch.count > 0;
      if (batch.visible) batch.instanceMatrix.needsUpdate = true;
    }
  }
  return { group, update };
}
