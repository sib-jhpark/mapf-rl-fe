import { restingStacker, transferDeck } from "./centerEquipment.ts";
import { isFulfillmentFrame } from "./fulfillmentDemo.ts";
import { fulfillmentCells, starts } from "../../domain/map/fulfillment.ts";
import { maxTrainingRobots } from "../../contracts/adapters/localTraining.ts";
import * as THREE from "three/webgpu";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "../map/three/coordinates.ts";
import { labYaw, type trainingBounds } from "../map/geometry.ts";

type Bounds = ReturnType<typeof trainingBounds>;
type Parts = THREE.BufferGeometry[];
const signs = [-1, 1];
const navy = 0x1d2c3e,
  cobalt = 0x1458a0,
  steel = 0xc2cfda,
  orange = 0xff7217;
const black = 0x121d29,
  amber = 0xffbb24,
  white = 0xf6f9f7;
const deck = 0.36;
const liftTravel = 0.11;

// All solids are baked once in local coordinates. Entry is along X, with the
// centre 670 mm clear between the feet or swivel wheels underneath each load.
function add(
  parts: Parts,
  source: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const g = source.index ? source.toNonIndexed() : source;
  if (g !== source) source.dispose();
  const rgb = new THREE.Color(color);
  const colors = new Float32Array(3 * g.getAttribute("position").count);
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  parts.push(g.translate(x, y, z));
}

function box(
  parts: Parts,
  color: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  radius = 0,
) {
  const geometry = radius
    ? new RoundedBoxGeometry(w, h, d, 1, radius)
    : new THREE.BoxGeometry(w, h, d);
  add(parts, geometry, color, x, y, z);
}

type Point = [number, number, number];
function tube(
  parts: Parts,
  color: number,
  a: Point,
  b: Point,
  r: number,
  segments = 8,
) {
  const delta = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(r, r, delta.length(), segments);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.normalize(),
    ),
  );
  add(parts, g, color, (b[0] + a[0]) / 2, (b[1] + a[1]) / 2, (b[2] + a[2]) / 2);
}

function labelTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f7f0e7";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#b39977";
  ctx.fillRect(108, 0, 40, 256);
  ctx.fillStyle = "#6f5540";
  ctx.fillRect(126, 0, 3, 256);
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#846e5d";
  ctx.strokeRect(0, 0, 256, 256);
  ctx.fillStyle = "#fff";
  ctx.fillRect(14, 18, 86, 77);
  ctx.fillStyle = "#2d2723";
  ctx.fillRect(21, 26, 39, 8);
  ctx.fillRect(21, 40, 67, 6);
  for (let x = 21; x < 91; x += 3) ctx.fillRect(x, 54, x % 5 < 3 ? 1 : 2, 30);
  ctx.font = "bold 30px sans-serif";
  ctx.fillText("↑↑", 192, 226);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function trolley() {
  const frame: Parts = [],
    bins: Parts = [];
  box(frame, steel, 0, deck + 0.019, 0, 0.902, 0.038, 0.827, 0.012);
  box(frame, navy, 0, 0.402, 0, 0.846, 0.009, 0.783);
  for (const side of signs) {
    const z = side * 0.38;
    for (const end of signs) {
      const x = end * 0.354;
      // Swivel knuckle, twin fork cheeks, rubber tyre and through-axle.
      tube(frame, black, [x, 0.055, z - 0.02], [x, 0.055, z + 0.02], 0.055, 12);
      tube(frame, steel, [x, 0.055, z - 0.039], [x, 0.055, z + 0.039], 0.022);
      for (const fork of signs)
        box(frame, 0x99acbb, x, 0.086, z + fork * 0.026, 0.038, 0.08, 0.009);
      tube(frame, navy, [x, 0.12, z], [x, 0.144, z], 0.042);
      tube(frame, steel, [x, 0.144, z], [x, deck, z], 0.024);
      tube(frame, amber, [x, 0.186, z], [x, 0.224, z], 0.028);
      box(frame, black, x, 0.341, z, 0.089, 0.038, 0.076);
    }
    // Brushed end handles, with black hand grips.
    const x = side * 0.418;
    for (const sign of signs) {
      const p = 0.368 * sign;
      tube(frame, steel, [x, 0.384, p], [x, 1.087, p], 0.018);
      add(frame, new THREE.SphereGeometry(0.019, 8, 5), steel, x, 1.087, p);
      tube(frame, steel, [x, 0.581, 0], [x, 0.669, p], 0.009);
    }
    tube(frame, steel, [x, 1.087, -0.367], [x, 1.087, 0.367], 0.018);
    tube(frame, navy, [x, 1.087, -0.238], [x, 1.087, 0.238], 0.024);
    for (const y of [0.546, 0.84])
      tube(frame, steel, [-0.412, y, z], [0.412, y, z], 0.012);
  }

  for (const y of [0.407, 0.676]) {
    const blue = y < 0.5 ? 0x164892 : 0x206acc;
    box(bins, blue, 0, y + 0.125, 0, 0.74, 0.249, 0.642, 0.016);
    box(bins, 0x0e3269, 0, y + 0.232, 0, 0.766, 0.029, 0.661);
    box(bins, 0x438ceb, 0, y + 0.258, 0, 0.774, 0.022, 0.675, 0.009);
    for (const side of signs) {
      const z = side * 0.322;
      box(bins, 0x0c274e, 0, y + 0.177, z, 0.19, 0.042, 0.009);
      box(bins, white, 0.214, y + 0.117, z, 0.119, 0.073, 0.012);
      box(bins, navy, 0.214, y + 0.123, z * 1.02, 0.077, 0.019, 0.005);
      for (const x of [-0.298, -0.116, 0.116, 0.298])
        box(bins, 0x3480d9, x, y + 0.125, z, 0.014, 0.212, 0.023);
      box(bins, navy, side * 0.371, y + 0.175, 0, 0.013, 0.052, 0.188);
    }
  }
  for (const z of [-0.265, -0.19, 0.19, 0.265])
    box(bins, cobalt, 0, 0.949, z, 0.689, 0.009, 0.014);
  box(bins, amber, 0, 0.96, 0, 0.043, 0.012, 0.692);
  for (const sign of signs)
    box(bins, navy, 0, 0.949, sign * 0.337, 0.116, 0.035, 0.028);
  return { frame, bins };
}

function underframe(rack: boolean) {
  const frame: Parts = [];
  const rail = rack ? cobalt : navy;
  box(frame, rail, 0, deck + 0.02, 0, 0.893, 0.04, 0.806, 0.008);
  for (const side of signs)
    for (const end of signs) {
      const x = end * 0.389,
        z = side * 0.38;
      box(frame, black, x, 0.012, z, 0.104, 0.024, 0.09);
      box(frame, rail, x, 0.192, z, 0.058, 0.336, 0.064);
      box(frame, amber, x, 0.099, z, 0.071, 0.146, 0.078);
      box(frame, navy, x, 0.105, z, 0.074, 0.04, 0.081);
      box(frame, 0x758b9e, x, 0.33, z, 0.079, 0.06, 0.077);
    }
  return frame;
}

function mobileRack() {
  const frame = underframe(true),
    cartons: Parts = [];
  for (const side of signs) {
    const x = side * 0.418;
    for (const sign of signs) {
      const z = sign * 0.381;
      box(frame, cobalt, x, 0.852, z, 0.046, 0.942, 0.05);
      box(frame, 0x083569, x + side * 0.022, 0.852, z, 0.006, 0.887, 0.022);
      box(frame, cobalt, x, 1.326, z, 0.064, 0.03, 0.064);
      tube(frame, 0x8fa9be, [x, 0.441, z], [x, 1.282, -z], 0.011);
    }
    box(frame, orange, x, 1.294, 0, 0.044, 0.048, 0.752);
    box(frame, orange, 0, 1.294, side * 0.38, 0.832, 0.048, 0.047);
  }
  for (let i = 0; i < 3; i++) {
    const y = 0.379 + i * 0.305;
    if (i > 0) box(frame, 0x647789, 0, y + 0.006, 0, 0.84, 0.029, 0.755);
    for (const side of signs) {
      const z = 0.39 * side;
      box(frame, orange, 0, y + 0.007, z, 0.801, 0.052, 0.041);
      box(
        frame,
        white,
        -0.208,
        y + 0.007,
        z + side * 0.021,
        0.168,
        0.036,
        0.004,
      );
      box(
        frame,
        navy,
        -0.228,
        y + 0.007,
        z + side * 0.024,
        0.093,
        0.014,
        0.004,
      );
    }
    for (const end of signs) {
      const height = end === 1 ? 0.253 : 0.218;
      const color = i === 2 ? 0xfff2c8 : i === 0 ? 0xb78e6d : 0xe1b38d;
      box(
        cartons,
        color,
        end * 0.188,
        y + 0.021 + height * 0.5,
        0,
        0.355,
        height,
        0.638,
      );
    }
  }
  return { frame, cartons };
}

function pallet() {
  const frame = underframe(false),
    timber: Parts = [],
    cartons: Parts = [];
  for (const z of [-0.299, 0, 0.299]) {
    box(timber, 0xba8150, 0, 0.409, z, 0.861, 0.018, 0.105);
    for (const x of [-0.35, 0, 0.35])
      box(timber, 0xb57c46, x, 0.446, z, 0.132, 0.059, 0.092);
  }
  for (let i = -3; i <= 3; i++) {
    box(
      timber,
      i % 2 ? 0xe3ad68 : 0xc99558,
      0,
      0.485,
      i * 0.112,
      0.871,
      0.02,
      0.098,
    );
  }
  // Light and dark kraft cases with two strapped layers, raised on a detachable cradle.
  for (const sign of signs)
    for (const end of signs)
      for (let layer = 0; layer < 2; layer++) {
        box(
          cartons,
          sign === end ? 0xd4a574 : 0xeabe87,
          sign * 0.19,
          0.607 + layer * 0.227,
          end * 0.165,
          0.372,
          0.224,
          0.321,
        );
      }
  for (const sign of signs) {
    const x = sign * 0.267;
    box(frame, black, x, 0.951, 0, 0.035, 0.009, 0.673);
    box(frame, steel, x, 0.959, 0.053, 0.044, 0.012, 0.072);
    for (const side of signs)
      box(frame, black, x, 0.718, side * 0.332, 0.035, 0.47, 0.012);
    box(frame, 0x324354, sign * 0.382, 0.717, 0, 0.012, 0.46, 0.035);
    box(frame, orange, 0, 0.377, sign * 0.402, 0.478, 0.022, 0.008);
  }
  box(frame, 0x324354, 0, 0.963, 0, 0.77, 0.009, 0.035);
  return { frame, timber, cartons };
}

// At the centre's full-map scale the casters, labels and fasteners are
// subpixel. Keep the distinctive load outlines, colours and floor contacts.
function distantLoads() {
  const cart: Parts = [],
    rack: Parts = [],
    pallet: Parts = [];
  for (const parts of [cart, rack, pallet]) {
    box(parts, parts === cart ? steel : navy, 0, 0.38, 0, 0.89, 0.04, 0.82);
    for (const x of signs)
      for (const z of signs)
        box(parts, navy, x * 0.37, 0.18, z * 0.38, 0.07, 0.36, 0.06);
  }
  for (const side of signs) {
    box(cart, steel, side * 0.418, 1.087, 0, 0.04, 0.04, 0.77);
    for (const end of signs) {
      box(cart, steel, side * 0.418, 0.74, end * 0.37, 0.034, 0.7, 0.034);
      box(rack, cobalt, side * 0.418, 0.85, end * 0.38, 0.05, 0.94, 0.05);
    }
    box(pallet, black, side * 0.267, 0.953, 0, 0.035, 0.012, 0.673);
  }
  box(cart, 0x206acc, 0, 0.675, 0, 0.76, 0.54, 0.66);
  box(cart, amber, 0, 0.954, 0, 0.043, 0.014, 0.69);
  for (let i = 0; i < 3; i++) {
    box(rack, orange, 0, 0.39 + i * 0.305, 0, 0.84, 0.05, 0.81);
    box(
      rack,
      i === 2 ? 0xfff2c8 : 0xe1b38d,
      0,
      0.53 + i * 0.305,
      0,
      0.74,
      0.23,
      0.72,
    );
  }
  box(pallet, 0xc99558, 0, 0.448, 0, 0.87, 0.096, 0.77);
  box(pallet, 0xeabe87, 0, 0.72, 0, 0.76, 0.45, 0.65);
  return [cart, rack, pallet];
}

function liftPlate() {
  const plate: Parts = [],
    pistons: Parts = [];
  // Plate local origin is its upper gripping face. Pistons stretch only along Y.
  box(plate, black, 0, -0.01, 0, 0.56, 0.016, 0.36, 0.006);
  for (const side of signs) {
    box(plate, 0x343d47, 0, -0.001, side * 0.113, 0.466, 0.002, 0.038);
    box(plate, amber, 0, -0.011, side * 0.179, 0.351, 0.006, 0.001);
    box(plate, navy, side * 0.211, -0.001, 0, 0.02, 0.002, 0.13);
    for (const end of signs) {
      const x = side * 0.183,
        z = end * 0.123;
      tube(pistons, steel, [x, 0, z], [x, 1, z], 0.024, 8);
      tube(pistons, navy, [x, 0, z], [x, 0.52, z], 0.033, 8);
      tube(pistons, amber, [x, 0.48, z], [x, 0.58, z], 0.035, 8);
    }
  }
  return { plate, pistons };
}

// The sun shadow pass is cached for the warehouse. Stamp foot contact and
// diffuse occlusion separately so moving racks never bake into the floor.
function contactMap(grounded: boolean) {
  const pixels = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < 128 * 128; i++) {
    const x = Math.abs(((i % 128) - 63.5) * 0.01),
      z = Math.abs(((i >> 7) - 63.5) * 0.01);
    const foot = Math.hypot(x - 0.371, z - 0.38);
    const falloff = Math.hypot(Math.max(0, x - 0.305), Math.max(0, z - 0.28));
    pixels[i * 4 + 3] = Math.round(
      (grounded ? 56 : 84) *
        (1 -
          THREE.MathUtils.smoothstep(falloff, 0.035, grounded ? 0.35 : 0.28)) +
        (grounded ? 78 : 0) * (1 - THREE.MathUtils.smoothstep(foot, 0, 0.124)),
    );
  }
  const map = new THREE.DataTexture(pixels, 128, 128);
  map.needsUpdate = true;
  map.magFilter = THREE.LinearFilter;
  return map;
}

// One rig per load type. Each material uses a single draw across carriers.
function buildCargo(group: THREE.Group) {
  function batch(name: string, parts: Parts, material: THREE.Material) {
    const mesh = new THREE.InstancedMesh(
      mergeGeometries(parts),
      material,
      maxTrainingRobots,
    );
    for (const part of parts) part.dispose();
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.49,
    roughness: 0.36,
  });
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.14,
    roughness: 0.44,
  });
  const timber = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  const paper = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    map: labelTexture(),
  });
  const cart = trolley(),
    rack = mobileRack(),
    palletLoad = pallet(),
    jack = liftPlate();
  const loads = [
    [
      batch("Swivel trolley", cart.frame, metal),
      batch("Blue delivery totes", cart.bins, paint),
    ],
    [
      batch("Mobile shelving", rack.frame, paint),
      batch("Shelf cases", rack.cartons, paper),
    ],
    [
      batch("Cradle and webbing", palletLoad.frame, metal),
      batch("Wooden pallet", palletLoad.timber, timber),
      batch("Pallet cases", palletLoad.cartons, paper),
    ],
  ];
  const distant = distantLoads().map((parts, i) =>
    batch(
      ["Distant trolley", "Distant rack", "Distant pallet"][i],
      parts,
      paint,
    ),
  );
  const deck = batch("AGV roller deck", [transferDeck()], metal);
  const stacker = batch("High-bay mast", restingStacker(), metal);
  const plate = batch("Lift plate", jack.plate, metal);
  const pistons = batch("Telescoping lift", jack.pistons, metal);
  const shadows = batch(
    "Load contact",
    [new THREE.PlaneGeometry(1.28, 1.28).rotateX(-Math.PI / 2)],
    new THREE.MeshBasicMaterial({
      map: contactMap(true),
      transparent: true,
      depthWrite: false,
    }),
  );
  // Project the moving load toward the floor, in the same direction as
  // the cached sun. The shadow follows the lift, even while turning.
  const cast = batch(
    "Diffuse load shadows",
    [new THREE.PlaneGeometry(1.28, 1.28).rotateX(-Math.PI / 2)],
    new THREE.MeshBasicMaterial({
      map: contactMap(false),
      transparent: true,
      depthWrite: false,
    }),
  );
  const batches = [
    ...loads.flat(),
    ...distant,
    deck,
    stacker,
    plate,
    pistons,
    shadows,
    cast,
  ];
  const envelope = new THREE.Sphere(new THREE.Vector3(), 1.65);
  const rise = new Float32Array(plate.instanceMatrix.count);
  const pose = new THREE.Matrix4();
  const length = new THREE.Vector3(1, 1, 1);
  return (
    frame: TrainingFrame,
    map: Bounds,
    frustum: THREE.Frustum,
    eye?: THREE.Vector3,
  ) => {
    rise.fill(0);
    for (const mesh of batches) mesh.count = 0;
    for (const [kind, x, y, yaw, lift, owner, extension] of frame.cargo ?? []) {
      const p = scenePosition(map, { x, y });
      if (owner >= 0) rise[owner] = 0.045 * extension + liftTravel * lift;
      envelope.center.set(p.x, 0.55, p.z);
      if (!frustum.intersectsSphere(envelope)) continue;
      pose.makeRotationY(yaw).setPosition(p.x, liftTravel * lift, p.z);
      const empty =
        isFulfillmentFrame(frame) &&
        (owner < 0 || frame.emptyCarriers.has(owner));
      if (!empty && eye && eye.distanceToSquared(envelope.center) > 16 * 16) {
        const mesh = distant[kind - 1];
        mesh.setMatrixAt(mesh.count++, pose);
      } else {
        const parts = loads[kind - 1];
        for (const mesh of parts) {
          if (empty && mesh === parts.at(-1)) continue;
          mesh.setMatrixAt(mesh.count++, pose);
        }
      }
      pose.setPosition(p.x, 0.007, p.z);
      shadows.setMatrixAt(shadows.count++, pose);
      const elevation = (kind === 2 ? 0.81 : 0.65) + liftTravel * lift;
      pose.setPosition(p.x + elevation * 0.42, 0.005, p.z - elevation * 0.36);
      cast.setMatrixAt(cast.count++, pose);
    }
    frame.robots.forEach((robot, i) => {
      // Only lift platforms accept these loads. Sorters carry individual cartons.
      const fc = frame.free === fulfillmentCells;
      if (!robot.robotModel && !fc && i >= 24) return;
      const { x, z } = scenePosition(map, robot);
      envelope.center.set(x, 0.3, z);
      if (!frustum.intersectsSphere(envelope)) return;
      pose.makeRotationY(robot.yawRadians ?? labYaw(robot.heading));
      const model = robot.robotModel ?? (fc ? starts[i].type : undefined);
      if (model === "stacker") {
        stacker.setMatrixAt(stacker.count++, pose.setPosition(x, 0, z));
        return;
      }
      if (model === "G" || model === "roller") {
        deck.setMatrixAt(deck.count++, pose.setPosition(x, 0, z));
        return;
      }
      const top = 0.315 + rise[i];
      pose.setPosition(x, top, z);
      plate.setMatrixAt(plate.count++, pose);
      if (rise[i] > 0) {
        length.y = top - 0.018 - 0.294;
        pose.scale(length).setPosition(x, 0.294, z);
        pistons.setMatrixAt(pistons.count++, pose);
      }
    });
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

export function createCargo() {
  const group = new THREE.Group();
  group.name = "Preview load handling";
  let render: ReturnType<typeof buildCargo> | undefined;
  function update(
    frame: TrainingFrame,
    map: Bounds,
    frustum: THREE.Frustum,
    eye?: THREE.Vector3,
  ) {
    group.visible =
      !!frame.robotIds ||
      frame.free === fulfillmentCells ||
      !!frame.cargo?.length;
    if (!group.visible) return;
    render ??= buildCargo(group);
    render(frame, map, frustum, eye);
  }
  return { group, update };
}
