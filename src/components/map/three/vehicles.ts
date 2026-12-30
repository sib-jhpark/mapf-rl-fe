import * as THREE from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Robot } from "../../../domain/robot/types.ts";

export type VehiclePose = {
  robot: Robot;
  x: number;
  z: number;
  yaw: number;
  selected: boolean;
  stale: boolean;
};

type Parts = THREE.BufferGeometry[];

// Bake the paint and mounting positions once, in cells. Local +X is the nose.
function mount(
  parts: Parts,
  shape: THREE.BufferGeometry,
  paint: number,
  x: number,
  y: number,
  z: number,
) {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color(paint);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  parts.push(geometry.translate(x, y, z));
}

function panel(
  parts: Parts,
  paint: number,
  x: number,
  y: number,
  z: number,
  length: number,
  height: number,
  width: number,
  radius = 0,
  yaw = 0,
) {
  const shape = radius
    ? new RoundedBoxGeometry(length, height, width, 1, radius)
    : new THREE.BoxGeometry(length, height, width);
  mount(parts, shape.rotateY(yaw), paint, x, y, z);
}

function vehicleParts() {
  const shell: Parts = [];
  const hardware: Parts = [];
  const lamps: Parts = [];
  const indicators: Parts = [];
  const alert: Parts = [];
  const cargo: Parts = [];
  const enamel = 0xf3f6f5;
  const amber = 0xffaa18;
  const graphite = 0x293442;
  const rubber = 0x141b23;
  const alloy = 0x97a9b7;
  const lens = 0x061823;
  const white = 0xffffff;

  // Recessed undercarriage, wraparound bumper, amber waist and ceramic cover.
  panel(hardware, rubber, 0, 0.084, 0, 0.67, 0.107, 0.437);
  panel(shell, graphite, 0, 0.13, 0, 0.74, 0.058, 0.55, 0.026);
  panel(shell, amber, 0, 0.161, 0, 0.727, 0.029, 0.536, 0.014);
  panel(shell, enamel, 0, 0.205, 0, 0.716, 0.084, 0.526, 0.039);
  panel(hardware, lens, 0.355, 0.201, 0, 0.02, 0.047, 0.427, 0.009);
  panel(hardware, rubber, -0.356, 0.2, 0, 0.015, 0.04, 0.348, 0.007);
  panel(hardware, alloy, -0.365, 0.2, 0, 0.006, 0.017, 0.085);

  for (const side of [-1, 1]) {
    for (const x of [-0.209, 0.209]) {
      const tire = new THREE.CylinderGeometry(0.075, 0.075, 0.066, 16);
      const hub = new THREE.CylinderGeometry(0.043, 0.043, 0.011, 12);
      const cap = new THREE.CylinderGeometry(0.022, 0.022, 0.014, 8);
      mount(
        hardware,
        tire.rotateX(Math.PI / 2),
        rubber,
        x,
        0.075,
        side * 0.242,
      );
      mount(hardware, hub.rotateX(Math.PI / 2), alloy, x, 0.075, side * 0.275);
      mount(
        hardware,
        cap.rotateX(Math.PI / 2),
        graphite,
        x,
        0.075,
        side * 0.276,
      );
    }

    // Projector pairs, rear markers and inset side status strips.
    panel(lamps, 0x98f6ff, 0.37, 0.202, side * 0.15, 0.002, 0.023, 0.096);
    panel(lamps, 0xff5140, -0.365, 0.201, side * 0.127, 0.005, 0.018, 0.062);
    panel(hardware, lens, 0.097, 0.201, side * 0.261, 0.29, 0.035, 0.01);
    panel(indicators, white, 0.098, 0.201, side * 0.267, 0.26, 0.016, 0.005);
    for (let i = 0; i < 5; i++) {
      panel(
        hardware,
        graphite,
        -0.229 + i * 0.028,
        0.202,
        side * 0.263,
        0.012,
        0.028,
        0.005,
      );
    }

    // Edge rails and a forward chevron on the empty lift platform.
    panel(
      hardware,
      alloy,
      -0.063,
      0.266,
      side * 0.169,
      0.385,
      0.022,
      0.039,
      0.006,
    );
    panel(
      shell,
      amber,
      -0.063,
      0.271,
      side * 0.057,
      0.034,
      0.005,
      0.147,
      0,
      -side * 0.59,
    );
    // Spend the triangle budget saved on hidden bevels on visible deck
    // fasteners, tread ribs, safety tape and headlamp optics instead.
    for (const x of [-0.263, 0.136]) {
      panel(hardware, rubber, x, 0.272, side * 0.17, 0.02, 0.006, 0.026);
      panel(hardware, alloy, x, 0.276, side * 0.17, 0.01, 0.002, 0.01);
    }
    for (let i = 0; i < 4; i++) {
      panel(
        hardware,
        0x425160,
        -0.219 + 0.024 * i,
        0.27,
        side * 0.076,
        0.011,
        0.002,
        0.124,
      );
      panel(
        shell,
        graphite,
        -0.212 + i * 0.035,
        0.162,
        side * 0.268,
        0.015,
        0.028,
        0.006,
        0,
        side * 0.32,
      );
    }
    panel(hardware, alloy, 0.367, 0.202, side * 0.15, 0.006, 0.032, 0.111);
    panel(lamps, white, 0.371, 0.202, side * 0.15, 0.004, 0.016, 0.072);
    panel(hardware, graphite, 0.24, 0.248, side * 0.162, 0.082, 0.012, 0.062);
    panel(lamps, 0x53e6ff, 0.24, 0.255, side * 0.162, 0.06, 0.005, 0.022);
  }
  panel(hardware, lens, 0.37, 0.202, 0, 0.009, 0.038, 0.092);
  panel(hardware, alloy, 0.375, 0.202, 0, 0.003, 0.023, 0.025);
  panel(hardware, 0x09385c, 0.378, 0.202, 0, 0.004, 0.017, 0.018);
  panel(hardware, rubber, -0.063, 0.251, 0, 0.48, 0.022, 0.425);
  panel(hardware, graphite, -0.063, 0.263, 0, 0.43, 0.012, 0.389);

  // Layered scanner. The illuminated crown is visible even from directly above.
  const disc = (
    parts: Parts,
    paint: number,
    y: number,
    radius: number,
    height: number,
  ) =>
    mount(
      parts,
      new THREE.CylinderGeometry(radius, radius, height, 16),
      paint,
      0.243,
      y,
      0,
    );
  disc(hardware, graphite, 0.252, 0.077, 0.018);
  disc(shell, amber, 0.264, 0.068, 0.009);
  disc(hardware, lens, 0.282, 0.059, 0.028);
  disc(indicators, white, 0.299, 0.064, 0.013);
  disc(hardware, graphite, 0.306, 0.046, 0.006);
  // A shape cue for protective stops and faults survives loss of color.
  panel(alert, white, 0.253, 0.312, 0, 0.039, 0.005, 0.012);
  panel(alert, white, 0.223, 0.312, 0, 0.011, 0.005, 0.012);

  // Reusable ribbed tote with locking lip, handholds and a printed routing label.
  panel(cargo, 0x425c74, -0.063, 0.366, 0, 0.423, 0.178, 0.372, 0.019);
  panel(cargo, 0x253a4b, -0.063, 0.446, 0, 0.447, 0.024, 0.397, 0.009);
  panel(cargo, 0x839bac, -0.063, 0.466, 0, 0.449, 0.023, 0.401, 0.01);
  panel(cargo, 0x59748b, -0.063, 0.478, 0, 0.397, 0.005, 0.348);
  for (const side of [-1, 1]) {
    for (const x of [-0.225, -0.16, 0.034, 0.099]) {
      panel(cargo, 0x698396, x, 0.363, side * 0.187, 0.014, 0.145, 0.01);
    }
    panel(cargo, rubber, -0.063, 0.399, side * 0.187, 0.106, 0.028, 0.009);
    panel(cargo, amber, -0.063, 0.457, side * 0.2, 0.074, 0.036, 0.008);
    panel(cargo, amber, -0.063 + side * 0.134, 0.482, 0, 0.017, 0.006, 0.365);
  }
  panel(cargo, enamel, -0.069, 0.482, -0.057, 0.137, 0.003, 0.106);
  for (let i = 0; i < 8; i++) {
    panel(
      cargo,
      rubber,
      -0.118 + i * 0.013,
      0.484,
      -0.065,
      i % 3 ? 0.005 : 0.009,
      0.002,
      0.056,
    );
  }

  return { shell, hardware, lamps, indicators, alert, cargo };
}

function contactShadow() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = Math.abs((x + 0.5) / size - 0.5) * 2;
      const v = Math.abs((y + 0.5) / size - 0.5) * 2;
      const d = Math.hypot(Math.max(0, u - 0.48), Math.max(0, v - 0.4));
      const alpha = 1 - THREE.MathUtils.smoothstep(d, 0.05, 0.51);
      const spill =
        x > size / 2
          ? Math.exp(-(((u - 0.8) / 0.095) ** 2 + ((v - 0.36) / 0.21) ** 2))
          : 0;
      pixels.set(
        [
          5 + spill * 60,
          16 + spill * 186,
          25 + spill * 223,
          Math.round(193 * alpha),
        ],
        (y * size + x) * 4,
      );
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
}

export function createVehicles(capacity: number, resolutionMeters: number) {
  const group = new THREE.Group();
  group.name = "AMR fleet";
  const parts = vehicleParts();
  const batches: THREE.InstancedMesh[] = [];
  function batch(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ) {
    const mesh = new THREE.InstancedMesh(
      geometry,
      material,
      Math.max(1, capacity),
    );
    mesh.name = name;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Vehicles can move across the whole site between telemetry frames.
    mesh.frustumCulled = false;
    mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
    batches.push(mesh);
    group.add(mesh);
    return mesh;
  }

  const painted = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.27,
    metalness: 0.24,
  });
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.55,
  });
  const light = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const pickTarget = batch(
    "Drive housings",
    mergeGeometries(parts.shell),
    painted,
  );
  const hardware = batch(
    "Drive and scanner",
    mergeGeometries(parts.hardware),
    metal,
  );
  const lamps = batch("Running lights", mergeGeometries(parts.lamps), light);
  const indicators = batch(
    "Safety indicators",
    mergeGeometries(parts.indicators),
    light,
  );
  const alert = batch("Stop symbols", mergeGeometries(parts.alert), light);
  const cargo = batch("Loaded totes", mergeGeometries(parts.cargo), painted);
  const shadow = batch(
    "Ground contact",
    new THREE.PlaneGeometry(0.99, 0.79)
      .rotateX(-Math.PI / 2)
      .translate(0, 0.008, 0),
    contactShadow(),
  );
  pickTarget.castShadow = cargo.castShadow = true;

  const transform = new THREE.Matrix4();
  const scale = new THREE.Vector3().setScalar(resolutionMeters);
  const white = new THREE.Color(0xffffff);
  const muted = new THREE.Color(0xa7b4be);
  const status = new THREE.Color();
  for (const mesh of [pickTarget, lamps, indicators, cargo]) {
    mesh.setColorAt(0, white);
    mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
  }

  type DisplayPose = Omit<VehiclePose, "robot"> & {
    robot: Pick<
      Robot,
      "connectivity" | "operationalState" | "safety" | "stationState"
    >;
  };

  function update(poses: readonly DisplayPose[]) {
    const count = Math.min(poses.length, capacity);
    let loaded = 0;
    let stopped = 0;
    for (let i = 0; i < count; i++) {
      const { x, z, yaw, robot, stale, selected } = poses[i];
      transform.makeRotationY(yaw).scale(scale).setPosition(x, 0, z);
      const offline = stale || robot.connectivity !== "CONNECTED";
      const tint = offline ? muted : white;
      pickTarget.setMatrixAt(i, transform);
      pickTarget.setColorAt(i, tint);
      hardware.setMatrixAt(i, transform);
      lamps.setMatrixAt(i, transform);
      lamps.setColorAt(i, tint);
      shadow.setMatrixAt(i, transform);
      indicators.setMatrixAt(i, transform);

      const critical =
        robot.safety === "EMERGENCY_STOP" || robot.safety === "FAULT";
      const blocked =
        robot.safety === "CONTROLLED_STOP" || robot.safety === "REJECT";
      if (critical || blocked) {
        status.setHex(critical ? 0xff3025 : 0xff751b);
        alert.setMatrixAt(stopped++, transform);
      } else if (offline || robot.operationalState === "UNKNOWN") {
        status.setHex(0x8695a5);
      } else if (
        robot.safety === "WAIT" ||
        robot.operationalState === "HELD" ||
        robot.operationalState === "STOPPED"
      ) {
        status.setHex(0xffbf29);
      } else if (robot.operationalState === "CHARGING") {
        status.setHex(0x45f4a9);
      } else {
        status.setHex(selected ? 0xaefaff : 0x10d9ff);
      }
      indicators.setColorAt(i, status);
      if (robot.stationState?.loaded) {
        cargo.setMatrixAt(loaded, transform);
        cargo.setColorAt(loaded++, tint);
      }
    }
    for (const mesh of batches) {
      mesh.count = mesh === cargo ? loaded : mesh === alert ? stopped : count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      // Raycasting computes fresh aggregate bounds lazily on the next pick.
      mesh.boundingSphere = null;
      mesh.boundingBox = null;
    }
  }

  return { group, update, pickTarget };
}
