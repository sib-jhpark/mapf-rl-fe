import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { StationPose } from "../../contracts/adapters/localTraining.ts";

const steel = 0x92a8b8,
  white = 0xe8edef,
  navy = 0x393b38,
  black = 0x14202a;
const blue = 0x555952,
  yellow = 0xffb521,
  orange = 0xd96b25;

// Bake fittings into a single indexed geometry per moving assembly or finish.
export class Parts {
  private pieces: THREE.BufferGeometry[] = [];

  private add(
    g: THREE.BufferGeometry,
    hex: number,
    x: number,
    y: number,
    z: number,
  ) {
    const color = new THREE.Color(hex);
    const rgb = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    this.pieces.push(g.translate(x, y, z));
  }

  box(
    hex: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    tilt = 0,
  ) {
    this.add(
      new THREE.BoxGeometry(width, height, depth).rotateZ(tilt),
      hex,
      x,
      y,
      z,
    );
  }

  drum(
    hex: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    horizontal = false,
    bottom = radius,
  ) {
    const g = new THREE.CylinderGeometry(radius, bottom, height, 12);
    if (horizontal) g.rotateZ(Math.PI / 2);
    this.add(g, hex, x, y, z);
  }

  finish() {
    const result = mergeGeometries(this.pieces);
    this.pieces.forEach((piece) => piece.dispose());
    return result;
  }
}

// Metres. X/Z centred, Y=0 at the carton base. Use this same mesh on board the AMR.
export function cartonGeometry(detailed = true): THREE.BufferGeometry {
  const c = new Parts();
  c.box(0xc98f56, 0, 0.119, 0, 0.455, 0.238, 0.296);
  c.box(0xe3ba82, 0, 0.2385, 0, 0.458, 0.001, 0.052);
  if (!detailed) return c.finish();
  c.box(0x95663e, 0, 0.2393, 0, 0.458, 0.0006, 0.002);
  for (const sign of [-1, 1]) {
    const x = sign * 0.154;
    c.box(0xc09966, sign * 0.2285, 0.191, 0, 0.003, 0.094, 0.052);
    c.box(navy, x, 0.239, 0, 0.012, 0.002, 0.3);
    for (const edge of [-1, 1])
      c.box(navy, x, 0.119, edge * 0.149, 0.012, 0.238, 0.002);
    c.box(0xfaf7ed, -0.055, 0.15, sign * 0.149, 0.132, 0.094, 0.001);
    for (let i = 0; i < 13; i++)
      c.box(
        black,
        -0.103 + i * 0.008,
        0.149,
        sign * 0.1497,
        i % 3 === 0 ? 0.005 : 0.0025,
        0.048,
        0.0006,
      );
  }
  c.box(0xfffbef, 0.067, 0.2388, -0.084, 0.117, 0.0016, 0.079);
  c.box(navy, 0.042, 0.2398, -0.104, 0.051, 0.0004, 0.009);
  for (let i = 0; i < 11; i++)
    c.box(
      black,
      0.022 + i * 0.009,
      0.2398,
      -0.076,
      i % 3 === 0 ? 0.006 : 0.003,
      0.0004,
      0.032,
    );
  return c.finish();
}

// Local +Z runs from the AMR stop toward the outside of the floor. All
// uprights stand beyond Z=0.6. The crosshead projects over the moving lane.
function station() {
  const frame = new Parts(),
    rollers = new Parts(),
    lights = new Parts();
  // Outer platform starts beyond the floor's 225 mm steel perimeter lip.
  frame.box(navy, 0, -0.103, 1.9375, 1.105, 0.21, 0.425);
  frame.box(steel, 0, 0.009, 1.9375, 1.116, 0.014, 0.425);
  frame.box(black, 0, 0.217, 1.385, 0.603, 0.044, 1.53);
  for (let i = 0; i < 20; i++) {
    // Roller crown is at 0.315 m, matching the simulated transfer surface.
    const z = 0.663 + i * 0.076;
    rollers.drum(i % 3 ? 0xb6c4ce : steel, 0, 0.283, z, 0.032, 0.556, true);
    rollers.drum(navy, 0, 0.283, z, 0.012, 0.665, true);
  }
  for (const s of [-1, 1]) {
    const x = 0.307 * s;
    for (const z of [0.709, 1.375, 1.976]) {
      const floorY = z > 1.725 ? 0.016 : 0;
      frame.box(black, x, floorY + 0.018, z, 0.139, 0.036, 0.126);
      frame.box(blue, x, 0.132, z, 0.065, 0.198, 0.065);
    }
    frame.box(navy, x, 0.263, 1.385, 0.055, 0.128, 1.53);
    frame.box(yellow, x, 0.349, 1.054, 0.055, 0.044, 0.85);
    for (let i = 0; i < 4; i++) {
      frame.box(black, x, 0.286, 0.698 + 0.043 * i, 0.057, 0.078, 0.023);
    }
    frame.box(steel, x, 0.55, 1.82, 0.066, 0.457, 0.66);
    frame.box(navy, x, 0.535, 1.499, 0.082, 0.426, 0.036);
    for (let i = 0; i < 6; i++)
      frame.box(navy, s * 0.341, 0.573, 1.72 + i * 0.051, 0.005, 0.095, 0.024);
    // Anchored columns, cable slots, crash guards and overhead beam cap.
    const mast = s * 0.435;
    frame.box(navy, mast, 0.029, 1.317, 0.192, 0.058, 0.246);
    frame.box(blue, mast, 1.113, 1.317, 0.109, 2.158, 0.136);
    frame.box(steel, mast, 1.187, 1.247, 0.062, 1.845, 0.009);
    frame.box(navy, mast, 1.185, 1.239, 0.019, 1.865, 0.01);
    frame.box(yellow, mast, 0.312, 1.317, 0.139, 0.514, 0.158);
    for (let i = 0; i < 3; i++)
      frame.box(black, mast, 0.44 - i * 0.094, 1.317, 0.141, 0.036, 0.16);
    frame.box(steel, mast, 2.099, 1.317, 0.142, 0.19, 0.176);
    for (const k of [-1, 1])
      frame.drum(steel, mast + k * 0.06, 0.061, 1.227, 0.012, 0.014);
    // Reflective warning tape across the stationary bridge.
    frame.box(yellow, s * 0.271, 2.113, 1.239, 0.245, 0.079, 0.008);
    for (let i = 0; i < 4; i++)
      frame.box(
        black,
        s * (0.192 + i * 0.052),
        2.113,
        1.232,
        0.022,
        0.081,
        0.009,
        s * 0.42,
      );
    // Rail and guide slot for the carriage.
    frame.box(steel, s * 0.085, 2.149, 0.67, 0.028, 0.057, 1.823);
    frame.box(navy, s * 0.1, 2.15, 0.67, 0.008, 0.018, 1.784);
  }
  // Opaque transfer tunnel is open on the roller side.
  frame.box(black, 0, 0.506, 2.13, 0.6, 0.414, 0.04);
  frame.box(white, 0, 0.757, 1.819, 0.731, 0.09, 0.662);
  frame.box(navy, 0, 0.697, 1.502, 0.679, 0.067, 0.062);
  lights.box(0xffffff, 0, 0.698, 1.468, 0.542, 0.023, 0.012);
  for (let i = -3; i <= 3; i++)
    frame.box(steel, i * 0.079, 0.805, 1.836, 0.034, 0.009, 0.362);
  frame.drum(black, 0.285, 0.869, 1.606, 0.025, 0.132);
  lights.drum(0xffffff, 0.285, 0.971, 1.606, 0.042, 0.094);
  frame.drum(navy, 0.285, 1.026, 1.606, 0.044, 0.018);
  frame.box(blue, 0, 2.108, 1.317, 0.901, 0.147, 0.152);
  frame.box(navy, 0, 2.161, 0.67, 0.164, 0.143, 1.844);
  frame.box(white, 0, 2.236, 0.67, 0.196, 0.031, 1.841);
  frame.box(yellow, 0, 2.167, -0.254, 0.206, 0.167, 0.045);
  lights.box(0xffffff, 0, 2.168, -0.28, 0.137, 0.038, 0.013);
  // Servo motor with ribbed heat sink at the outer end.
  frame.box(steel, 0, 2.16, 1.683, 0.186, 0.191, 0.245);
  for (let i = 0; i < 6; i++)
    frame.box(black, 0, 2.16, 1.597 + i * 0.034, 0.2, 0.2, 0.012);
  return {
    frame: frame.finish(),
    rollers: rollers.finish(),
    lights: lights.finish(),
  };
}

function transferHead() {
  const carriage = new Parts(),
    head = new Parts(),
    light = new Parts();
  carriage.box(navy, 0, 2.056, 0, 0.308, 0.097, 0.259);
  carriage.box(orange, 0, 2.01, 0, 0.22, 0.064, 0.171);
  for (const s of [-1, 1]) {
    carriage.box(white, 0.145 * s, 2.144, 0, 0.067, 0.186, 0.257);
    carriage.box(blue, 0.181 * s, 2.147, 0, 0.015, 0.118, 0.194);
    for (const k of [-1, 1])
      carriage.drum(steel, 0.194 * s, 2.146, 0.062 * k, 0.023, 0.017, true);
  }
  // Four rubber suction skirts terminate exactly at the head's local Y=0.
  head.box(navy, 0, 0.102, 0, 0.341, 0.035, 0.091);
  head.box(orange, 0, 0.136, 0, 0.181, 0.039, 0.129);
  head.box(steel, 0, 0.166, 0, 0.091, 0.027, 0.082);
  for (const s of [-1, 1]) {
    const x = 0.116 * s;
    head.box(steel, x, 0.074, 0, 0.061, 0.028, 0.22);
    for (const k of [-1, 1]) {
      const z = 0.081 * k;
      head.drum(black, x, 0.011, z, 0.018, 0.022, false, 0.033);
      head.drum(steel, x, 0.036, z, 0.011, 0.036);
      head.drum(blue, x, 0.057, z, 0.023, 0.02);
    }
    light.box(0xffffff, 0, 0.136, 0.066 * s, 0.102, 0.016, 0.005);
  }
  return {
    head: head.finish(),
    carriage: carriage.finish(),
    light: light.finish(),
  };
}

export function createConveyors() {
  const group = new THREE.Group(),
    fixed = new THREE.Group();
  group.name = "Carton transfer stations";
  const gantry = station(),
    tool = transferHead();
  const painted = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.3,
  });
  const alloy = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.27,
    metalness: 0.68,
  });
  const lamps = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const paper = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.87,
  });

  function batch(
    name: string,
    g: THREE.BufferGeometry,
    material: THREE.Material,
    dynamic = true,
  ) {
    const mesh = new THREE.InstancedMesh(g, material, 8);
    mesh.name = name;
    // The cached depth pass must not freeze a moving gripper or carton
    // at whichever pose happened to be visible when the layout loaded.
    mesh.receiveShadow = material !== lamps;
    mesh.castShadow = !dynamic && material !== lamps;
    mesh.count = 0;
    if (dynamic) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
    }
    (dynamic ? group : fixed).add(mesh);
    return mesh;
  }

  const frame = batch("Station frames", gantry.frame, painted, false);
  const rollers = batch("Conveyor rollers", gantry.rollers, alloy, false);
  const status = batch("Port lights", gantry.lights, lamps, false);
  const carriage = batch("Linear carriages", tool.carriage, painted);
  const gripper = batch("Vacuum grippers", tool.head, painted);
  const vacuum = batch("Vacuum indicators", tool.light, lamps);
  const cartons = batch("Transfer cartons", cartonGeometry(), paper);
  const sleeve = new Parts(),
    ram = new Parts();
  sleeve.box(navy, 0, 0.5, 0, 0.096, 1, 0.088);
  sleeve.box(steel, 0, 0.5, 0, 0.098, 0.06, 0.092);
  ram.drum(0xd5e1eb, 0, 0.5, 0, 0.03, 1);
  const outer = batch("Outer lift sleeves", sleeve.finish(), painted);
  const inner = batch("Piston rods", ram.finish(), alloy);
  const moving = [carriage, gripper, vacuum, outer, inner, cartons];
  const matrix = new THREE.Matrix4(),
    tint = new THREE.Color();

  function update(poses: StationPose[]) {
    const count = poses.length;
    if (count > 8)
      throw new RangeError("Expected at most eight conveyor stations");
    // The station layout and role order are fixed for the whole scene.
    if (frame.count !== count) {
      for (let i = 0; i < count; i++) {
        const p = poses[i];
        matrix.makeRotationY(p.side < 0 ? Math.PI : 0).setPosition(p.x, 0, p.z);
        frame.setMatrixAt(i, matrix);
        rollers.setMatrixAt(i, matrix);
        status.setMatrixAt(i, matrix);
        status.setColorAt(i, tint.setHex(p.pick ? 0x39845b : 0xffc04c));
      }
      for (const mesh of [frame, rollers, status]) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.boundingSphere = null;
      }
      if (status.instanceColor) status.instanceColor.needsUpdate = true;
    }
    let occupied = 0;
    for (let i = 0; i < count; i++) {
      const p = poses[i];
      carriage.setMatrixAt(i, matrix.makeTranslation(p.x, 0, p.headZ));
      matrix.makeTranslation(p.x, p.headY, p.headZ);
      gripper.setMatrixAt(i, matrix);
      vacuum.setMatrixAt(i, matrix);
      vacuum.setColorAt(i, tint.setHex(p.vacuum ? 0x39845b : 0xffae32));
      // Two overlapping telescopic stages between the chuck and servo saddle.
      const base = p.headY + 0.17;
      const stroke = Math.max(0.005, 1.99 - base);
      outer.setMatrixAt(
        i,
        matrix
          .makeScale(1, stroke * 0.51, 1)
          .setPosition(p.x, base + stroke * 0.49, p.headZ),
      );
      inner.setMatrixAt(
        i,
        matrix.makeScale(1, stroke * 0.55, 1).setPosition(p.x, base, p.headZ),
      );
      if (p.boxZ !== null)
        cartons.setMatrixAt(
          occupied++,
          matrix.makeTranslation(p.x, p.boxY, p.boxZ),
        );
    }
    for (const mesh of moving) {
      mesh.count = mesh === cartons ? occupied : count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (vacuum.instanceColor) vacuum.instanceColor.needsUpdate = true;
  }
  return { group, fixed, update };
}
