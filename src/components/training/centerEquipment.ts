import * as THREE from "three/webgpu";
import { scenePosition } from "../map/three/coordinates.ts";
import type { MapDimensions } from "../../utils/coordinates/coordinates.ts";
import { cartonGeometry, Parts } from "./conveyor.ts";
import type { Batch } from "./warehouseStage.ts";
import type { CenterFrame } from "./centerDemo.ts";
import {
  beltEnd,
  beltStart,
  centerDepth,
  centerWidth,
  centerZones,
  highBayHeight,
  innerMastBase,
  mastTop,
  inbound,
  outbound,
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

    for (const v of [inbound, outbound]) {
      const z = Z(v),
        accent = v === inbound ? teal : amber;
      for (const [a, b] of [
        [5, 5],
        [beltStart, beltEnd],
      ]) {
        const mid = X((a + b) / 2),
          length = b - a + 1;
        metal.box(ink, mid, surface - 0.123, z, length, 0.085, 0.707);
        for (let j = 0; j < length * 10; j++) {
          shafts.push(
            new THREE.Matrix4().makeTranslation(
              X(a - 0.45 + j * 0.1),
              surface - 0.043,
              z,
            ),
          );
        }
        for (const edge of [-1, 1]) {
          const pz = z + edge * 0.361;
          metal.box(iron, mid, surface - 0.098, pz, length, 0.167, 0.055);
          metal.box(accent, mid, surface + 0.023, pz, length, 0.071, 0.047);
          for (let j = a - 0.35; j <= b + 0.35; j += 2) {
            metal.box(ink, X(j), 0.022, pz, 0.175, 0.044, 0.146);
            metal.box(iron, X(j), 0.348, pz, 0.081, 0.65, 0.079);
          }
          metal.box(iron, X(b + 0.35), 0.325, pz, 0.081, 0.65, 0.079);
          metal.box(
            safety,
            X(a - 0.326),
            surface - 0.056,
            pz,
            0.31,
            0.09,
            0.065,
          );
          for (let i = 0; i < 3; i++)
            metal.box(
              ink,
              X(a - 0.41 + 0.09 * i),
              surface - 0.056,
              pz,
              0.044,
              0.092,
              0.068,
            );
        }
      }
      // The accumulation line passes through an open barcode portal
      // before disappearing into a covered feed or discharge chute.
      for (const edge of [-1, 1]) {
        metal.box(zinc, X(beltEnd), 1.066, z + edge * 0.368, 1, 0.635, 0.05);
        metal.box(iron, X(13.4), 1.084, z + edge * 0.381, 0.139, 0.81, 0.079);
        metal.box(zinc, X(16), 0.474, z + edge * 0.426, 0.76, 0.47, 0.242);
        metal.box(ink, X(16), 0.519, z + edge * 0.555, 0.53, 0.216, 0.026);
        metal.box(teal, X(16.12), 0.52, z + edge * 0.577, 0.19, 0.105, 0.02);
      }
      metal.box(zinc, X(beltEnd), 1.38, z, 1.02, 0.09, 0.845);
      metal.box(iron, X(beltEnd + 0.48), 1.06, z, 0.07, 0.62, 0.79);
      metal.box(accent, X(beltEnd - 0.48), 1.326, z, 0.107, 0.118, 0.903);
      metal.box(safety, X(13.4), 1.51, z, 0.194, 0.11, 0.91);
      metal.box(ink, X(13.4), 1.4, z, 0.154, 0.11, 0.226);
      metal.box(0xf44927, X(13.4), 1.338, z, 0.133, 0.015, 0.132);
    }

    for (const u of [3, 12]) {
      const toward = u === 3 ? 1 : -1,
        front = X(u + toward * 0.297),
        z = Z(4);
      metal.box(ink, X(u), 0.066, z, 0.69, 0.132, 0.734);
      metal.box(silver, X(u), 0.576, z, 0.57, 1.078, 0.587);
      metal.box(iron, front, 0.78, z, 0.064, 0.49, 0.53);
      metal.box(teal, X(u), 1.103, z, 0.608, 0.09, 0.61);
      metal.box(ink, X(u + toward * 0.424), 0.16, z, 0.32, 0.212, 0.397);
      for (const edge of [-1, 1]) {
        metal.box(
          0xe5a463,
          X(u + toward * 0.585),
          0.165,
          z + edge * 0.11,
          0.047,
          0.125,
          0.089,
        );
        metal.box(safety, X(u), 0.283, z + edge * 0.419, 0.125, 0.566, 0.125);
        metal.box(ink, X(u), 0.41, z + edge * 0.419, 0.129, 0.073, 0.129);
      }
      for (const edge of [-1, 1]) {
        const side = z + edge * 0.296;
        for (let j = 0; j < 5; j++)
          metal.box(iron, X(u), 0.345 + j * 0.047, side, 0.405, 0.018, 0.009);
        // Recessed side label with a battery and four charge bars.
        metal.box(iron, X(u), 0.814, side, 0.41, 0.276, 0.014);
        metal.box(
          silver,
          X(u + 0.157),
          0.814,
          side + edge * 0.01,
          0.036,
          0.059,
          0.009,
        );
        metal.box(silver, X(u), 0.814, side + edge * 0.01, 0.29, 0.152, 0.009);
        for (let i = 0; i < 4; i++)
          metal.box(
            i === 3 ? iron : teal,
            X(u - 0.096 + i * 0.064),
            0.814,
            side + edge * 0.016,
            0.048,
            0.116,
            0.005,
          );
      }
      metal.box(ink, front, 0.544, z, 0.068, 0.108, 0.52);
      metal.box(
        0xcc3c27,
        X(u + toward * 0.346),
        0.541,
        z + 0.164,
        0.042,
        0.054,
        0.054,
      );
    }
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
function transferDeck() {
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
    new THREE.BoxGeometry(0.058, 0.127, 0.366),
    centerZones.length * 2,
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
    // Two stackers share one charger. Paint each physical contact once,
    // even when one or both vehicles are outside the camera frustum.
    for (const zone of centerZones) {
      for (const roller of [false, true]) {
        const active = roller
          ? frame.handling[zone.roller]?.phase === "charge"
          : zone.stackers.some(
              (slot) => frame.handling[slot]?.phase === "charge",
            );
        const [x, y] = zone.cell(roller ? 11.65 : 3.35, 4);
        const dock = scenePosition(map, { x, y });
        lamps.setColorAt(
          lamps.count,
          light.setHex(active ? 0x43ff96 : 0x58aecb),
        );
        lamps.setMatrixAt(
          lamps.count++,
          matrix.makeTranslation(dock.x, 0.8, dock.z),
        );
      }
    }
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
