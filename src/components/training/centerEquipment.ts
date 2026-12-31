import * as THREE from "three/webgpu";
import { scenePosition } from "../map/three/coordinates.ts";
import type { MapDimensions } from "../../utils/coordinates/coordinates.ts";
import { cartonGeometry, Parts } from "./conveyor.ts";
import type { Batch } from "../map/warehouseStage.ts";
import type { CenterFrame } from "./centerDemo.ts";
import {
  chargers,
  lines,
  outside,
  tableY,
  centerDepth,
  centerWidth,
  centerZones,
  highBayHeight,
  innerMastBase,
  mastTop,
  rackColumns,
  rollerHeight,
  shelfHeight,
} from "./centerLayout.ts";

const ink = 0x162937,
  iron = 0x334859,
  zinc = 0xa5b7bf,
  silver = 0xd4e0e4;
const safety = 0xffb628,
  amber = 0xe37721,
  teal = 0x098e87,
  blue = 0x11769c;
const surface = rollerHeight;

// Static steel and storage join the warehouse's existing instanced batches.
// Leave both working faces clear. Each has a split shelf for the forks.
export function centerFixtures(group: THREE.Group, metal: Batch, cases: Batch) {
  const shafts: THREE.Matrix4[] = [];
  for (const zone of centerZones) {
    const { sx, sy } = zone;
    const X = (x: number) => sx * (x + 0.5 - centerWidth / 2);
    const Z = (y: number) => sy * (centerDepth / 2 - y - 0.5);
    for (const u of rackColumns) {
      const x = X(u);
      for (let v = 8; v <= 15; v++) {
        const z = Z(v);
        const active = zone.bays.find((b) => b.x === u && b.y === v);
        for (const edge of [-1, 1]) {
          const px = x + edge * 0.435;
          // A continuous run shares posts between consecutive bays.
          for (const j of v === 15 ? [v - 0.47, v + 0.47] : [v - 0.47]) {
            metal.box(
              iron,
              px,
              highBayHeight / 2,
              Z(j),
              0.071,
              highBayHeight,
              0.068,
            );
            if (j === 7.53 || j === 15.47) {
              metal.box(safety, px, 0.24, Z(j), 0.108, 0.48, 0.099);
              metal.box(ink, px, 0.31, Z(j), 0.11, 0.08, 0.101);
            }
          }
          for (let level = 1; level <= 6; level++) {
            const h = shelfHeight(level);
            const working = active?.level === level;
            metal.box(
              working ? teal : amber,
              px,
              h - 0.105,
              z,
              0.064,
              0.094,
              1,
            );
            if (working) {
              metal.box(
                silver,
                x,
                h - 0.016,
                z + edge * 0.124,
                0.87,
                0.032,
                0.045,
              );
              metal.box(
                0xf8f9f8,
                px + edge * 0.034,
                h - 0.104,
                z + 0.246,
                0.006,
                0.067,
                0.216,
              );
              metal.box(
                ink,
                px + edge * 0.04,
                h - 0.104,
                z + 0.246,
                0.007,
                0.042,
                0.14,
              );
            }
          }
        }
        for (let level = 1; level <= 6; level++) {
          const h = shelfHeight(level);
          if (active?.level === level) continue;
          metal.box(0x5b7077, x, h - 0.038, z, 0.881, 0.076, 0.91);
          const seed = (u * 3 + v * 7 + level * 13 + zone.index * 5) % 17;
          if (seed === 2 || seed === 11) continue;
          const height = 0.43 + 0.062 * (seed % 5);
          if (seed % 5 === 1) {
            metal.box(blue, x, h + 0.213, z, 0.737, 0.426, 0.753);
            metal.box(iron, x, h + 0.409, z, 0.759, 0.058, 0.775);
          } else {
            cases.box(
              [0xdbb381, 0xc9955d, 0xefd4aa][seed % 3],
              x,
              h + height / 2,
              z,
              0.75,
              height,
              0.78,
            );
          }
        }
      }
    }

    const accent = zone.incoming ? amber : teal;
    function conveyor(a: number, b: number, row: number, vertical = false) {
      const length = b - a + 1;
      function beam(
        color: number,
        t: number,
        y: number,
        offset: number,
        w: number,
        h: number,
        d: number,
      ) {
        if (vertical) metal.box(color, X(row) + offset, y, Z(t), d, h, w);
        else metal.box(color, X(t), y, Z(row) + offset, w, h, d);
      }
      const mid = (a + b) / 2;
      beam(ink, mid, surface - 0.123, 0, length, 0.085, 0.707);
      for (let j = 0; j < length * 10; j++) {
        const t = a - 0.45 + j * 0.1;
        const m = new THREE.Matrix4();
        if (vertical) m.makeRotationY(Math.PI / 2);
        shafts.push(
          m.setPosition(
            vertical ? X(row) : X(t),
            surface - 0.043,
            vertical ? Z(t) : Z(row),
          ),
        );
      }
      for (const edge of [-1, 1]) {
        const side = edge * 0.361;
        beam(iron, mid, surface - 0.098, side, length, 0.167, 0.055);
        beam(accent, mid, surface + 0.023, side, length, 0.071, 0.047);
        for (let j = a - 0.35; j <= b + 0.35; j += 2) {
          beam(ink, j, 0.022, side, 0.175, 0.044, 0.146);
          beam(iron, j, 0.348, side, 0.081, 0.65, 0.079);
        }
        beam(iron, b + 0.35, 0.325, side, 0.081, 0.65, 0.079);
        beam(safety, a - 0.326, surface - 0.056, side, 0.31, 0.09, 0.065);
        for (let i = 0; i < 3; i++)
          beam(
            ink,
            a - 0.41 + 0.09 * i,
            surface - 0.056,
            side,
            0.044,
            0.092,
            0.068,
          );
      }
    }
    for (const { row, table, door, tip } of lines) {
      conveyor(table, table, tableY);
      conveyor(tip, door - 1, row);
      conveyor(outside, row - 1, door, true);
      // Right-angle ball transfer, with guards only on the outer edges.
      metal.box(iron, X(door), surface - 0.115, Z(row), 1, 0.19, 1);
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          metal.box(
            silver,
            X(door + i * 0.159),
            surface - 0.015,
            Z(row + j * 0.159),
            0.124,
            0.03,
            0.124,
          );
      metal.box(accent, X(door + 0.42), surface, Z(row), 0.07, 0.15, 0.91);
      metal.box(accent, X(door), surface, Z(row + 0.42), 0.91, 0.15, 0.07);
      // Scanner at the indoor end. The other end continues beyond the wall.
      const z = Z(row),
        x = X(tip + 1.4);
      for (const edge of [-1, 1]) {
        metal.box(iron, x, 1.084, z + edge * 0.381, 0.139, 0.81, 0.079);
        metal.box(zinc, X(tip + 4), 0.474, z + edge * 0.426, 0.76, 0.47, 0.242);
        metal.box(ink, X(tip + 4), 0.519, z + edge * 0.555, 0.53, 0.216, 0.026);
        metal.box(
          teal,
          X(tip + 4.12),
          0.52,
          z + edge * 0.577,
          0.19,
          0.105,
          0.02,
        );
      }
      metal.box(safety, x, 1.51, z, 0.194, 0.11, 0.91);
      metal.box(ink, x, 1.4, z, 0.154, 0.11, 0.226);
      metal.box(0xf44927, x, 1.338, z, 0.133, 0.015, 0.132);
    }
  }
  for (const charger of chargers) {
    const x = charger.x + 0.5 - centerWidth / 2,
      z = centerDepth / 2 - charger.y - 0.5;
    const dir = charger.y - charger.dockY;
    const accent =
      charger.model === "low"
        ? teal
        : charger.model === "roller"
          ? blue
          : amber;
    metal.box(ink, x, 0.066, z, 0.734, 0.132, 0.69);
    metal.box(silver, x, 0.576, z, 0.587, 1.078, 0.57);
    metal.box(iron, x, 0.78, z + dir * 0.297, 0.53, 0.49, 0.064);
    metal.box(accent, x, 1.103, z, 0.608, 0.09, 0.61);
    if (charger.model === "low") {
      metal.box(iron, x, 0.006, z + dir, 0.74, 0.012, 0.74);
      metal.box(teal, x, 0.014, z + dir, 0.57, 0.005, 0.57);
    } else {
      metal.box(ink, x, 0.16, z + dir * 0.424, 0.397, 0.212, 0.32);
      for (const edge of [-1, 1])
        metal.box(
          0xe5a463,
          x + edge * 0.11,
          0.165,
          z + dir * 0.585,
          0.089,
          0.125,
          0.047,
        );
    }
    for (const edge of [-1, 1]) {
      metal.box(safety, x + edge * 0.419, 0.283, z, 0.125, 0.566, 0.125);
      metal.box(ink, x + edge * 0.419, 0.41, z, 0.129, 0.073, 0.129);
      const side = x + edge * 0.296;
      for (let j = 0; j < 5; j++)
        metal.box(iron, side, 0.345 + j * 0.047, z, 0.009, 0.018, 0.405);
      metal.box(iron, side, 0.814, z, 0.014, 0.276, 0.41);
      metal.box(silver, side + edge * 0.01, 0.814, z, 0.009, 0.152, 0.29);
      for (let i = 0; i < 4; i++)
        metal.box(
          i === 3 ? iron : accent,
          side + edge * 0.016,
          0.814,
          z - 0.096 + i * 0.064,
          0.005,
          0.116,
          0.048,
        );
    }
    metal.box(ink, x, 0.544, z + dir * 0.297, 0.52, 0.108, 0.068);
    metal.box(0xcc3c27, x + 0.164, 0.541, z + dir * 0.346, 0.054, 0.054, 0.042);
  }
  const rollers = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.043, 0.043, 0.678, 8, 1, true).rotateX(
      Math.PI / 2,
    ),
    new THREE.MeshStandardMaterial({
      color: 0xb7c4ca,
      metalness: 0.55,
      roughness: 0.36,
    }),
    shafts.length,
  );
  rollers.name = "Accumulation rollers";
  rollers.receiveShadow = true;
  shafts.forEach((m, i) => rollers.setMatrixAt(i, m));
  group.add(rollers);
}

// Local X follows the rollers. The stacker's fork extends towards -X.
// A Y rotation mirrors this assembly on the opposite side of the hall.
export function transferDeck() {
  const p = new Parts();
  p.box(blue, 0, 0.464, 0, 0.551, 0.329, 0.716);
  p.box(ink, 0, 0.326, 0, 0.579, 0.054, 0.744);
  p.box(ink, 0, 0.641, 0, 0.618, 0.091, 0.87);
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.098;
    // The drum helper runs on X. Rotate the complete assembly into place.
    p.drum(i % 2 ? silver : zinc, 0, surface - 0.042, x, 0.042, 0.583, true);
  }
  for (const sign of [-1, 1]) {
    p.box(iron, sign * 0.308, surface - 0.054, 0, 0.052, 0.133, 0.912);
    p.box(blue, sign * 0.308, surface + 0.032, 0, 0.054, 0.055, 0.908);
    p.box(ink, sign * 0.279, 0.475, 0, 0.011, 0.138, 0.302);
    for (let i = -4; i <= 4; i++)
      p.box(zinc, sign * 0.286, 0.477, i * 0.029, 0.007, 0.098, 0.012);
    for (const dir of [-1, 1]) {
      p.box(0x4ee7ee, sign * 0.338, 0.714, dir * 0.35, 0.013, 0.043, 0.093);
      p.box(safety, sign * 0.287, 0.455, dir * 0.24, 0.044, 0.252, 0.052);
    }
  }
  return p.finish().rotateY(Math.PI / 2);
}

function stackerBody() {
  const p = new Parts();
  p.box(amber, 0, 0.399, 0, 0.78, 0.198, 0.934);
  p.box(ink, 0, 0.536, 0, 0.669, 0.082, 0.771);
  for (const s of [-1, 1]) {
    p.box(iron, 0, 1.466, s * 0.414, 0.183, 2.137, 0.087);
    p.box(safety, 0, 0.922, s * 0.416, 0.195, 0.773, 0.101);
    p.box(ink, 0, 1.165, s * 0.416, 0.197, 0.079, 0.102);
    p.box(silver, 0.095, 1.905, s * 0.414, 0.026, 1.154, 0.071);
    p.box(0x59e3ce, 0, 0.426, s * 0.473, 0.376, 0.041, 0.018);
    p.box(ink, 0.042, 0.742, s * 0.477, 0.056, 0.211, 0.031);
    p.box(0xb9e8f6, 0.042, 0.742, s * 0.497, 0.031, 0.143, 0.018);
    p.box(ink, 0, 2.53, s * 0.414, 0.207, 0.08, 0.126);
    p.box(safety, 0, 2.588, s * 0.414, 0.151, 0.041, 0.105);
  }
  return p.finish();
}

function mastStage(z: number, color: number) {
  const p = new Parts();
  for (const s of [-1, 1]) {
    p.box(color, 0, 1.125, s * z, 0.131, 2.25, 0.063);
    p.box(ink, 0, 1.127, s * z, 0.137, 2.179, 0.018);
  }
  if (z < 0.3) p.box(color, 0, 2.232, 0, 0.175, 0.081, z * 2);
  return p.finish();
}

function forkCarriage() {
  const p = new Parts();
  p.box(iron, 0, -0.135, 0, 0.665, 0.15, 0.488);
  for (const s of [-1, 1]) {
    p.box(amber, 0, -0.077, s * 0.227, 0.723, 0.121, 0.062);
    p.box(silver, 0, -0.04, s * 0.183, 0.745, 0.058, 0.035);
  }
  return p.finish();
}

// Live stackers use the same mast at its resting height, with no simulated load.
export function restingStacker() {
  return [
    stackerBody(),
    mastStage(0.339, zinc).translate(0, 0.41, 0),
    mastStage(0.27, iron).translate(0, innerMastBase(surface), 0),
    forkCarriage().translate(0, surface, 0),
  ];
}

export function centerMachinery() {
  const group = new THREE.Group();
  group.name = "Roller AMRs, high-bay stackers and material flow";
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.3,
  });
  const paper = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.83,
  });
  const batches: THREE.InstancedMesh[] = [];
  function batch(
    name: string,
    g: THREE.BufferGeometry,
    capacity = 8,
    material: THREE.Material = paint,
  ) {
    const mesh = new THREE.InstancedMesh(g, material, capacity);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
    group.add(mesh);
    batches.push(mesh);
    return mesh;
  }
  const fork = new Parts();
  for (const s of [-1, 1]) {
    fork.box(zinc, 0, -0.04, s * 0.066, 0.821, 0.025, 0.036);
  }
  const deck = batch("Bidirectional roller deck", transferDeck(), 4);
  const base = batch("Stacker mast", stackerBody());
  const middle = batch("Sliding mast", mastStage(0.339, zinc));
  const inner = batch("Inner mast", mastStage(0.27, iron));
  const carriage = batch("Lift carriage", forkCarriage());
  const tines = batch("Telescoping forks", fork.finish(), 24);
  const cases = batch("Through cartons", cartonGeometry(), 40, paper);
  const farCases = batch("Distant cartons", cartonGeometry(false), 40, paper);
  const lamps = batch(
    "Charger contacts",
    new THREE.BoxGeometry(0.366, 0.127, 0.058),
    chargers.length,
    new THREE.MeshBasicMaterial({ toneMapped: false }),
  );
  const light = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const envelope = new THREE.Sphere();
  function update(
    frame: CenterFrame,
    map: MapDimensions,
    frustum: THREE.Frustum,
    eye: THREE.Vector3,
  ) {
    for (const m of batches) m.count = 0;
    frame.handling.forEach((unit, i) => {
      if (!unit) return;
      const { x, z } = scenePosition(map, frame.robots[i]);
      const { sx } = centerZones[unit.zone];
      const half = unit.model === "roller" ? 0.46 : mastTop(unit.height) / 2;
      envelope.center.set(x, half, z);
      envelope.radius = Math.hypot(half, 0.75 + unit.reach);
      if (!frustum.intersectsSphere(envelope)) return;
      matrix.makeRotationY(sx < 0 ? Math.PI : 0).setPosition(x, 0, z);
      if (unit.model === "roller") deck.setMatrixAt(deck.count++, matrix);
      else {
        base.setMatrixAt(base.count++, matrix);
        const stroke = unit.height - surface;
        middle.setMatrixAt(
          middle.count++,
          matrix.setPosition(x, 0.41 + stroke * 0.36, z),
        );
        inner.setMatrixAt(
          inner.count++,
          matrix.setPosition(x, innerMastBase(unit.height), z),
        );
        carriage.setMatrixAt(
          carriage.count++,
          matrix.setPosition(x, unit.height, z),
        );
        for (let j = 1; j <= 3; j++) {
          tines.setMatrixAt(
            tines.count++,
            matrix.setPosition(
              x - (sx * unit.reach * j) / 3,
              unit.height + 0.014 * j - 0.016,
              z,
            ),
          );
        }
      }
    });
    chargers.forEach(({ x, y, dockY }, i) => {
      const dock = scenePosition(map, { x, y: y + 0.35 * (dockY - y) });
      lamps.setColorAt(
        i,
        light.setHex(frame.dockSlots[i] >= 0 ? 0x43ff96 : 0x58aecb),
      );
      lamps.setMatrixAt(
        lamps.count++,
        matrix.makeTranslation(dock.x, 0.8, dock.z),
      );
    });
    envelope.radius = 0.31;
    for (const parcel of frame.parcels) {
      const { x, z } = scenePosition(map, parcel);
      envelope.center.set(x, parcel.height + 0.12, z);
      if (!frustum.intersectsSphere(envelope)) continue;
      const cartons =
        eye.distanceToSquared(envelope.center) < 12 * 12 ? cases : farCases;
      cartons.setMatrixAt(
        cartons.count++,
        matrix.makeTranslation(x, parcel.height, z),
      );
    }
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
    for (const m of batches) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
  return { group, update };
}
