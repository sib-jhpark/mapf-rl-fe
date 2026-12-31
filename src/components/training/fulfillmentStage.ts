import * as THREE from "three/webgpu";
import {
  W,
  H,
  groups,
  belts,
  blocks,
  chargers,
  desks,
  docks,
  islands,
  operatorY,
} from "../../domain/map/fulfillment.ts";
import { handPose } from "./fulfillmentDemo.ts";
import type { Batch } from "../map/warehouseStage.ts";
import { highBayHeight } from "./centerLayout.ts";

const blue = 0x4078a8,
  steelGrey = 0x42556a,
  silver = 0xb5c3d1,
  yellow = 0xf2b534,
  navy = 0x24374c;
const X = (x: number) => x + 0.5 - W / 2;
const Z = (y: number) => H / 2 - y - 0.5;

// These four figures stay in the dynamic layer so the full hall can be cached.
export function createOperators() {
  const group = new THREE.Group();
  const material = (color: number) => new THREE.MeshStandardMaterial({ color });
  const skin = material(0xce9066),
    helmet = material(yellow),
    clothes = material(navy);
  const vest = material(0xe97713),
    tape = material(0xffef9e),
    rubber = material(0x141d2c);
  const cube = new THREE.BoxGeometry();
  const limb = new THREE.CapsuleGeometry(0.078, 0.19, 4, 8);
  const updaters = desks.map(({ id, x }) => {
    const person = new THREE.Group(),
      torso = new THREE.Group();
    person.name = id + " operator";
    person.position.set(X(x), 0, Z(operatorY));
    group.add(person);
    person.add(torso);
    function part(
      parent: THREE.Group,
      geometry: THREE.BufferGeometry,
      material: THREE.Material,
      u = 0,
      y = 0,
      z = 0,
    ) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(u, y, z);
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    part(
      torso,
      new THREE.SphereGeometry(0.133, 16, 10),
      skin,
      0,
      0.71,
    ).scale.y = 1.2;
    part(
      torso,
      new THREE.SphereGeometry(0.165, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      helmet,
      0,
      0.77,
    );
    part(
      torso,
      new THREE.CylinderGeometry(0.18, 0.18, 0.026, 16),
      helmet,
      0,
      0.77,
      -0.025,
    );
    part(torso, cube, vest, 0, 0.3).scale.set(0.43, 0.56, 0.29);
    part(torso, cube, clothes).scale.set(0.39, 0.15, 0.26);
    part(torso, cube, tape, 0, 0.16).scale.set(0.44, 0.048, 0.296);
    // A link's two ends stay on the same joint positions as the next link.
    function link(x: number) {
      const mesh = part(person, limb, clothes, x);
      return (y: number, z: number, y2: number, z2: number) => {
        mesh.position.set(x, (y + y2) * 0.5, (z + z2) * 0.5);
        mesh.rotation.x = Math.atan2(z2 - z, y2 - y);
        mesh.scale.y = (Math.hypot(y2 - y, z2 - z) + 0.11) / 0.346;
      };
    }
    const limbs = [-1, 1].map((side) => {
      const u = side * 0.12,
        v = side * 0.263;
      part(torso, cube, tape, u, 0.38).scale.set(0.045, 0.38, 0.3);
      part(person, cube, rubber, u, 0.076, -0.07).scale.set(0.17, 0.15, 0.3);
      const hand = part(
        person,
        new THREE.SphereGeometry(0.072, 10, 8),
        skin,
        v,
      );
      const thigh = link(u),
        shin = link(u),
        upper = link(v),
        lower = link(v);
      return (reach: number) => {
        const hip = torso.position.y,
          angle = -torso.rotation.x;
        const knee = (hip + 0.1) / 2,
          forward = -Math.sqrt(Math.max(0, 0.4 ** 2 - (hip - knee) ** 2));
        shin(0.1, 0, knee, forward);
        thigh(knee, forward, hip, 0);
        const shoulderY = hip + 0.48 * Math.cos(angle),
          shoulderZ = -0.48 * Math.sin(angle);
        const hands = handPose(reach);
        const y = hands.height + 0.12,
          z = operatorY - hands.y;
        hand.position.set(v, y, z);
        const dy = y - shoulderY,
          dz = z - shoulderZ;
        const length = Math.hypot(dy, dz);
        const bend =
          Math.sqrt(Math.max(0, 0.346 ** 2 - length ** 2 / 4)) / length;
        const elbowY = shoulderY + dy / 2 + dz * bend,
          elbowZ = shoulderZ + dz / 2 - dy * bend;
        upper(shoulderY, shoulderZ, elbowY, elbowZ);
        lower(elbowY, elbowZ, y, z);
      };
    });
    return (reach: number) => {
      torso.position.y = 0.9 - 0.06 * reach;
      torso.rotation.x = -0.54 * reach;
      for (const pose of limbs) pose(reach);
    };
  });
  return {
    group,
    update: (reaches: number[]) =>
      updaters.forEach((update, i) => update(reaches[i])),
  };
}

export function fulfillmentFixtures(steel: Batch, wood: Batch, cartons: Batch) {
  // Rack interiors are closed. Batch exposed shelves and the top tier only.
  for (const { type, x, y, w } of groups) {
    const high = type === "P",
      height = high ? highBayHeight : 1.48;
    for (let i = 0; i < w; i++) {
      if (!high && i % 4 >= 2) continue;
      const u = X(x + i);
      if (high) {
        steel.box(steelGrey, u, height / 2, Z(y + 4.5), 0.99, height - 0.25, 8);
        for (const side of [-1, 1])
          steel.box(
            blue,
            u + side * 0.45,
            height - 0.06,
            Z(y + 4.5),
            0.08,
            0.13,
            10,
          );
      }
      for (let j = 0; j < 10; j++) {
        const v = Z(y + j);
        const exposed = !high || !i || i === w - 1 || !j || j === 9;
        if (exposed)
          for (const d of [-1, 1])
            for (const e of [-1, 1])
              steel.box(
                steelGrey,
                u + d * 0.437,
                height / 2,
                v + e * 0.437,
                0.055,
                height,
                0.055,
              );
        for (let k = exposed ? 0 : 5; k < (high ? 6 : 2); k++) {
          const h = high ? 0.14 + 1.18 * k : 0.4 + 0.56 * k;
          steel.box(high ? blue : 0xc56a25, u, h, v, 0.934, 0.081, 0.934);
          if ((i + j + k) % 7 !== 0)
            cartons.box(
              (i + j) % 2 ? 0xd1ab80 : 0xe4c6a2,
              u,
              h + (high ? 0.48 : 0.24),
              v,
              0.78,
              high ? 0.87 : 0.39,
              0.76,
            );
        }
      }
    }
  }
  for (const { x, y, w, h, receiving } of belts) {
    const u = X(x + (w - 1) / 2),
      v = Z(y + (h - 1) / 2),
      vertical = w === 1;
    const length = Math.max(w, h);
    steel.box(steelGrey, u, 0.61, v, w, 0.18, h);
    for (const d of [-1, 1])
      steel.box(
        receiving ? 0xe58e21 : 0x11849d,
        u + (vertical ? d * 0.46 : 0),
        0.78,
        v + (vertical ? 0 : d * 0.46),
        vertical ? 0.075 : w,
        0.17,
        vertical ? h : 0.075,
      );
    for (let i = 0.1; i < length; i += 0.18)
      steel.box(
        silver,
        vertical ? u : u - w / 2 + i,
        0.735,
        vertical ? v - h / 2 + i : v,
        vertical ? 0.85 : 0.11,
        0.09,
        vertical ? 0.11 : 0.85,
      );
    for (let i = 0.6; i < length; i += 2)
      steel.box(
        steelGrey,
        vertical ? u : u - w / 2 + i,
        0.28,
        vertical ? v - h / 2 + i : v,
        vertical ? 0.71 : 0.12,
        0.56,
        vertical ? 0.12 : 0.71,
      );
    if (vertical) cartons.box(0xd5af79, u, 1.02, v, 0.59, 0.48, 0.55);
  }
  for (const dock of docks) {
    const u = X(dock.x),
      d = dock.y === 0 ? 1 : -1;
    const color = d === 1 ? 0xe6861e : 0x147e91;
    const z = (a: number) => d * (H / 2 + a);
    steel.box(steelGrey, u, 0.64, z(4.45), 2.45, 0.36, 8.6);
    steel.box(0xf2f6fa, u, 2.15, z(3.32), 2.68, 2.7, 6.35);
    steel.box(color, u, 1.77, z(7.78), 2.61, 2.34, 2.15);
    steel.box(navy, u, 2.24, z(8.87), 2.44, 0.79, 0.045);
    steel.box(silver, u, 0.57, z(8.91), 2.57, 0.24, 0.16);
    for (const side of [-1, 1]) {
      steel.box(color, u + side * 1.34, 1, z(3.32), 0.055, 0.25, 6.34);
      steel.box(navy, u + side * 1.31, 2.24, z(8.19), 0.055, 0.69, 1.25);
      for (const a of [1.4, 2.42, 5.65, 8.02])
        steel.box(navy, u + side * 1.18, 0.43, z(a), 0.43, 0.86, 0.85);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const cx = u + side * (3 + i * 1.3),
            cz = Z(dock.y === 0 ? 4 + j * 1.3 : 95 + j * 1.3);
          wood.box(0xc18b5b, cx, 0.09, cz, 1.15, 0.18, 1.14);
          cartons.box(0xdfb886, cx, 0.68, cz, 1, 0.99, 1);
        }
    }
  }
  for (const { x, y, type } of chargers) {
    const u = X(x),
      v = Z(y),
      side = x ? -1 : 1;
    steel.box(steelGrey, u, 0.58, v, 0.68, 1.16, 0.84);
    steel.box(
      type === "G" ? 0x008da5 : type === "P" ? 0xe78b22 : blue,
      u,
      1.2,
      v,
      0.72,
      0.12,
      0.89,
    );
    steel.box(0x65e092, u + side * 0.35, 0.87, v, 0.056, 0.11, 0.38);
    steel.box(silver, u + side * 0.413, 0.2, v, 0.15, 0.23, 0.45);
  }
  for (const b of blocks) {
    const u = X(b.x + (b.w - 1) / 2),
      v = Z(b.y + (b.h - 1) / 2);
    if (b.kind === "column") {
      steel.box(steelGrey, u, 1.6, v, b.w, 3.2, b.h);
      steel.box(yellow, u, 0.62, v, b.w + 0.04, 0.23, b.h + 0.04);
    } else if (b.kind === "emptyStorage") {
      for (let i = 0; i < b.w; i++) {
        const x = X(b.x + i);
        if (i < 4) wood.box(0xb98354, x, 0.1, v, 0.9, 0.19, 0.89);
        else {
          for (const side of [-1, 1])
            steel.box(steelGrey, x + side * 0.4, 0.65, v, 0.045, 1.3, 0.81);
          for (const h of [0.33, 0.82, 1.27])
            steel.box(blue, x, h, v, 0.84, 0.05, 0.84);
        }
      }
    } else if (b.kind === "R9" || b.kind === "R12") {
      for (const h of [0.45, 0.88])
        steel.box(yellow, u, h, v, b.w, 0.085, 0.09);
      for (let i = 0; i < b.w; i += 2)
        steel.box(steelGrey, X(b.x + i), 0.46, v, 0.08, 0.92, 0.08);
    }
  }
  for (const { x, end } of islands) {
    // Leave the loading face and the operator table clear of railing.
    for (const y of [51, 57]) {
      let start = x;
      for (let i = x; i <= end; i++) {
        if (i < end && !desks.some((d) => Math.abs(i - d.x) <= 2)) continue;
        if (i > start) {
          for (const h of [0.24, 0.77])
            steel.box(
              yellow,
              (start + i) / 2 - W / 2,
              h,
              Z(y),
              i - start,
              0.07,
              0.07,
            );
          for (let j = start; j < i; j += 2)
            steel.box(steelGrey, X(j), 0.42, Z(y), 0.08, 0.84, 0.08);
        }
        start = i + 1;
      }
    }
    for (const edge of [x, end - 1]) {
      if (edge === 61) continue;
      for (const h of [0.36, 0.98])
        steel.box(yellow, X(edge), h, Z(54), 0.09, 0.08, 7);
    }
  }
  for (const desk of desks) {
    const x = X(desk.x);
    // A short roller table feeds one unopened case to the operator.
    const length = operatorY - 52 + 0.7;
    const z = Z((operatorY + 52) / 2);
    steel.box(steelGrey, x - 2, 0.86, z, 0.94, 0.16, length);
    for (let j = 0.09; j < length; j += 0.16)
      steel.box(silver, x - 2, 0.95, z - length / 2 + j, 0.81, 0.06, 0.1);
    for (const side of [-1, 1]) {
      steel.box(blue, x - 2 + side * 0.445, 0.957, z, 0.06, 0.098, length);
      for (const end of [-1, 1])
        steel.box(
          steelGrey,
          x - 2 + side * 0.385,
          0.4,
          z + end * (length / 2 - 0.24),
          0.09,
          0.8,
          0.12,
        );
    }
    steel.box(steelGrey, x - 1.02, 0.9, Z(operatorY), 1.04, 0.16, 0.85);
    for (const side of [-1, 1])
      steel.box(steelGrey, x, 0.018, Z(51 + side * 0.365), 4.94, 0.035, 0.086);
  }
}
