import { facilityLayout } from "./facilityLayout.ts";
import { viewMemory } from "./viewMemory.ts";
import { createOperators } from "../training/fulfillmentStage.ts";
import { isFulfillmentFrame } from "../training/fulfillmentDemo.ts";
import { fulfillmentCells, starts } from "../../domain/map/fulfillment.ts";
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  maxTrainingCells,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "./three/coordinates.ts";
import { overviewCache } from "../training/overviewCache.ts";
import { loadWarehouseAssets } from "./warehouseAssets.ts";
import {
  adaptiveQuality,
  pixelBudget,
  profiles,
  type Profile,
} from "../training/quality.ts";
import { release } from "./three/release.ts";
import { fulfillmentOverview, labYaw, trainingBounds } from "./geometry.ts";
import { createTrainingWarehouse } from "./warehouseStage.ts";
import { createCargo } from "../training/cargo.ts";
import { createConveyors, cartonGeometry } from "../training/conveyor.ts";
import { centerMachinery } from "../training/centerEquipment.ts";
import { isCenterFrame, type Handling } from "../training/centerDemo.ts";
import { loadFleet } from "./mapFleet.ts";
import type { CameraOptions, Display } from "../training/playback.ts";
import { fleetMarkers } from "./fleetMarkers.ts";
import { recentPath, trailTicks } from "./planCamera.ts";
import {
  bindCamera,
  cameraClearance,
  centerCamera,
  fulfillmentCamera,
  floorShot,
  previewCamera,
  rackCamera,
} from "../training/tracking.ts";

type Layout = Pick<TrainingFrame, "kind" | "free">;
type Warehouse = Layout &
  ReturnType<typeof createTrainingWarehouse> & {
    shot: ReturnType<typeof rackCamera>;
  };

function sameCells(a: TrainingFrame["free"], b: TrainingFrame["free"]) {
  if (a === b) return true;
  if (a.length !== b.length || facilityLayout(a) !== facilityLayout(b))
    return false;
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
  center: boolean,
  unit?: Handling,
  slot = 0,
) {
  if (warehouse?.kind === "preview" || low) {
    const shot =
      warehouse?.free === fulfillmentCells
        ? fulfillmentCamera(target.x, target.z, starts[slot]?.type === "G", low)
        : unit
          ? centerCamera(target.x, target.z, unit, low)
          : warehouse?.kind === "preview"
            ? previewCamera(target.x, target.z, low, center)
            : floorShot;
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
  forceWebGL = false,
): Promise<Display | undefined> {
  const fleet = await loadFleet(owner);
  if (!fleet) return;
  const updateFleet = fleet.update;
  const scene = new THREE.Scene();
  const fixed = new THREE.Group(),
    mobile = new THREE.Group();
  scene.add(fixed, mobile);
  mobile.add(fleet.group);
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
    renderer = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      stencil: true,
      forceWebGL,
    });
    await renderer.init();
    if (owner.aborted) {
      dispose();
      return;
    }
    const assets = await loadWarehouseAssets(signal);
    if (owner.aborted) {
      dispose();
      return;
    }
    const view = setup(assets);
    owner.addEventListener("abort", dispose, { once: true });
    return view;
  } catch (error) {
    dispose();
    throw error;
  }

  function setup(
    assets: Awaited<ReturnType<typeof loadWarehouseAssets>>,
  ): Display {
    const updateMarkers = fleetMarkers(canvas, pins, signal, select);
    const webGPU = renderer.coordinateSystem === THREE.WebGPUCoordinateSystem;
    // Preserve depth precision when fitting a long aisle in a narrow observer view.
    const overviewFov = 34;
    const camera = new THREE.PerspectiveCamera(overviewFov, 1, 0.085, 500);
    const controls = new OrbitControls(camera, canvas);
    const updateCamera = bindCamera(controls, requestDraw, signal);
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.minDistance = 1.25;
    controls.maxDistance = 280;
    const tiles = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.978, 0.12, 0.978),
      new THREE.MeshStandardMaterial({ color: 0xbac5d1, roughness: 0.64 }),
      maxTrainingCells,
    );
    tiles.count = 0;
    tiles.frustumCulled = false;
    fixed.add(tiles);
    const ring = (color: number, r: number) =>
      new THREE.Mesh(
        new THREE.RingGeometry(r - 0.047, r, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, toneMapped: false }),
      );
    const selected = trackingRing();
    const goal = ring(0xe9b936, 0.38);
    const cargo = createCargo();
    // The recording includes both endpoints and the current interpolated pose.
    const positions = new THREE.BufferAttribute(
      new Float32Array((trailTicks + 2) * 3),
      3,
    );
    positions.setUsage(THREE.DynamicDrawUsage);
    const trail = new THREE.Line(
      new THREE.BufferGeometry().setAttribute("position", positions),
      new THREE.LineBasicMaterial({ color: 0x0071e3, toneMapped: false }),
    );
    trail.frustumCulled = false;
    mobile.add(goal, selected, cargo.group, trail);
    const prepareOverview = overviewCache(
      scene,
      camera,
      renderer,
      fixed,
      mobile,
      signal,
    );
    const pose = new THREE.Matrix4();
    let stations: ReturnType<typeof createConveyors> | undefined;
    let equipment: ReturnType<typeof centerMachinery> | undefined;
    let tracked: Handling | undefined;
    let center = false;
    let boxes: THREE.InstancedMesh | undefined;
    let operators: ReturnType<typeof createOperators> | undefined;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const backdrop = new THREE.Color();
    scene.background = backdrop;
    scene.environment = assets.environment;
    const sun = new THREE.DirectionalLight(0xf4f8ff, 2.1);
    const sky = new THREE.HemisphereLight(0xe2eeff, 0x79889f, 0.9);
    sun.position.set(-27, 65, 23);
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.camera.far = 220;
    sun.shadow.bias = -0.00008;
    sun.shadow.normalBias = 0.009;
    sun.shadow.radius = 2;
    scene.add(sun, sun.target, sky);
    signal.addEventListener("abort", () => sun.shadow.dispose(), {
      once: true,
    });
    const mist = new THREE.Fog(0xd6e1ed, 27, 95);
    let night: boolean | undefined;
    const adapt = adaptiveQuality();
    let profile: Profile = "balanced";
    sun.shadow.mapSize.setScalar(profiles[profile].shadow);
    let warehouse: Warehouse | undefined;
    let bounds: ReturnType<typeof trainingBounds> | undefined;
    let free: TrainingFrame["free"] | undefined;
    let kind = "";
    let following = false;
    let low = false,
      autoTrack = true,
      previous = -1;
    const aim = new THREE.Vector3();
    const origin = new THREE.Vector3(),
      focus = new THREE.Vector3();
    let transition: number | undefined;
    let originalFov = camera.fov;
    const reduced = window.matchMedia("(prefers-reduced-motion:reduce)");
    const frustum = new THREE.Frustum();
    controls.addEventListener("start", () => {
      autoTrack = false;
      transition = undefined;
    });
    function track(target: THREE.Vector3) {
      trackingCamera(
        camera,
        target,
        tiles.visible ? undefined : warehouse,
        low,
        center,
        tracked,
        previous,
      );
    }
    function fitCamera() {
      if (!bounds) return;
      autoTrack = true;
      if (following) {
        controls.target.copy(selected.position);
        track(controls.target);
      } else {
        const sideways =
          camera.aspect > 1.25 && bounds.heightCells > bounds.widthCells * 1.5;
        const w = sideways ? bounds.heightCells : bounds.widthCells;
        const fc = free === fulfillmentCells;
        const d = sideways
          ? bounds.widthCells
          : bounds.heightCells + (fc ? 20 : 0);
        const pad = tiles.visible ? 0.55 : 2.1;
        const fullDistance =
          Math.max((w + pad) / camera.aspect, (d + pad) * 0.89) /
            (2 * Math.tan(THREE.MathUtils.degToRad(overviewFov / 2))) +
          d * 0.27 +
          0.35;
        controls.maxDistance = fc ? Math.max(280, fullDistance * 1.2) : 280;
        camera.far = fc ? Math.max(500, controls.maxDistance + 150) : 500;
        camera.updateProjectionMatrix();
        const slope = sideways ? 0.09 : 0.69;
        const home = fc ? fulfillmentOverview(overviewFov, slope) : undefined;
        controls.target.set(0, center ? 1.6 : 0, home?.z ?? (center ? 3 : 0));
        camera.position
          .set(sideways ? 0.69 : fc ? 0 : center ? 0.024 : 0.09, 1, slope)
          .setLength(home?.distance ?? fullDistance)
          .add(controls.target);
      }
      updateCamera();
    }
    function fit() {
      transition = undefined;
      if (!bounds) return;
      fitCamera();
      requestDraw();
    }
    function zoom(factor: number) {
      autoTrack = false;
      transition = undefined;
      camera.position
        .sub(controls.target)
        .multiplyScalar(1 / factor)
        .add(controls.target);
      updateCamera();
      requestDraw();
    }
    let viewportWidth = 1,
      viewportHeight = 1;
    let pixels = profiles[profile].pixels;
    function updateResolution() {
      const ratio = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(pixels / (viewportWidth * viewportHeight)),
      );
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    }
    function resize() {
      if (signal.aborted) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      viewportWidth = w;
      viewportHeight = h;
      updateResolution();
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (autoTrack) fit();
      else requestDraw();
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
      center = isCenterFrame(frame);
      const preview = kind === "preview";
      const industrial = kind === "continuous" || preview;
      scene.fog = industrial ? mist : null;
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
        fixed.remove(warehouse.group);
        release(warehouse.group);
        warehouse = undefined;
      }
      tiles.visible = showTiles;
      if (industrial && !warehouse) {
        const building = createTrainingWarehouse(free, preview, assets, center);
        fixed.add(building.group);
        warehouse = {
          kind,
          free,
          ...building,
          shot: rackCamera(free, map, center),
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
      const next = adapt(
        options.quality,
        performance.now(),
        options.cap,
        options.moving,
      );
      if (profile !== next) {
        profile = next;
        sun.shadow.mapSize.setScalar(profiles[profile].shadow);
        sun.shadow.needsUpdate = true;
      }
      // A live stream may settle between packets. Only an explicit pause
      // restores the inspection resolution, avoiding repeated reallocations.
      const budget = pixelBudget(profile, follow && !options.stopped);
      if (pixels !== budget) {
        pixels = budget;
        updateResolution();
      }
      const centerView = isCenterFrame(frame) ? frame : undefined;
      tracked = centerView?.handling[slot];
      const dark = options.plan?.dark ?? false;
      const relight = night !== dark;
      const priorWarehouse = warehouse;
      setLayout(frame);
      const layer = warehouse?.edgeLayer;
      const showEdges = !options.clean && !!options.plan?.edges;
      const edgesChanged = layer && layer.visible !== showEdges;
      if (layer) layer.visible = showEdges;
      if (relight || priorWarehouse !== warehouse) {
        night = dark;
        backdrop.setHex(dark ? 0x252c38 : 0xd1dbe6);
        mist.color.setHex(dark ? 0x34465f : 0xd6e1ed);
        scene.environmentIntensity = dark ? 0.24 : 0.44;
        sun.intensity = dark ? 1.2 : 2.1;
        sky.intensity = dark ? 0.58 : 0.9;
        tiles.material.color.setHex(dark ? 0x556781 : 0xbac5d1);
        warehouse?.concrete.color.setHex(dark ? 0x9cabbc : 0xffffff);
        warehouse?.yard.color.setHex(dark ? 0x738da6 : 0xa3c1e2);
      }
      if (warehouse)
        warehouse.concrete.aoMapIntensity =
          profile === "high" ? 1.25 : profile === "balanced" ? 0.7 : 0;
      const map = bounds!;
      if (centerView) {
        if (!equipment) {
          equipment = centerMachinery();
          mobile.add(equipment.group);
        }
        equipment.group.visible = true;
      } else if (equipment) equipment.group.visible = false;
      if (frame.conveyors) {
        if (!stations) {
          stations = createConveyors();
          mobile.add(stations.group);
          fixed.add(stations.fixed);
        }
        stations.fixed.visible = stations.group.visible = true;
        stations.update(frame.conveyors);
      } else if (stations)
        stations.fixed.visible = stations.group.visible = false;
      const fulfillment = isFulfillmentFrame(frame) ? frame : undefined;
      if (fulfillment) {
        if (!operators) {
          operators = createOperators();
          mobile.add(operators.group);
        }
        operators.group.visible = true;
        operators.update(fulfillment.reaches);
      } else if (operators) operators.group.visible = false;
      const parcels =
        fulfillment?.parcels ??
        frame.cartons?.map((i) => ({ ...frame.robots[i], height: 0.315 }));
      if (boxes) boxes.visible = !!parcels?.length;
      if (parcels?.length) {
        if (!boxes) {
          boxes = new THREE.InstancedMesh(
            cartonGeometry(),
            new THREE.MeshStandardMaterial({ vertexColors: true }),
            24,
          );
          boxes.frustumCulled = false;
          boxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mobile.add(boxes);
        }
        boxes.count = 0;
        for (const parcel of parcels) {
          const p = scenePosition(map, parcel);
          pose.makeTranslation(p.x, parcel.height, p.z);
          boxes.setMatrixAt(boxes.count++, pose);
        }
        boxes.instanceMatrix.needsUpdate = true;
      }
      const r = frame.robots[slot],
        pos = scenePosition(map, r);
      selected.position.set(pos.x, 0.035, pos.z);
      selected.rotation.y = r.yawRadians ?? labYaw(r.heading);
      selected.visible = !options.clean && !frame.noSelection;
      goal.visible =
        !options.clean &&
        !frame.noSelection &&
        options.plan?.goals !== false &&
        (!frame.robotIds ||
          Math.hypot(r.goal[0] - r.x, r.goal[1] - r.y) > 0.01);
      trail.visible =
        !options.clean && !frame.noSelection && !!options.plan?.trails;
      if (trail.visible) {
        const points = recentPath(
          frame,
          slot,
          options.plan?.clip,
          options.plan?.motion,
        );
        points.forEach((point, i) => {
          const p = scenePosition(map, point);
          positions.setXYZ(i, p.x, 0.055, p.z);
        });
        positions.needsUpdate = true;
        trail.geometry.setDrawRange(0, points.length);
      }
      selected.material.color.setHex(r.held ? 0xcc4037 : 0xe9b936);
      const first = previous === -1;
      const switched = previous !== slot || low !== options.low;
      low = options.low;
      previous = slot;
      if (following !== follow || (follow && switched)) {
        if (!first && !reduced.matches && !tiles.visible) {
          origin.copy(camera.position);
          originalFov = camera.fov;
          focus.copy(controls.target);
          transition = performance.now();
        }
        following = follow;
        controls.enablePan = !follow;
        fitCamera();
      } else if (transition !== undefined) fitCamera();
      else if (following) {
        aim.copy(selected.position);
        if (autoTrack) track(aim);
        else {
          aim.y = controls.target.y;
          camera.position.sub(controls.target).add(aim);
        }
        controls.target.copy(aim);
        updateCamera();
      }
      let fov = following && low ? 56 : overviewFov;
      if (transition !== undefined) {
        const t = THREE.MathUtils.smoothstep(
          performance.now() - transition,
          0,
          720,
        );
        if (t < 1) {
          fov = THREE.MathUtils.lerp(originalFov, fov, t);
          camera.position.lerp(origin, 1 - t);
          controls.target.lerp(focus, 1 - t);
          camera.position.y += Math.sin(Math.PI * t) * 3;
          updateCamera();
          requestDraw();
        } else transition = undefined;
      }
      // Preserve depth precision at the larger FC-100 overview distance.
      const near = fulfillment
        ? Math.min(5, Math.max(0.085, camera.position.y * 0.02))
        : 0.085;
      if (camera.fov !== fov || camera.near !== near) {
        camera.near = near;
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      if (warehouse && !tiles.visible) {
        const eye = camera.position;
        if (eye.y < 8.1) {
          const target = controls.target;
          const arm = warehouse.shot(target.x, target.z, {
            dx: eye.x - target.x,
            dy: eye.y - target.y,
            dz: eye.z - target.z,
            target: target.y,
          });
          eye.set(target.x + arm.dx, target.y + arm.dy, target.z + arm.dz);
          eye.y = Math.max(eye.y, cameraClearance(eye.x, eye.z, frame, map));
          updateCamera();
        }
        warehouse.roof.visible = eye.y < 9.9;
        mist.near = following
          ? 13
          : Math.max(
              30,
              camera.position.length() + (free === fulfillmentCells ? 35 : 12),
            );
        mist.far = mist.near + 48;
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
      if (centerView)
        equipment!.update(centerView, map, frustum, camera.position);
      updateFleet(
        frame,
        map,
        camera,
        frustum,
        viewportHeight,
        slot,
        options.clean,
        profiles[profile].detail,
        !options.clean && !(follow && (tracked || fulfillment)),
      );
      cargo.update(
        frame,
        map,
        frustum,
        (center || free === fulfillmentCells) && profile !== "high"
          ? camera.position
          : undefined,
      );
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
      // Loading and charging hold the follow camera still. The cache
      // checks the complete camera matrices before reusing colour and depth.
      prepareOverview(
        !relight &&
          !edgesChanged &&
          priorWarehouse === warehouse &&
          (!follow || center || fulfillment !== undefined) &&
          transition === undefined &&
          !tiles.visible &&
          !sun.shadow.needsUpdate &&
          profile !== "high" &&
          canvas.width * canvas.height <= 1200000,
      );
      const memory = viewMemory(frame.free);
      if (memory && !follow) {
        if (first && memory.scene) {
          camera.position.fromArray(memory.scene.position);
          controls.target.fromArray(memory.scene.target);
          autoTrack = false;
          updateCamera();
        }
        memory.scene = {
          position: camera.position.toArray(),
          target: controls.target.toArray(),
        };
      }
      renderer.render(scene, camera);
    }
    return {
      backend: webGPU ? "WebGPU" : "WebGL 2",
      fit,
      zoom,
      draw,
    };
  }
}
