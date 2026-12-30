import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { RasterMap } from "../../../domain/map/types.ts";
import { blendDuration, isOutdated, scenePosition, shortestTurn } from "./coordinates.ts";
import { lightWarehouse } from "./lighting.ts";
import { createOverlay, type MonitorFrame } from "./overlay.ts";
import { createVehicles, type VehiclePose } from "./vehicles.ts";
import { createWarehouse } from "./warehouse.ts";

interface Track extends VehiclePose {
  sourceX: number;
  sourceZ: number;
  sourceYaw: number;
  targetX: number;
  targetZ: number;
  start: number;
  duration: number;
}

export function release(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) node.dispose();
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
  root.clear();
}

export async function openMonitor(
  host: HTMLDivElement,
  map: RasterMap,
  signal: AbortSignal,
  select: (id: string | null) => void,
  fail: (reason: unknown) => void,
) {
  const canvas = document.createElement("canvas");
  const overlay = document.createElement("canvas");
  canvas.className = "absolute inset-0 block w-full h-full cursor-grab active:cursor-grabbing";
  overlay.className = "absolute inset-0 w-full h-full pointer-events-none";
  overlay.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: false });
  try {
    await renderer.init();
  } catch (reason) {
    renderer.dispose();
    throw reason;
  }
  if (signal.aborted) {
    renderer.dispose();
    return;
  }

  const scene = new THREE.Scene();
  const webGPU = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
  const unit = map.resolutionMeters;
  const width = map.widthCells * unit, depth = map.heightCells * unit;
  const span = Math.hypot(width, depth);
  const camera = new THREE.PerspectiveCamera(38, 1, unit * 0.04, span * 12 + 20);
  const controls = new OrbitControls(camera, canvas);
  const paint = createOverlay(overlay, map);
  let vehicles: ReturnType<typeof createVehicles> | undefined;
  let capacity = 0;
  let frame: MonitorFrame | undefined;
  let tracks: Track[] = [];
  // Picking must match the last drawn instance order, even if a newer
  // snapshot has already been received between animation frames.
  let drawnTracks: readonly Track[] = [];
  let byId = new Map<string, Track>();
  let raf = 0;
  let lastRender = -Infinity;
  let dirty = false;
  let visible = true;
  let fitted = false;
  let following: string | null = null;
  let releaseLights: (() => void) | undefined;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const resize = new ResizeObserver(resizeViewport);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestDraw();
  });

  function requestDraw() {
    if (!raf && visible && !document.hidden && !signal.aborted) {
      raf = requestAnimationFrame(draw);
    }
  }

  function fit() {
    following = null;
    fitted = true;
    controls.target.set(0, 0, 0);
    // Fit the projected corners of the floor, including the front edge.
    const direction = new THREE.Vector3(0.33, 1, 0.78).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right).normalize();
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let distance = 0;
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 1.6]) {
      const corner = new THREE.Vector3(x * width * 0.5, y * unit, z * depth * 0.5);
      distance = Math.max(distance, corner.dot(direction) +
        Math.max(Math.abs(corner.dot(right)) / camera.aspect, Math.abs(corner.dot(up))) / tangent);
    }
    controls.maxDistance = Math.max(span * 3, distance * 1.5);
    camera.far = controls.maxDistance + 3 * span + 20;
    camera.updateProjectionMatrix();
    camera.position.copy(direction).multiplyScalar(distance * 1.11);
    controls.update();
    requestDraw();
  }

  function resizeViewport() {
    if (signal.aborted) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (w < 2 || h < 2) return;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt((webGPU ? 5e6 : 2.5e6) / (w * h)));
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    overlay.width = Math.round(w * ratio);
    overlay.height = Math.round(h * ratio);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!fitted || !frame) fit();
    requestDraw();
  }

  function zoom(factor: number) {
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
    controls.update();
    requestDraw();
  }

  function trackSelection(current: MonitorFrame) {
    const target = current.follow && current.selectedId ? byId.get(current.selectedId) : undefined;
    controls.enablePan = !target;
    if (!target) {
      following = null;
      return;
    }
    const focus = new THREE.Vector3(target.x, 0.2 * unit, target.z);
    camera.position.sub(controls.target);
    if (target.robot.id !== following) {
      camera.position.setLength(Math.min(camera.position.length(), 5 * unit));
      following = target.robot.id;
    }
    camera.position.add(focus);
    controls.target.copy(focus);
  }

  function draw(now: number) {
    raf = 0;
    if (!frame || !visible || document.hidden || signal.aborted || !fitted) return;
    if (now - lastRender < 1000 / 60 - 1) {
      requestDraw();
      return;
    }
    lastRender = now;
    try {
      if (tracks.length > capacity) {
        if (vehicles) {
          scene.remove(vehicles.group);
          release(vehicles.group);
        }
        capacity = Math.max(16, 2 ** Math.ceil(Math.log2(tracks.length)));
        vehicles = createVehicles(capacity, unit);
        scene.add(vehicles.group);
      }
      let moving = false;
      for (const p of tracks) {
        if (!p.duration) continue;
        const t = THREE.MathUtils.clamp((now - p.start) / p.duration, 0, 1);
        p.x = THREE.MathUtils.lerp(p.sourceX, p.targetX, t);
        p.z = THREE.MathUtils.lerp(p.sourceZ, p.targetZ, t);
        p.yaw = p.sourceYaw + shortestTurn(p.sourceYaw, p.robot.pose.yawRadians) * t;
        if (t === 1) p.duration = 0;
        else moving = true;
        dirty = true;
      }
      if (dirty) {
        vehicles?.update(tracks);
        dirty = false;
      }
      trackSelection(frame);
      controls.update();
      renderer.render(scene, camera);
      drawnTracks = tracks;
      paint(camera, tracks, frame);
      if (moving) requestDraw();
    } catch (reason) {
      fail(reason);
    }
  }

  function update(next: MonitorFrame) {
    const now = performance.now();
    const nextById = new Map<string, Track>();
    tracks = [];
    for (const robot of next.robots) {
      const { xMeters: x, yMeters: y, yawRadians: yaw } = robot.pose;
      if (![x, y, yaw].every(Number.isFinite)) continue;
      const old = byId.get(robot.id);
      const pos = scenePosition(map, { x, y });
      const stale = isOutdated(robot, next.current);
      const selected = robot.id === next.selectedId;
      const same = old && old.robot.simulationTimeMs === robot.simulationTimeMs &&
        old.robot.sessionEpoch === robot.sessionEpoch &&
        old.robot.simulatorBootId === robot.simulatorBootId &&
        old.robot.stateVersion === robot.stateVersion &&
        old.targetX === pos.x && old.targetZ === pos.z && old.robot.pose.yawRadians === yaw;
      let track: Track;
      if (old && same && !stale && robot.safety === "NORMAL") {
        track = old;
        track.selected = selected;
        track.robot = robot;
        track.stale = false;
      } else {
        const duration = old && !old.stale && !stale && !reduceMotion.matches
          ? blendDuration(old.robot, robot, unit) : 0;
        const from = duration && old ? old : { ...pos, yaw };
        track = {
          robot, selected, stale, x: from.x, z: from.z, yaw: from.yaw,
          sourceX: from.x, sourceZ: from.z, sourceYaw: from.yaw,
          targetX: pos.x, targetZ: pos.z, start: now, duration,
        };
      }
      nextById.set(robot.id, track);
      tracks.push(track);
    }
    frame = next;
    byId = nextById;
    dirty = true;
    requestDraw();
  }

  const ray = new THREE.Raycaster();
  let down: { x: number; y: number; id: number } | undefined;
  function pick(event: PointerEvent) {
    const origin = down;
    down = undefined;
    if (!origin || origin.id !== event.pointerId || !vehicles ||
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 5) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    );
    ray.setFromCamera(pointer, camera);
    const index = ray.intersectObject(vehicles.pickTarget, false)[0]?.instanceId;
    if (index === undefined) return;
    const id = drawnTracks[index]?.robot.id;
    if (id && byId.has(id)) select(id);
  }

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    visibility.disconnect();
    controls.removeEventListener("change", requestDraw);
    controls.dispose();
    releaseLights?.();
    release(scene);
    renderer.dispose();
    canvas.remove();
    overlay.remove();
  }, { once: true });

  Object.assign(renderer, {
    onDeviceLost(info: unknown) {
      if (!signal.aborted) fail(info);
    },
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  releaseLights = lightWarehouse(scene, span, webGPU);
  scene.add(createWarehouse(map));
  controls.minDistance = 1.6 * unit;
  controls.minPolarAngle = 0.025;
  controls.maxPolarAngle = Math.PI * 0.445;
  controls.screenSpacePanning = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.16;
  controls.addEventListener("change", requestDraw);
  canvas.addEventListener("pointerdown", (e) => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : undefined;
  }, { signal });
  canvas.addEventListener("pointercancel", () => { down = undefined; }, { signal });
  canvas.addEventListener("pointerup", pick, { signal });
  document.addEventListener("visibilitychange", requestDraw, { signal });
  host.append(canvas, overlay);
  resize.observe(host);
  visibility.observe(host);
  resizeViewport();
  return { update, fit, zoom, backend: webGPU ? "WebGPU" : "WebGL 2" };
}

export type Monitor = NonNullable<Awaited<ReturnType<typeof openMonitor>>>;
