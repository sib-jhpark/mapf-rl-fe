import * as THREE from "three/webgpu";
import { scenePosition } from "../map/three/coordinates.ts";
import {
  createFactoryHall,
  clerestoryLight,
} from "../map/three/factoryHall.ts";
import { trainingBounds } from "./geometry.ts";

type Brush = CanvasRenderingContext2D;
type Cell = [number, number];

function brush(w: number, h = w) {
  const image = document.createElement("canvas");
  image.width = w;
  image.height = h;
  return image.getContext("2d")!;
}

function texture(ctx: Brush, color = true) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function randomStream() {
  let seed = 31671;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// A single repeatable burnished aggregate tile modulates colour, roughness and relief.
function aggregate() {
  const ctx = brush(512);
  const rng = randomStream();
  for (const size of [512, 128, 32, 8]) {
    const layer = brush(size);
    const data = layer.createImageData(size, size);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = 50 + 180 * rng();
      data.data[i] = data.data[i + 1] = data.data[i + 2] = v;
      data.data[i + 3] = 255;
    }
    layer.putImageData(data, 0, 0);
    ctx.globalAlpha = size === 512 ? 1 : 0.28;
    ctx.drawImage(layer.canvas, 0, 0, 512, 512);
  }
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 300; i++) {
    const x = rng() * 512,
      y = rng() * 512;
    ctx.fillStyle = i % 2 ? "#272a30" : "#eee";
    ctx.fillRect(x, y, 0.8 + rng() * 17, 0.35 + rng());
  }
  return ctx;
}

function shippingLabel() {
  const ctx = brush(256);
  const tone = ctx.createLinearGradient(0, 0, 25, 256);
  tone.addColorStop(0, "#faf8f0");
  tone.addColorStop(0.65, "#e5e4df");
  tone.addColorStop(1, "#bbbab7");
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#726a5b";
  ctx.lineWidth = 5;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.fillStyle = "#a79e8e";
  ctx.fillRect(110, 0, 36, 256);
  ctx.fillStyle = "#75695b";
  ctx.fillRect(126, 0, 2, 256);
  ctx.fillStyle = "#fffefa";
  ctx.fillRect(151, 24, 84, 72);
  ctx.fillStyle = "#272526";
  ctx.fillRect(158, 31, 49, 9);
  ctx.fillRect(158, 46, 66, 4);
  for (let i = 0; i < 23; i++)
    ctx.fillRect(158 + 3 * i, 59, 1 + (i % 3 > 0 ? 1 : 0), 28);
  // Fold lines, recycling mark and directional stamps on the corrugate.
  ctx.fillStyle = "#5d513f";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText("↑↑", 16, 217);
  ctx.fillRect(18, 222, 31, 3);
  ctx.fillRect(161, 214, 69, 3);
  ctx.fillRect(161, 222, 37, 2);
  for (let y = 6; y < 253; y += 4) {
    ctx.fillStyle = "#6844240d";
    ctx.fillRect(4, y, 248, 1);
  }
  return texture(ctx);
}

// Preview loop origins in lab cells. Direction paint belongs only to this exact demo.
// Arbitrary continuous workloads get neutral floor marks with no implied routing.
const loops: Cell[] = [
  [1, 1],
  [14, 1],
  [1, 8],
  [14, 8],
];
function previewGeometry(
  w: number,
  h: number,
  occupied: (x: number, z: number) => boolean,
) {
  if (w !== 26 || h !== 14) return false;
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const shelf =
        [2, 3, 5, 6, 7, 9, 10].includes(x % 13) && [2, 3, 4].includes(z % 7);
      if (occupied(x, z) !== shelf) return false;
    }
  return true;
}

function paintLoops(ctx: Brush, h: number) {
  function arrow(x: number, y: number, angle: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = "#e5edf2bf";
    ctx.lineWidth = 0.052;
    for (const dx of [-0.09, 0.09]) {
      ctx.beginPath();
      ctx.moveTo(dx - 0.07, -0.15);
      ctx.lineTo(dx + 0.06, 0);
      ctx.lineTo(dx - 0.07, 0.15);
      ctx.stroke();
    }
    ctx.restore();
  }
  loops.forEach(([ox, oy], i) => {
    const left = ox + 0.5,
      bottom = h - oy - 0.5;
    const forward = i === 0 || i === 3;
    const accent = forward ? "#72edff" : "#ffce69";
    ctx.save();
    ctx.translate(left, bottom);
    ctx.beginPath();
    ctx.roundRect(-0.41, -4.41, 10.82, 4.82, 0.52);
    ctx.lineWidth = 0.042;
    ctx.strokeStyle = "#e4e8e8b3";
    ctx.stroke();
    ctx.strokeStyle = "#2537499c";
    ctx.lineWidth = 0.033;
    ctx.strokeRect(0.48, -3.52, 9.04, 3.04);
    for (const z of [0, -4]) {
      const side = z === 0 ? 1 : -1;
      for (const x of [3, 7])
        arrow(x, z, forward === (side === 1) ? 0 : Math.PI);
      for (const x of [1, 5, 9]) {
        const label =
          String.fromCharCode(65 + i) + "0" + ((z === 0 ? 1 : 4) + (x - 1) / 4);
        ctx.save();
        ctx.translate(x, z);
        ctx.fillStyle = accent + "4a";
        ctx.fillRect(-0.43, -0.43, 0.86, 0.86);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.053;
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(a * 0.22, b * 0.43);
            ctx.lineTo(a * 0.43, b * 0.43);
            ctx.lineTo(a * 0.43, b * 0.22);
            ctx.stroke();
          }
        ctx.fillStyle = "#1d303e";
        ctx.fillRect(-0.48, side * 0.81 - 0.209, 0.96, 0.418);
        ctx.fillStyle = accent;
        ctx.fillRect(-0.48, side * 0.81 - 0.209, 0.052, 0.418);
        ctx.fillStyle = "#f3f8fc";
        ctx.save();
        ctx.scale(0.01, 0.01);
        ctx.font = "bold 28px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, side * 81);
        ctx.restore();
        for (let b = 0; b < 3; b++)
          ctx.fillRect(-0.24 + 0.18 * b, side * 0.49 - 0.023, 0.12, 0.046);
        ctx.restore();
      }
    }
    arrow(0, -2, forward ? Math.PI / 2 : -Math.PI / 2);
    arrow(10, -2, forward ? -Math.PI / 2 : Math.PI / 2);
    ctx.restore();
  });
}

function floor(
  w: number,
  h: number,
  occupied: (x: number, z: number) => boolean,
  preview: boolean,
) {
  const density = Math.min(108, 3072 / Math.max(w, h));
  const ctx = brush(Math.ceil(w * density), Math.ceil(h * density));
  const rng = randomStream();
  const grain = aggregate();
  ctx.save();
  // Canvas top is north. Draw in metres from the north-west slab corner.
  ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);
  const ground = ctx.createLinearGradient(0, 0, 0, h);
  ground.addColorStop(0, "#394d5a");
  ground.addColorStop(0.55, "#677984");
  ground.addColorStop(1, "#405161");
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);
  for (let z = 0; z < h; z += 3)
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = rng() > 0.5 ? "#f6f6e609" : "#142a3d0b";
      ctx.fillRect(x, z, 3, 3);
      ctx.lineWidth = 0.014;
      ctx.strokeStyle = "#28354888";
      ctx.strokeRect(x, z, 3, 3);
      ctx.strokeStyle = "#dceef933";
      ctx.strokeRect(x + 0.016, z + 0.016, 3, 3);
    }
  for (let z = 1; z < h; z++)
    for (let x = 1; x < w; x++) {
      ctx.fillStyle = "#dfe9ee77";
      ctx.fillRect(x - 0.06, z - 0.01, 0.12, 0.02);
      ctx.fillRect(x - 0.01, z - 0.06, 0.02, 0.12);
    }
  for (let i = 0; i < (w * h) / 4; i++) {
    const x = w * rng(),
      z = h * rng(),
      angle = rng() * 6,
      r = 0.7 + rng();
    ctx.lineWidth = 0.05;
    ctx.strokeStyle = "#171e2911";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x, z, r + side * 0.21, angle, angle + 0.7);
      ctx.stroke();
    }
  }
  clerestoryLight(ctx, w, h);
  ctx.strokeStyle = "#ffc341";
  ctx.lineWidth = 0.065;
  ctx.strokeRect(0.14, 0.14, w - 0.28, h - 0.28);
  if (preview) paintLoops(ctx, h);
  const ambient = ctx.createRadialGradient(0, 0, 0.31, 0, 0, 0.97);
  ambient.addColorStop(0, "#0d1725ee");
  ambient.addColorStop(0.35, "#0a172673");
  ambient.addColorStop(1, "#0a162200");
  const dirs = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      if (!occupied(x, z)) continue;
      ctx.save();
      ctx.translate(x + 0.5, z + 0.5);
      ctx.fillStyle = ambient;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.fillStyle = "#202a36";
      ctx.fillRect(-0.5, -0.5, 1, 1);
      for (const [dx, dz] of dirs) {
        if (!occupied(x + dx, z + dz)) {
          ctx.fillStyle = "#f9be36";
          ctx.fillRect(0.464, -0.5, 0.106, 1);
          if (dz !== 0) {
            ctx.save();
            ctx.transform(1, 0.7, 0, 1, 0, -0.36);
            ctx.fillStyle = "#1a2631";
            for (let n = 0; n < 5; n++)
              ctx.fillRect(0.464, n * 0.2 - 0.45, 0.106, 0.09);
            ctx.restore();
          }
        }
        ctx.rotate(Math.PI / 2);
      }
      ctx.restore();
    }
  // Charge-pad symbols lie beside the outer service piers, wholly on the slab.
  for (const side of [-1, 1])
    for (let z = 3.5; z < h; z += 7) {
      const u = side < 0 ? 0 : w - 1;
      if (occupied(u, z - 0.5)) continue;
      ctx.save();
      ctx.translate(u + 0.5, z);
      ctx.fillStyle = "#104f53e0";
      ctx.fillRect(-0.32, -0.4, 0.64, 0.8);
      ctx.strokeStyle = "#8dffcf";
      ctx.lineWidth = 0.033;
      ctx.strokeRect(-0.32, -0.4, 0.64, 0.8);
      ctx.fillStyle = "#abffdb";
      ctx.beginPath();
      ctx.moveTo(0.12, -0.29);
      ctx.lineTo(-0.16, 0.04);
      ctx.lineTo(-0.02, 0.04);
      ctx.lineTo(-0.1, 0.29);
      ctx.lineTo(0.16, -0.05);
      ctx.lineTo(0.035, -0.05);
      ctx.fill();
      ctx.restore();
    }
  ctx.restore();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = 0.31;
  ctx.fillStyle = ctx.createPattern(grain.canvas, "repeat")!;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const finish = texture(grain, false);
  finish.wrapS = finish.wrapT = THREE.RepeatWrapping;
  finish.repeat.set(w / 4, h / 4);
  const mat = new THREE.MeshStandardMaterial({
    map: texture(ctx),
    roughnessMap: finish,
    bumpMap: finish,
    bumpScale: 0.006,
    roughness: 0.8,
    metalness: 0.22,
  });
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  slab.name = "Honed concrete, lane paint and scanner zones";
  return slab;
}

// One instanced draw per finish, independent of the number of bays.
class Batch {
  private poses: THREE.Matrix4[] = [];
  private colors: number[] = [];
  box(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    brace = 0,
  ) {
    const m = new THREE.Matrix4().makeRotationX(brace);
    m.scale(new THREE.Vector3(w, h, d));
    this.poses.push(m.setPosition(x, y, z));
    this.colors.push(color);
  }
  finish(group: THREE.Group, name: string, material: () => THREE.Material) {
    if (!this.poses.length) return;
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      material(),
      this.poses.length,
    );
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow =
      mesh.material instanceof THREE.MeshStandardMaterial;
    const tint = new THREE.Color();
    this.poses.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.setHex(this.colors[i]));
    });
    group.add(mesh);
  }
}

function perimeter(w: number, h: number, steel: Batch, glow: Batch) {
  const navy = 0x1c344c,
    alloy = 0x718397,
    safety = 0xffac20;
  // Keep the supporting slab below the concrete even at distant overview zoom.
  steel.box(navy, 0, -0.19, 0, w + 0.44, 0.34, h + 0.44);
  steel.box(0x0a1723, 0, -0.39, 0, w + 0.12, 0.11, h + 0.12);
  for (const side of [-1, 1]) {
    const edge = side * (h / 2 + 0.113);
    steel.box(alloy, 0, 0.055, edge, w + 0.44, 0.11, 0.21);
    steel.box(navy, 0, 0.115, edge, w + 0.45, 0.028, 0.1);
    steel.box(alloy, side * (w / 2 + 0.1), 0.05, 0, 0.2, 0.1, h);
    for (let c = 0; c < w; c++) {
      const x = c + 0.5 - w / 2;
      if (c % 4 === 1 || c % 4 === 2) {
        glow.box(0xa4e5ff, x, 0.133, edge, 0.93, 0.014, 0.038);
        glow.box(0x67b5e8, x, -0.125, edge + side * 0.11, 0.92, 0.029, 0.009);
      } else {
        steel.box(0x273e51, x, 0.131, edge, 0.78, 0.046, 0.17);
        for (const sign of [-1, 1])
          steel.box(safety, x + sign * 0.285, 0.157, edge, 0.092, 0.01, 0.175);
      }
    }
    // Low perimeter power cabinets, bollards and roller conveyors. None extend into free cells.
    const outside = side * (w / 2 + 0.43);
    for (let row = 0; row < h; row += 7) {
      const z = row + 3.5 - h / 2;
      if (row + 6 > h) break;
      steel.box(0x172535, outside, -0.082, z, 0.81, 0.22, 6.7);
      steel.box(0xc4d1d9, outside, 0.394, z, 0.53, 0.732, 0.92);
      steel.box(navy, outside, 0.77, z, 0.57, 0.085, 0.94);
      steel.box(0x183441, outside - side * 0.271, 0.465, z, 0.027, 0.28, 0.61);
      glow.box(0x7affce, outside - side * 0.28, 0.701, z, 0.028, 0.055, 0.778);
      glow.box(0x62e2bc, outside, 0.82, z, 0.385, 0.02, 0.06);
      for (const sign of [-1, 1]) {
        const pier = z + sign * 2.02;
        steel.box(0x142331, outside, 0.165, pier, 0.76, 0.31, 2.1);
        for (let i = -6; i <= 6; i++)
          steel.box(alloy, outside, 0.332, pier + i * 0.15, 0.61, 0.05, 0.098);
        for (const face of [-1, 1]) {
          steel.box(
            0x1557a0,
            outside + face * 0.35,
            0.31,
            pier,
            0.067,
            0.118,
            2.12,
          );
          const post = pier + face * 1.105;
          steel.box(safety, outside, 0.21, post, 0.19, 0.394, 0.145);
          steel.box(0x111a25, outside, 0.34, post, 0.2, 0.075, 0.15);
        }
      }
    }
  }
}

// Low guardrails separate the service walk from the four transfer pairs.
// Keep all posts outside the slab and leave openings at each belt.
function serviceWalk(steel: Batch, glow: Batch) {
  const yellow = 0xf5a619;
  for (const side of [-1, 1]) {
    const z = side * 8.18;
    for (const [mid, length] of [
      [-11.7, 2.2],
      [-3.9, 4.7],
      [0.65, 3.22],
      [8.7, 4.2],
      [11.95, 1.55],
    ]) {
      for (const y of [0.34, 0.69]) {
        steel.box(yellow, mid, y, z, length, 0.052, 0.062);
        steel.box(0xffdf83, mid, y + 0.03, z, length, 0.009, 0.055);
      }
      const gaps = Math.ceil(length / 1.8);
      for (let j = 0; j <= gaps; j++) {
        const x = mid - length / 2 + (j * length) / gaps;
        steel.box(0x1f2b39, x, 0.012, z, 0.21, 0.096, 0.2);
        steel.box(yellow, x, 0.393, z, 0.083, 0.72, 0.082);
        steel.box(0x162532, x, 0.577, z, 0.087, 0.057, 0.089);
        steel.box(0x162532, x, 0.75, z, 0.097, 0.012, 0.094);
        glow.box(0xffeaac, x, 0.765, z, 0.067, 0.019, 0.064);
      }
    }
  }
}

export function createTrainingWarehouse(
  free: [number, number][],
  demo: boolean,
): THREE.Group {
  const map = trainingBounds(free);
  const { widthCells: w, heightCells: h } = map;
  const group = new THREE.Group();
  group.name = "AMR training warehouse";
  if (w * h > 4096)
    throw new RangeError("Training floor exceeds the warehouse display budget");
  const cells = new Uint8Array(w * h);
  for (const [x, y] of free) {
    const p = scenePosition(map, { x, y });
    cells[Math.floor(p.z + h / 2) * w + Math.floor(p.x + w / 2)] = 1;
  }
  const occupied = (x: number, z: number) =>
    x >= 0 && x < w && z >= 0 && z < h && !cells[z * w + x];
  const preview = demo && previewGeometry(w, h, occupied);
  group.add(createFactoryHall(w, h), floor(w, h, occupied, preview));
  const steel = new Batch(),
    wood = new Batch(),
    cartons = new Batch(),
    glow = new Batch();
  perimeter(w, h, steel, glow);
  if (preview) serviceWalk(steel, glow);
  const rng = randomStream();
  const steelBlue = 0x1666aa,
    orange = 0xf67419,
    slate = 0x21384b;
  const kraft = [0xf6c98c, 0xc69a69, 0xe0b676, 0xfbe7c4, 0xb6845a];
  const plastic = [0x1b7885, 0x4072a4, 0x2f4d6a, 0x358f8c];
  const detailed = w * h - free.length <= 128;

  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++) {
      if (!occupied(col, row)) continue;
      const x = col + 0.5 - w / 2,
        z = row + 0.5 - h / 2;
      const height = detailed ? 1.016 : 0.863;
      steel.box(slate, x, 0.047, z, 0.93, 0.094, 0.925);
      for (const sign of [-1, 1]) {
        const px = x + sign * 0.449;
        const exposed = !occupied(col + sign, row);
        for (const face of [-1, 1]) {
          const pz = z + face * 0.448;
          steel.box(steelBlue, px, height / 2, pz, 0.057, height, 0.059);
          if (detailed && exposed && !occupied(col, row + face)) {
            steel.box(0xffb22a, px, 0.126, pz, 0.094, 0.252, 0.094);
            steel.box(0x1d2c3d, px, 0.161, pz, 0.097, 0.06, 0.097);
          }
        }
        if (detailed && exposed) {
          for (const face of [-1, 1]) {
            // Bolted end plates at the crossed tie rods.
            for (const y of [0.21, 0.89]) {
              steel.box(
                0x253747,
                px + sign * 0.029,
                y,
                z + face * 0.43,
                0.011,
                0.071,
                0.07,
              );
              steel.box(
                0xcbd9de,
                px + sign * 0.037,
                y,
                z + face * 0.43,
                0.012,
                0.024,
                0.025,
              );
            }
          }
          for (const slope of [-1, 1])
            steel.box(
              0x9fb4c7,
              px,
              0.549,
              z,
              0.032,
              0.033,
              1.145,
              slope * 0.705,
            );
        }
        steel.box(steelBlue, px, height - 0.056, z, 0.052, 0.073, 0.9);
      }
      for (const level of detailed ? [0.118, 0.556] : [0.26]) {
        steel.box(0x4d6275, x, level, z, 0.853, 0.038, 0.865);
        for (const sign of [-1, 1]) {
          const pz = z + sign * 0.441;
          steel.box(orange, x, level, pz, 0.865, 0.072, 0.053);
          if (detailed && !occupied(col, row + sign)) {
            steel.box(
              0xf2f4e8,
              x - 0.229,
              level,
              pz + sign * 0.027,
              0.188,
              0.044,
              0.004,
            );
            steel.box(
              0x192838,
              x - 0.236,
              level,
              pz + sign * 0.031,
              0.112,
              0.028,
              0.005,
            );
          }
        }
        const pallet = detailed && level > 0.5;
        if (pallet) {
          for (const d of [-0.295, 0, 0.295])
            wood.box(0xbd8750, x + d, level + 0.035, z, 0.08, 0.035, 0.78);
          for (let i = -2; i <= 2; i++)
            wood.box(
              0xd4a36c,
              x,
              level + 0.065,
              z + i * 0.152,
              0.795,
              0.025,
              0.132,
            );
        }
        const bottom = level + (pallet ? 0.078 : 0.019);
        const crate = rng() < 0.24;
        if (detailed && crate) {
          const tint = plastic[Math.floor(rng() * plastic.length)];
          steel.box(tint, x, bottom + 0.135, z, 0.69, 0.27, 0.645);
          steel.box(slate, x, bottom + 0.256, z, 0.709, 0.065, 0.668);
          steel.box(tint, x, bottom + 0.303, z, 0.734, 0.036, 0.689);
          for (const sign of [-1, 1]) {
            steel.box(
              0x97bbd1,
              x + sign * 0.229,
              bottom + 0.326,
              z,
              0.032,
              0.012,
              0.682,
            );
            steel.box(
              0x132634,
              x,
              bottom + 0.218,
              z + sign * 0.322,
              0.25,
              0.047,
              0.012,
            );
          }
        } else {
          const n = detailed && rng() < 0.63 ? 2 : 1;
          const m = detailed && rng() < 0.42 ? 2 : 1;
          for (let i = 0; i < n; i++)
            for (let j = 0; j < m; j++) {
              const a = 0.76 / n,
                b = 0.73 / m;
              const size = detailed ? 0.21 + 0.139 * rng() : 0.49;
              const tint = kraft[Math.floor(rng() * kraft.length)];
              cartons.box(
                tint,
                x - 0.38 + a * (i + 0.5),
                bottom + size * 0.5,
                z - 0.365 + b * (j + 0.5),
                a - 0.017,
                size,
                b - 0.021,
              );
            }
        }
      }
      if (detailed && !occupied(col, row + 1)) {
        steel.box(steelBlue, x, 0.992, z + 0.449, 0.88, 0.054, 0.047);
        glow.box(0xcdefff, x, 0.987, z + 0.475, 0.645, 0.018, 0.01);
      }
    }
  steel.finish(
    group,
    "Cobalt uprights, cross bracing and end stations",
    () => new THREE.MeshStandardMaterial({ metalness: 0.38, roughness: 0.44 }),
  );
  wood.finish(
    group,
    "Slatted timber pallets",
    () => new THREE.MeshStandardMaterial({ roughness: 0.87 }),
  );
  cartons.finish(
    group,
    "Taped cartons with labels",
    () =>
      new THREE.MeshStandardMaterial({ map: shippingLabel(), roughness: 0.88 }),
  );
  glow.finish(
    group,
    "Recessed aisle and dock lights",
    () => new THREE.MeshBasicMaterial({ toneMapped: false }),
  );
  return group;
}
