import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  maxTrainingCells,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "../map/three/coordinates.ts";
import { lightWarehouse } from "../map/three/lighting.ts";
import { release } from "../map/three/scene.ts";
import { labYaw, trainingBounds } from "./geometry.ts";
import { createTrainingWarehouse } from "./warehouseStage.ts";
import { createCargo } from "./cargo.ts";
import { createConveyors, cartonGeometry } from "./conveyor.ts";
import { loadFleet } from "./trainingFleet.ts";
import { type CameraOptions, type Display } from "./playback.ts";
import { fleetMarkers } from "./fleetMarkers.ts";
import { bindCamera, floorShot, previewCamera, rackCamera } from "./tracking.ts";

type Layout = Pick<TrainingFrame, "kind" | "free">;
type Warehouse = Layout & {
  group: THREE.Group;
  shot?: ReturnType<typeof rackCamera>;
};

function sameCells(a: TrainingFrame["free"], b: TrainingFrame["free"]) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  // Core emits the free cells in sorted order. New snapshots recreate arrays.
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
  }
  return true;
}

export function retainWarehouse(cached: Layout, next: Layout) {
  if (next.kind === "continuous" || next.kind === "preview")
    return cached.kind === next.kind && sameCells(cached.free, next.free);
  return cached.kind === "continuous";
}

function trackingCamera(
  camera: THREE.Camera,
  target: THREE.Vector3,
  warehouse: Warehouse | undefined,
  low: boolean,
) {
  if (warehouse?.kind === "preview" || low) {
    const shot =
      warehouse?.kind === "preview"
        ? previewCamera(target.x, target.z, low)
        : (warehouse?.shot?.(target.x, target.z) ?? floorShot);
    target.y = shot.target;
    camera.position.set(shot.dx, shot.dy, shot.dz);
  } else {
    target.y = 0.21;
    camera.position.set(1.65, 3.68, 1.72);
  }
  camera.position.add(target);
}

function trackingRing() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tracking ring canvas unavailable");
  ctx.translate(128, 128);
  ctx.strokeStyle = ctx.fillStyle = "#fff";
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 7;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, 99, 0.15, Math.PI / 2 - 0.15);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.rotate(Math.PI / 2);
  }
  ctx.beginPath();
  ctx.moveTo(119, 0);
  ctx.lineTo(95, -12);
  ctx.lineTo(99, 0);
  ctx.lineTo(95, 12);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 1.36).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
}

export async function openTrainingScene(
  canvas: HTMLCanvasElement,
  owner: AbortSignal,
  fail: () => void,
  requestDraw: () => void,
  pins: HTMLDivElement,
  select: (slot: number, track: boolean) => void,
): Promise<Display | undefined> {
  const fleet = await loadFleet(owner);
  if (!fleet) return;
  const updateFleet = fleet.update;
  const scene = new THREE.Scene();
  scene.add(fleet.group);
  // The owner can be cancelled while WebGPU initialises. A private lifetime
  // also removes DOM listeners on a synchronous error before we return a view.
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let renderer: THREE.WebGPURenderer;
  function dispose() {
    if (signal.aborted) return;
    lifetime.abort();
    try {
      release(scene);
    } finally {
      // Disposing an uninitialised Three renderer attempts to start init again.
      if (renderer?.hasInitialized()) renderer.dispose();
    }
  }
  try {
    renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
    await renderer.init();
    if (owner.aborted) {
      dispose();
      return;
    }
    const view = setup();
    owner.addEventListener("abort", dispose, { once: true });
    return view;
  } catch (error) {
    dispose();
    throw error;
  }

  function setup(): Display {
    const updateMarkers = fleetMarkers(canvas, pins, signal, select);
    const webGPU = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
    // Preserve depth precision when fitting a long aisle in a narrow observer view.
    const camera = new THREE.PerspectiveCamera(34, 1, 0.22, 500);
    const controls = new OrbitControls(camera, canvas);
    const updateCamera = bindCamera(controls, requestDraw, signal);
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.minDistance = 1.25;
    controls.maxDistance = 280;
    const tiles = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.978, 0.12, 0.978),
      new THREE.MeshStandardMaterial({ color: 0x637e99, roughness: 0.64 }),
      maxTrainingCells,
    );
    tiles.count = 0;
    tiles.frustumCulled = false;
    scene.add(tiles);
    const ring = (color: number, r: number) =>
      new THREE.Mesh(
        new THREE.RingGeometry(r - 0.047, r, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, toneMapped: false }),
      );
    const selected = trackingRing();
    const goal = ring(0xc3aaff, 0.38);
    const cargo = createCargo();
    scene.add(goal, selected, cargo.group);
    const pose = new THREE.Matrix4();
    let stations: ReturnType<typeof createConveyors> | undefined;
    let boxes: THREE.InstancedMesh | undefined;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Cache static rack shadows at 2048². The moving fleet uses instanced contact shading.
    const releaseLights = lightWarehouse(scene, 65, false);
    signal.addEventListener("abort", releaseLights, { once: true });
    const sun = scene.children.find(
      (x) => x instanceof THREE.DirectionalLight && x.castShadow,
    ) as THREE.DirectionalLight;
    sun.shadow.autoUpdate = false;
    sun.intensity = 2.12;
    scene.environmentIntensity = 0.68;
    const mist = new THREE.FogExp2(0x8295a6, 0.009);
    let warehouse: Warehouse | undefined;
    let bounds: ReturnType<typeof trainingBounds> | undefined;
    let free: TrainingFrame["free"] | undefined;
    let kind = "";
    let following = false;
    let low = false,
      autoTrack = true,
      previous = -1;
    const aim = new THREE.Vector3();
    const frustum = new THREE.Frustum();
    controls.addEventListener("start", () => {
      autoTrack = false;
    });
    function track(target: THREE.Vector3) {
      trackingCamera(camera, target, tiles.visible ? undefined : warehouse, low);
    }
    function fitCamera() {
      if (!bounds) return;
      if (following) {
        autoTrack = true;
        controls.target.copy(selected.position);
        track(controls.target);
      } else {
        const sideways =
          camera.aspect > 1.25 && bounds.heightCells > bounds.widthCells * 1.5;
        const w = sideways ? bounds.heightCells : bounds.widthCells;
        const d = sideways ? bounds.widthCells : bounds.heightCells;
        const pad = tiles.visible ? 0.55 : 2.1;
        const distance =
          Math.max((w + pad) / camera.aspect, (d + pad) * 0.89) /
            (2 * Math.tan(THREE.MathUtils.degToRad(17))) +
          d * 0.27 +
          0.35;
        controls.target.set(0, 0, 0);
        camera.position
          .set(sideways ? 0.55 : 0, 1, sideways ? 0 : 0.55)
          .setLength(distance);
      }
      updateCamera();
    }
    function fit() {
      if (!bounds) return;
      fitCamera();
      requestDraw();
    }
    let viewportWidth = 1,
      viewportHeight = 1;
    function resize() {
      if (signal.aborted) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      viewportWidth = w;
      viewportHeight = h;
      renderer.setPixelRatio(
        Math.min(devicePixelRatio || 1, 2, Math.sqrt(1.55e6 / (w * h))),
      );
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      fit();
    }
    const observer = new ResizeObserver(resize);
    signal.addEventListener("abort", () => observer.disconnect(), {
      once: true,
    });
    observer.observe(canvas);
    renderer.onDeviceLost = () => {
      if (!signal.aborted) fail();
    };
    resize();

    function setLayout(frame: TrainingFrame) {
      if (free && kind === frame.kind && sameCells(free, frame.free)) {
        free = frame.free;
        return;
      }
      free = frame.free;
      kind = frame.kind;
      const preview = kind === "preview";
      const industrial = kind === "continuous" || preview;
      scene.fog = preview ? mist : null;
      const map = trainingBounds(free);
      const showTiles = !industrial;
      const resized =
        tiles.visible !== showTiles ||
        map.widthCells !== bounds?.widthCells ||
        map.heightCells !== bounds?.heightCells;
      bounds = map;
      // Keep one continuous warehouse attached (invisible during small cases).
      // Never retain the demo warehouse or a second obsolete layout.
      if (warehouse && !retainWarehouse(warehouse, frame)) {
        scene.remove(warehouse.group);
        release(warehouse.group);
        warehouse = undefined;
      }
      tiles.visible = showTiles;
      if (industrial && !warehouse) {
        const group = createTrainingWarehouse(free, preview);
        scene.add(group);
        warehouse = {
          kind,
          free,
          group,
          shot: preview ? undefined : rackCamera(free, map),
        };
      }
      if (warehouse) warehouse.group.visible = industrial;
      if (showTiles) {
        const matrix = new THREE.Matrix4();
        tiles.count = free.length;
        free.forEach(([x, y], i) => {
          const p = scenePosition(map, { x, y });
          tiles.setMatrixAt(i, matrix.makeTranslation(p.x, -0.06, p.z));
        });
        tiles.instanceMatrix.needsUpdate = true;
      }
      const radius = Math.hypot(map.widthCells, map.heightCells) * 0.51 + 1;
      Object.assign(sun.shadow.camera, {
        left: -radius,
        right: radius,
        top: radius,
        bottom: -radius,
      });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.needsUpdate = true;
      if (resized && !following) fitCamera();
    }
    function draw(
      frame: TrainingFrame,
      slot: number,
      follow: boolean,
      options: CameraOptions,
    ) {
      setLayout(frame);
      const map = bounds!;
      if (frame.conveyors) {
        if (!stations) {
          stations = createConveyors();
          scene.add(stations.group);
        }
        stations.group.visible = true;
        stations.update(frame.conveyors);
      } else if (stations) stations.group.visible = false;
      if (boxes) boxes.visible = !!frame.cartons?.length;
      if (frame.cartons?.length) {
        if (!boxes) {
          boxes = new THREE.InstancedMesh(
            cartonGeometry(),
            new THREE.MeshStandardMaterial({ vertexColors: true }),
            24,
          );
          boxes.frustumCulled = false;
          boxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          scene.add(boxes);
        }
        boxes.count = 0;
        for (const i of frame.cartons) {
          const p = scenePosition(map, frame.robots[i]);
          // The carton keeps its world orientation on this straight transfer.
          pose.makeTranslation(p.x, 0.315, p.z);
          boxes.setMatrixAt(boxes.count++, pose);
        }
        boxes.instanceMatrix.needsUpdate = true;
      }
      const r = frame.robots[slot],
        pos = scenePosition(map, r);
      selected.position.set(pos.x, 0.035, pos.z);
      selected.rotation.y = r.yawRadians ?? labYaw(r.heading);
      selected.visible = goal.visible = !options.clean;
      selected.material.color.setHex(
        r.held
          ? 0xff7d61
          : slot < Math.ceil(frame.robots.length / 2)
            ? 0x32f1ff
            : 0xffb641,
      );
      const switched = previous !== slot || low !== options.low;
      low = options.low;
      previous = slot;
      if (following !== follow || (follow && switched)) {
        following = follow;
        controls.enablePan = !follow;
        fitCamera();
      } else if (following) {
        aim.copy(selected.position);
        if (autoTrack) track(aim);
        else {
          aim.y = controls.target.y;
          camera.position.sub(controls.target).add(aim);
        }
        controls.target.copy(aim);
        updateCamera();
      }
      const p = scenePosition(map, { x: r.goal[0], y: r.goal[1] });
      goal.position.set(p.x, 0.035, p.z);
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        pose.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
        camera.coordinateSystem,
      );
      updateFleet(frame, map, camera, frustum, viewportHeight, slot);
      cargo.update(frame, map, frustum);
      updateMarkers(
        frame,
        map,
        camera,
        viewportWidth,
        viewportHeight,
        slot,
        options.ids,
        options.clean,
        follow,
      );
      renderer.render(scene, camera);
    }
    return {
      backend: webGPU ? "WebGPU" : "WebGL 2",
      fit,
      draw,
    };
  }
}
