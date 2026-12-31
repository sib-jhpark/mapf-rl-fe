import { fulfillmentCells } from "../../domain/map/fulfillment.ts";
import { fulfillmentFixtures } from "../training/fulfillmentStage.ts";
import { paintFulfillment } from "../training/fulfillmentPaint.ts";
import { paintEdges } from "./edges.ts";
import { grids } from "../training/experimentMap.ts";
import { facilityLayout } from "./facilityLayout.ts";
import * as THREE from "three/webgpu";
import { maxTrainingCells } from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "./three/coordinates.ts";
import type { WarehouseAssets } from "./warehouseAssets.ts";
import { rackHeight } from "../training/tracking.ts";
import { trainingBounds } from "./geometry.ts";
import { paintLoops, previewGeometry } from "../training/previewLanes.ts";
import { equipmentAt, lines } from "../training/centerLayout.ts";
import { paintCenter } from "../training/centerPaint.ts";
import { centerFixtures } from "../training/centerEquipment.ts";

type Brush = CanvasRenderingContext2D;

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

function floor(
  w: number,
  h: number,
  occupied: (x: number, z: number) => boolean,
  preview: boolean,
  assets: WarehouseAssets,
  center: boolean,
  fulfillment: boolean,
) {
  const density = Math.min(108, 3072 / Math.max(w, h));
  const ctx = brush(Math.ceil(w * density), Math.ceil(h * density));
  const rng = randomStream();

  ctx.save();
  // Canvas top is north. Draw in metres from the north-west slab corner.
  ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);
  ctx.fillStyle = "#b8c2cd";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = "luminosity";
  ctx.globalAlpha = 0.68;
  for (let x = 0; x < w; x += 6)
    for (let z = 0; z < h; z += 6)
      ctx.drawImage(assets.albedo.image as HTMLImageElement, x, z, 6, 6);
  ctx.restore();
  for (let z = 0; z < h; z += 3)
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = rng() > 0.5 ? "#edf6ff09" : "#142a3d0b";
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
  // Diffuse pools from the translucent roof lights.
  ctx.save();
  ctx.transform(1, 0, -0.38, 1, 0, 0);
  for (let x = 0; x < w + h * 0.4; x += 8) {
    const light = ctx.createLinearGradient(x, 0, x + 5, 0);
    light.addColorStop(0, "#edf5ff00");
    light.addColorStop(0.42, "#edf5ff66");
    light.addColorStop(1, "#edf5ff00");
    ctx.fillStyle = light;
    ctx.fillRect(x, 0, 5, h);
  }
  ctx.restore();
  ctx.strokeStyle = "#e2f1ff";
  ctx.lineWidth = 0.065;
  ctx.strokeRect(0.14, 0.14, w - 0.28, h - 0.28);
  if (fulfillment) paintFulfillment(ctx, "slab");
  else if (center) paintCenter(ctx);
  else if (preview) paintLoops(ctx, h);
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
      if (
        center &&
        equipmentAt(x, h - 1 - z) &&
        equipmentAt(x, h - 1 - z) !== "bay"
      )
        continue;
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
  ctx.restore();
  function tile(source: THREE.Texture) {
    const t = source.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(w / 6, h / 6);
    t.anisotropy = 4;
    return t;
  }
  const mat = new THREE.MeshStandardMaterial({
    map: texture(ctx),
    normalMap: tile(assets.normal),
    normalScale: new THREE.Vector2(0.28, 0.28),
    aoMap: tile(assets.ao),
    roughnessMap: tile(assets.roughness),
    roughness: 0.85,
    metalness: 0,
  });
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  slab.name = "Honed concrete, lane paint and scanner zones";
  return slab;
}

// One instanced draw per finish, independent of the number of bays.
export class Batch {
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

// Low guardrails separate the service walk from the four transfer pairs.
// Keep all posts outside the slab and leave openings at each belt.
function serviceWalk(steel: Batch) {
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
      }
    }
  }
}

export function createTrainingWarehouse(
  free: [number, number][],
  demo: boolean,
  assets: WarehouseAssets,
  center = false,
) {
  const map = trainingBounds(free);
  const { widthCells: w, heightCells: h } = map;
  const group = new THREE.Group();
  group.name = "AMR training warehouse";
  const layout = facilityLayout(free);
  const fulfillment =
    free === fulfillmentCells || layout?.profile === "fulfillment";
  if (!fulfillment && w * h > maxTrainingCells)
    throw new RangeError("Training floor exceeds the warehouse display budget");
  const cells = new Uint8Array(w * h);
  for (const [x, y] of free) {
    const p = scenePosition(map, { x, y });
    cells[Math.floor(p.z + h / 2) * w + Math.floor(p.x + w / 2)] = 1;
  }
  const occupied = (x: number, z: number) =>
    !fulfillment && x >= 0 && x < w && z >= 0 && z < h && !cells[z * w + x];
  const preview = demo && previewGeometry(w, h, occupied);
  const slab = floor(w, h, occupied, preview, assets, center, fulfillment);
  group.add(slab);
  // Share the north-up editor artwork and keep the edge layer independent of lighting.
  const grid = grids.get(free);
  let edgeLayer: THREE.Mesh | undefined;
  if (grid && (grid.edges?.length || grid.sourceMap)) {
    const size = Math.min(40, Math.floor(2048 / Math.max(w, h)));
    const ctx = brush(w * size, h * size);
    paintEdges(ctx, grid, size, { all: true });
    edgeLayer = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: texture(ctx),
        transparent: true,
        depthWrite: false,
      }),
    );
    edgeLayer.rotation.x = -Math.PI / 2;
    edgeLayer.position.y = 0.008;
    group.add(edgeLayer);
  }
  const steel = new Batch(),
    wood = new Batch(),
    cartons = new Batch();
  const cratePoses: THREE.Matrix4[] = [];
  if (preview) serviceWalk(steel);
  if (center) centerFixtures(group, steel, cartons);
  if (fulfillment) fulfillmentFixtures(steel, wood, cartons);
  if (layout?.profile === "grid") {
    for (const [index, type] of layout.symbols) {
      const tint = {
        pick: 0xfbbf24,
        place: 0x22d3ee,
        buffer: 0xa78bfa,
        charger: 0x4ade80,
      }[type as "pick" | "place" | "buffer" | "charger"];
      if (!tint) continue;
      const x = (index % w) + 0.5 - w / 2,
        z = Math.floor(index / w) + 0.5 - h / 2;
      for (const d of [-0.41, 0.41]) {
        steel.box(tint, x + d, 0.014, z, 0.068, 0.024, 0.89);
        steel.box(tint, x, 0.014, z + d, 0.89, 0.024, 0.068);
      }
    }
  }
  const rng = randomStream();
  const upright = 0x415269,
    rail = 0x457aab,
    slate = 0x374557;
  const kraft = [0xe1c7a8, 0xbda384, 0xd2b891, 0xe9decb, 0xa68770];
  const plastic = [0x436578, 0x465f76, 0x486785, 0x788a9b];
  const detailed = center || w * h - free.length <= 128;

  for (let row = 0; row < h; row++)
    for (let col = 0; col < w; col++) {
      if (!occupied(col, row) || (center && equipmentAt(col, h - 1 - row)))
        continue;
      const x = col + 0.5 - w / 2,
        z = row + 0.5 - h / 2;
      const symbol = layout?.symbols.get(row * w + col);
      if (layout?.profile === "grid" && !symbol) {
        steel.box(0x64748b, x, 0.59, z, 0.98, 1.18, 0.98);
        continue;
      }
      if (symbol === "mobileRack") {
        for (const d of [-0.38, 0.38])
          for (const e of [-0.38, 0.38])
            steel.box(0x0f766e, x + d, 0.5, z + e, 0.06, 1, 0.06);
        for (const y of [0.16, 0.54, 0.94])
          steel.box(0x14b8a6, x, y, z, 0.88, 0.07, 0.88);
        continue;
      }
      const height = symbol === "highBay" ? rackHeight + 1.5 : rackHeight;
      if (symbol === "highBay")
        for (const y of [rackHeight, rackHeight + 0.7]) {
          steel.box(0x2563eb, x, y, z, 0.92, 0.08, 0.9);
          cartons.box(0xe6bc81, x, y + 0.3, z, 0.7, 0.5, 0.72);
        }
      steel.box(slate, x, 0.047, z, 0.93, 0.094, 0.925);
      for (const sign of [-1, 1]) {
        const px = x + sign * 0.449;
        const exposed = !occupied(col + sign, row);
        for (const face of [-1, 1]) {
          const pz = z + face * 0.448;
          steel.box(upright, px, height / 2, pz, 0.057, height, 0.059);
          if (detailed && exposed && !occupied(col, row + face)) {
            steel.box(0xffb22a, px, 0.126, pz, 0.094, 0.252, 0.094);
            steel.box(0x1d2c3d, px, 0.161, pz, 0.097, 0.06, 0.097);
          }
        }
        if (detailed && exposed) {
          for (const face of [-1, 1]) {
            // Bolted end plates at the crossed tie rods.
            for (const y of [0.21, height - 0.15]) {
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
              height / 2,
              z,
              0.032,
              0.033,
              2.28,
              slope * 1.19,
            );
        }
        steel.box(upright, px, height - 0.056, z, 0.052, 0.073, 0.9);
      }
      for (const level of detailed ? [0.118, 0.89, 1.66] : [0.24, 1.14, 1.8]) {
        steel.box(0x4d6275, x, level, z, 0.853, 0.038, 0.865);
        for (const sign of [-1, 1]) {
          const pz = z + sign * 0.441;
          steel.box(rail, x, level, pz, 0.865, 0.072, 0.053);
          if (detailed && !occupied(col, row + sign)) {
            steel.box(
              0xe9f1fb,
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
        if (detailed && crate && cratePoses.length < 16 && level > 1.5) {
          cratePoses.push(
            new THREE.Matrix4()
              .makeScale(1.44, 1.44, 1.44)
              .setPosition(x, bottom, z),
          );
        } else if (detailed && crate) {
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
              const size = detailed ? 0.32 + 0.29 * rng() : 0.49;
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
    }
  if (cratePoses.length) {
    const { geometry, material } = assets.crate;
    const plastic = material.clone();
    plastic.map = material.map!.clone();
    plastic.normalMap = material.normalMap!.clone();
    plastic.roughnessMap =
      plastic.metalnessMap =
      plastic.aoMap =
        material.roughnessMap!.clone();
    const crates = new THREE.InstancedMesh(
      geometry.clone(),
      plastic,
      cratePoses.length,
    );
    cratePoses.forEach((m, i) => crates.setMatrixAt(i, m));
    crates.castShadow = crates.receiveShadow = true;
    group.add(crates);
  }
  const { roof, yard } = hall(
    w,
    h,
    group,
    steel,
    wood,
    cartons,
    rng,
    assets,
    center,
    fulfillment,
  );
  steel.finish(
    group,
    "Steel uprights, beams and end stations",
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
  return { group, roof, yard, edgeLayer, concrete: slab.material };
}

// Beyond the simulation boundary all dimensions are scenery in metres.
// Roof and shell are a cutaway in overview, so they never cast into the
// cached shadow map or occlude the robot work area from above.
function hall(
  w: number,
  h: number,
  group: THREE.Group,
  steel: Batch,
  wood: Batch,
  cartons: Batch,
  rng: () => number,
  assets: WarehouseAssets,
  center: boolean,
  fulfillment: boolean,
) {
  const roof = new THREE.Group();
  group.add(roof);
  const shell = new Batch(),
    fixtures = new Batch(),
    logistics = new Batch();
  const halfW = w / 2 + (fulfillment ? 1 : center ? 5 : 14),
    halfD = h / 2 + (fulfillment ? 0 : center ? 6 : 16);
  const iron = 0x415269,
    zinc = 0xa4b3c6,
    beam = 0x416c94,
    yellow = 0xe9b936;
  const concrete = assets.albedo.clone();
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping;
  concrete.repeat.set(halfW / 3, halfD / 3);
  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfD * 2 + (fulfillment ? 21 : 0)),
    new THREE.MeshStandardMaterial({
      map: concrete,
      roughness: 0.72,
    }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.position.y = fulfillment ? -0.08 : -0.018;
  slab.receiveShadow = true;
  group.add(slab);
  shell.box(0xc6d3df, 0, 12.12, 0, halfW * 2, 0.2, halfD * 2);
  for (let x = -halfW + 2; x < halfW; x += 5) {
    for (const y of [10.65, 11.92])
      shell.box(iron, x, y, 0, 0.17, 0.17, halfD * 2);
    for (let z = -halfD; z < halfD - 2; z += 2) {
      shell.box(
        iron,
        x,
        11.3,
        z + 1,
        0.08,
        0.08,
        2.39,
        Math.round((z + halfD) / 2) % 2 ? 0.58 : -0.58,
      );
    }
    shell.box(0xaf3926, x + 0.32, 10.54, 0, 0.081, 0.081, halfD * 2);
    for (let z = -halfD + 3; z < halfD; z += 6) {
      fixtures.box(0xf1f7ff, x + 2.5, 11.96, z, 1.65, 0.05, 5.65);
      shell.box(iron, x, 10.41, z, 0.56, 0.16, 2.61);
      fixtures.box(0xf5f9ff, x, 10.31, z, 0.48, 0.045, 2.5);
      shell.box(0xaf3926, x + 0.32, 10.36, z, 0.04, 0.36, 0.04);
      shell.box(zinc, x + 0.32, 10.18, z, 0.15, 0.028, 0.15);
    }
  }
  function pallet(x: number, y: number, z: number, width: number) {
    wood.box(0xb78a59, x, y + 0.065, z, width, 0.13, 1.02);
    const height = 0.64 + rng() * 0.37;
    const n = rng() > 0.55 ? 1 : 2;
    for (let i = 0; i < n; i++)
      cartons.box(
        rng() > 0.45 ? 0xe0b47f : 0xc2905d,
        x - width / 2 + ((i + 0.5) * width) / n,
        y + 0.13 + height / 2,
        z,
        width / n - 0.065,
        height,
        0.97,
      );
  }
  function bay(x: number, z: number) {
    for (const side of [-1, 1]) {
      for (const sign of [-1, 1])
        logistics.box(
          iron,
          x + side * 1.23,
          3.95,
          z + sign * 0.56,
          0.105,
          7.9,
          0.105,
        );
      for (let i = 0; i < 6; i++)
        logistics.box(
          beam,
          x,
          0.14 + i * 1.32,
          z + side * 0.55,
          2.5,
          0.128,
          0.1,
        );
    }
    for (let i = 0; i < 6; i++)
      for (const dx of [-0.58, 0.58]) {
        if (rng() > 0.09) pallet(x + dx, 0.205 + i * 1.32, z, 1.11);
      }
  }
  for (const side of [-1, 1]) {
    for (const dx of [1, 3.8, 4.08]) {
      logistics.box(
        yellow,
        side * (w / 2 + dx),
        -0.009,
        0,
        0.085,
        0.009,
        h + 6,
      );
    }
    for (const dz of [2.1, 4.44]) {
      logistics.box(yellow, 0, -0.009, side * (h / 2 + dz), w + 8, 0.009, 0.08);
    }
    for (let x = -w / 2; x < w / 2; x += 3) {
      logistics.box(
        0xe1e9f2,
        x,
        -0.009,
        side * (h / 2 + 3.28),
        1.4,
        0.009,
        0.082,
      );
    }
    shell.box(0xa7b5c4, side * halfW, 6, 0, 0.2, 12, halfD * 2);
    if (fulfillment) {
      for (const door of [-44.5, -14.5, 15.5, 45.5]) {
        shell.box(iron, door, 4.4, side * halfD, 4, 0.28, 0.25);
        for (const sign of [-1, 1])
          shell.box(
            yellow,
            door + sign * 1.9,
            2.14,
            side * halfD,
            0.19,
            4.28,
            0.32,
          );
      }
      continue;
    }
    const doors = center
      ? lines
          .flatMap(({ door }) => [door + 0.5 - w / 2, w / 2 - 0.5 - door])
          .sort((a, b) => a - b)
      : [];
    let start = -halfW;
    for (const door of doors) {
      const end = door - 0.95;
      shell.box(
        0xbac6d1,
        (start + end) / 2,
        6,
        side * halfD,
        end - start,
        12,
        0.2,
      );
      shell.box(0xbac6d1, door, 7, side * halfD, 1.9, 10, 0.2);
      shell.box(yellow, door, 2, side * halfD, 2, 0.12, 0.35);
      for (const edge of [-1, 1])
        shell.box(iron, door + edge * 0.9, 1, side * halfD, 0.12, 2, 0.35);
      start = door + 0.95;
    }
    shell.box(
      0xbac6d1,
      (start + halfW) / 2,
      6,
      side * halfD,
      halfW - start,
      12,
      0.2,
    );
    for (let x = -halfW + 3; x < halfW; x += 6) {
      if (doors.some((door) => Math.abs(x - door) < 3.4)) continue;
      const back = side * halfD;
      fixtures.box(0xf0f6ff, x, 8.6, back - side * 0.12, 5.74, 2.47, 0.05);
      shell.box(iron, x, 2.51, back - side * 0.18, 4.4, 5.02, 0.21);
      for (let i = 0; i < 24; i++)
        shell.box(
          zinc,
          x,
          0.1 + i * 0.19,
          back - side * 0.31,
          3.86,
          0.18,
          0.08,
        );
      for (const dx of [-2.18, 2.18])
        shell.box(yellow, x + dx, 0.6, back - side * 0.78, 0.19, 1.2, 0.19);
      pallet(x, 0, back - side * 2.2, 1.2);
    }
    for (let z = -halfD + 3; z < halfD; z += 6) {
      fixtures.box(0xf0f6ff, side * (halfW - 0.12), 8.6, z, 0.05, 2.47, 5.76);
      shell.box(iron, side * (halfW - 0.3), 6, z - 3, 0.35, 12, 0.35);
    }
    if (center) continue;
    // Tall reserve aisles, with a cross aisle to the shutter doors.
    for (let x = -halfW + 2; x < halfW - 1.25; x += 2.56) {
      if (Math.abs(x) < 2) continue;
      for (const dz of [5.5, 9]) bay(x, side * (h / 2 + dz));
    }
    for (let z = -h / 2; z < h / 2; z += 1.32)
      for (const dx of [6.3, 10.5]) {
        bay(side * (w / 2 + dx), z);
      }
    const line = side * (w / 2 + 1.5);
    for (const d of [-0.45, 0.45])
      steel.box(iron, line + d, 0.85, 0, 0.07, 0.2, h);
    for (let z = -h / 2 + 0.08; z < h / 2; z += 0.12)
      steel.box(zinc, line, 0.88, z, 0.85, 0.092, 0.088);
    for (let z = -h / 2 + 1; z < h / 2; z += 3) {
      for (const dx of [-0.45, 0.45]) {
        steel.box(iron, line + dx, 0.42, z, 0.08, 0.84, 0.08);
        steel.box(iron, line + dx, 1.34, z, 0.08, 1.04, 0.12);
      }
      steel.box(yellow, line, 1.89, z, 1.03, 0.12, 0.14);
      steel.box(0x242422, line, 1.78, z, 0.23, 0.14, 0.14);
      cartons.box(0xcf9e68, line, 1.13, z + 0.2, 0.54, 0.4, 0.45);
      const station = line + side * 1.42;
      wood.box(0xbc986f, station, 0.94, z, 1.32, 0.09, 2);
      for (const dx of [-0.56, 0.56])
        for (const dz of [-0.85, 0.85])
          steel.box(iron, station + dx, 0.46, z + dz, 0.09, 0.92, 0.09);
      steel.box(iron, station, 1.25, z + 0.64, 0.055, 0.52, 0.055);
      steel.box(0x282a28, station, 1.54, z + 0.64, 0.51, 0.32, 0.065);
      cartons.box(0xd6b08e, station, 1.19, z - 0.35, 0.47, 0.42, 0.59);
    }
  }
  shell.finish(
    roof,
    "12 m trusses, fire mains and dock shutters",
    () => new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.18 }),
  );
  fixtures.finish(
    roof,
    "Skylights and strip lighting",
    () => new THREE.MeshBasicMaterial({ toneMapped: false }),
  );
  logistics.finish(
    group,
    "Reserve storage",
    () => new THREE.MeshStandardMaterial({ roughness: 0.59, metalness: 0.29 }),
  );
  for (const part of roof.children) part.castShadow = false;
  return { roof, yard: slab.material };
}
