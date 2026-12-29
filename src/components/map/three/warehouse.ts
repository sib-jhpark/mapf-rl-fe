import * as THREE from "three/webgpu";
import { clerestoryLight, createFactoryHall } from "./factoryHall.ts";
import type { RasterMap } from "../../../domain/map/types.ts";
import { cellPosition } from "./coordinates.ts";

type Bay = NonNullable<RasterMap["stationCatalog"]>[number]["type"] | "buffer";
type Brush = CanvasRenderingContext2D;

const paint = {
  pick: "#ffc060",
  place: "#63d8ff",
  charger: "#8bf8a9",
  buffer: "#b1abff",
};

function randomStream(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function canvas(width: number, height = width): Brush {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return surface.getContext("2d")!;
}

function colorMap(ctx: Brush) {
  const texture = new THREE.CanvasTexture(ctx.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// Fine aggregate, burnished patches and hairline scuffs in a repeatable concrete tile.
function concrete() {
  const tile = canvas(512);
  const rand = randomStream(173);
  tile.fillStyle = "#999999";
  tile.fillRect(0, 0, 512, 512);
  for (const size of [12, 42, 128, 512]) {
    const layer = canvas(size);
    const pixels = layer.createImageData(size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const gray = 70 + 160 * rand();
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
      pixels.data[i + 3] = 255;
    }
    layer.putImageData(pixels, 0, 0);
    tile.globalAlpha = size === 512 ? 0.33 : 0.21;
    tile.drawImage(layer.canvas, 0, 0, 512, 512);
  }
  tile.globalAlpha = 0.11;
  tile.lineWidth = 0.85;
  for (let i = 0; i < 130; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    tile.strokeStyle = i % 3 ? "#222222" : "#eeeeee";
    tile.beginPath();
    tile.moveTo(x, y);
    tile.lineTo(x + rand() * 23, y + rand() * 7 - 3);
    tile.stroke();
  }
  return tile.canvas;
}

function bayMark(ctx: Brush, type: Bay, name: string) {
  const ink = paint[type];
  ctx.save();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.19;
  ctx.fillRect(-0.425, -0.425, 0.85, 0.85);
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 0.024;
  if (type === "buffer") ctx.setLineDash([0.09, 0.055]);
  ctx.strokeRect(-0.425, -0.425, 0.85, 0.85);
  ctx.setLineDash([]);
  ctx.fillStyle = "#162434";
  ctx.fillRect(-0.41, 0.174, 0.82, 0.225);
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 0.156px monospace";
  const id =
    name.match(/\b[A-Z]+-\d+\b/)?.[0] ??
    name.replace(/^(Charger-|Buffer )/i, "");
  ctx.fillText(id, 0, 0.293, 0.75);

  ctx.translate(0, -0.107);
  ctx.lineJoin = "round";
  ctx.lineWidth = 0.048;
  ctx.beginPath();
  if (type === "charger") {
    ctx.moveTo(-0.04, -0.21);
    ctx.lineTo(-0.145, 0.034);
    ctx.lineTo(-0.018, 0.034);
    ctx.lineTo(-0.066, 0.212);
    ctx.lineTo(0.166, -0.071);
    ctx.lineTo(0.042, -0.071);
    ctx.lineTo(0.104, -0.21);
    ctx.fill();
  } else if (type === "buffer") {
    ctx.arc(0, 0, 0.19, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillRect(-0.077, -0.084, 0.051, 0.168);
    ctx.fillRect(0.026, -0.084, 0.051, 0.168);
  } else {
    const tip = type === "pick" ? -0.207 : 0.09;
    const shoulder = tip + (type === "pick" ? 0.126 : -0.126);
    ctx.moveTo(-0.21, 0.036);
    ctx.lineTo(-0.21, 0.18);
    ctx.lineTo(0.21, 0.18);
    ctx.lineTo(0.21, 0.036);
    ctx.moveTo(-0.127, shoulder);
    ctx.lineTo(0, tip);
    ctx.lineTo(0.127, shoulder);
    ctx.moveTo(0, -0.207);
    ctx.lineTo(0, 0.09);
    ctx.stroke();
  }
  ctx.restore();
}

function floorSurface(map: RasterMap) {
  const { widthCells: w, heightCells: h, resolutionMeters: unit } = map;
  const density = Math.min(112, 3072 / Math.max(w, h));
  const ctx = canvas(Math.ceil(w * density), Math.ceil(h * density));
  const grain = concrete();
  const { width, height } = ctx.canvas;
  const random = randomStream(977);
  ctx.save();
  ctx.scale(width / w, height / h);
  ctx.fillStyle = "#536471";
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 3) {
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = random() > 0.5 ? "#d6eaff08" : "#0c192810";
      ctx.fillRect(x, y, 3, 3);
      ctx.lineWidth = 0.012;
      ctx.strokeStyle = "#0e182a80";
      ctx.strokeRect(x, y, 3, 3);
      ctx.strokeStyle = "#c6d8e128";
      ctx.strokeRect(x + 0.017, y + 0.017, 2.966, 2.966);
    }
  }
  ctx.save();
  ctx.scale(1 / unit, 1 / unit);
  clerestoryLight(ctx, w * unit, h * unit);
  ctx.restore();
  ctx.lineWidth = 0.047;
  ctx.strokeStyle = "#e9b851";
  ctx.strokeRect(0.094, 0.094, w - 0.188, h - 0.188);
  ctx.fillStyle = "#daeafa55";
  for (let x = 1; x < w; x++) {
    for (let y = 1; y < h; y++) {
      ctx.fillRect(x - 0.062, y - 0.009, 0.124, 0.018);
      ctx.fillRect(x - 0.009, y - 0.062, 0.018, 0.124);
    }
  }

  // The plane faces +Y. Canvas top corresponds to the north edge of the raster.
  ctx.translate(w / 2, h / 2);
  const contact = ctx.createRadialGradient(0, 0, 0.28, 0, 0, 0.95);
  contact.addColorStop(0, "#061324db");
  contact.addColorStop(0.45, "#07111f86");
  contact.addColorStop(1, "#0b162300");
  const sides = [
    [1, 0],
    [0, -1],
    [-1, 0],
    [0, 1],
  ];
  map.cells.forEach((cell, index) => {
    if (cell !== 1) return;
    const col = index % w;
    const row = Math.floor(index / w);
    const { x, z } = cellPosition(map, col, row);
    ctx.save();
    ctx.translate(x / unit, z / unit);
    ctx.fillStyle = contact;
    ctx.fillRect(-0.95, -0.95, 1.9, 1.9);
    for (const [dx, dy] of sides) {
      const c = col + dx;
      const r = row + dy;
      if (c >= 0 && c < w && r >= 0 && r < h && !map.cells[r * w + c]) {
        ctx.fillStyle = "#edb74ade";
        ctx.fillRect(0.486, -0.5, 0.037, 1);
        if (dy !== 0) {
          ctx.fillStyle = "#131f2c";
          ctx.fillRect(0.409, -0.485, 0.077, 0.97);
          ctx.fillStyle = "#eeb74d";
          ctx.save();
          ctx.transform(1, 0.65, 0, 1, 0, -0.3);
          for (let i = -4; i <= 4; i++) {
            ctx.fillRect(0.41, i * 0.104, 0.076, 0.047);
          }
          ctx.restore();
        }
      }
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  });
  function mark(column: number, row: number, type: Bay, name: string) {
    const { x, z } = cellPosition(map, column, row);
    ctx.save();
    ctx.translate(x / unit, z / unit);
    bayMark(ctx, type, name);
    ctx.restore();
  }
  map.stationCatalog?.forEach((s) => mark(s.column, s.row, s.type, s.name));
  map.bufferCatalog?.buffers.forEach((b) =>
    mark(b.column, b.row, "buffer", b.name),
  );
  ctx.restore();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = ctx.createPattern(grain, "repeat")!;
  ctx.fillRect(0, 0, width, height);

  const finish = new THREE.CanvasTexture(grain);
  finish.wrapS = finish.wrapT = THREE.RepeatWrapping;
  finish.repeat.set((w * unit) / 4, (h * unit) / 4);
  const material = new THREE.MeshStandardMaterial({
    map: colorMap(ctx),
    roughnessMap: finish,
    roughness: 0.82,
    metalness: 0.05,
    bumpMap: finish,
    bumpScale: 0.006,
  });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w * unit, h * unit),
    material,
  );
  floor.name = "Polished concrete and station paint";
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}

function cartonWrap() {
  const ctx = canvas(256);
  const random = randomStream(713);
  const kraft = ctx.createLinearGradient(0, 0, 0, 256);
  kraft.addColorStop(0, "#ffefd6");
  kraft.addColorStop(0.08, "#f2e3cb");
  kraft.addColorStop(0.9, "#d6c7b0");
  kraft.addColorStop(1, "#9e907c");
  ctx.fillStyle = kraft;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#826f5c";
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, 256, 256);
  for (let i = 0; i < 750; i++) {
    ctx.fillStyle = i % 2 ? "#63472722" : "#fff9eb44";
    ctx.fillRect(random() * 256, random() * 256, 2, 1);
  }
  ctx.fillStyle = "#b08a56a0";
  ctx.fillRect(111, 0, 34, 256);
  ctx.fillStyle = "#705c4499";
  ctx.fillRect(127, 0, 2, 256);
  ctx.fillStyle = "#fffdf4";
  ctx.fillRect(147, 26, 88, 68);
  ctx.fillStyle = "#302f30";
  ctx.fillRect(153, 32, 41, 7);
  ctx.fillRect(153, 46, 69, 3);
  for (let x = 153; x < 226; x += 3 + Math.round(random() * 2)) {
    ctx.fillRect(x, 56, random() * 2 + 1, 29);
  }
  return colorMap(ctx);
}

// Pack all static boxes of one finish into a single draw.
class Parts {
  private matrices: THREE.Matrix4[] = [];
  private colors: number[] = [];

  box(
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    tilt = 0,
  ) {
    const matrix = new THREE.Matrix4().makeRotationZ(tilt);
    matrix.scale(new THREE.Vector3(width, height, depth));
    matrix.setPosition(x, y, z);
    this.matrices.push(matrix);
    this.colors.push(color);
  }

  addTo(
    parent: THREE.Group,
    name: string,
    finish: () => THREE.MeshStandardMaterial,
  ) {
    if (!this.matrices.length) return;
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      finish(),
      this.matrices.length,
    );
    mesh.name = name;
    const color = new THREE.Color();
    this.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.setHex(this.colors[i]));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    parent.add(mesh);
  }
}

function addRacks(map: RasterMap, steel: Parts, cartons: Parts) {
  const { widthCells: w, heightCells: h, resolutionMeters: unit } = map;
  const uprights = 0x284560;
  const beam = 0xd87029;
  const boxes = [0xe2bf90, 0xc99a69, 0xd5b389, 0xe5d9be, 0xc99a69, 0x98abb8];
  map.cells.forEach((blocked, index) => {
    if (blocked !== 1) return;
    const column = index % w;
    const row = Math.floor(index / w);
    const center = cellPosition(map, column, row);
    const x = center.x / unit;
    const z = center.z / unit;
    const rand = randomStream((index + 1) * 25247);
    steel.box(0x1d2b39, x, 0.052, z, 0.9, 0.104, 0.905);
    for (const side of [-1, 1]) {
      const end = row - side;
      const exposed = end < 0 || end >= h || !map.cells[end * w + column];
      for (const face of [-1, 1]) {
        const px = x + face * 0.425;
        const pz = z + side * 0.454;
        steel.box(uprights, px, 0.532, pz, 0.047, 1.064, 0.046);
        if (exposed) {
          steel.box(0xf0a62a, px, 0.106, pz, 0.078, 0.212, 0.078);
          steel.box(0x263847, px, 0.151, pz, 0.082, 0.034, 0.082);
        }
      }
      if (exposed) {
        for (const slope of [-1, 1]) {
          steel.box(
            0x8292a0,
            x,
            0.584,
            z + side * 0.45,
            1.137,
            0.025,
            0.023,
            (slope * Math.PI) / 4,
          );
        }
      }
    }
    for (const level of [0.118, 0.565, 1.012]) {
      steel.box(0x435565, x, level, z, 0.84, 0.04, 0.875);
      for (const side of [-1, 1]) {
        steel.box(beam, x + side * 0.426, level, z, 0.045, 0.064, 0.872);
      }
      if (level > 1 && rand() < 0.55) continue;
      const count = rand() < 0.37 ? 1 : 2;
      const spacing = 0.8 / count;
      for (let i = 0; i < count; i++) {
        const height = (level > 1 ? 0.145 : 0.235) + 0.105 * rand();
        const tint = boxes[Math.floor(rand() * boxes.length)];
        cartons.box(
          tint,
          x + (rand() - 0.5) * 0.06,
          level + 0.02 + height / 2,
          z - 0.4 + spacing * (i + 0.5),
          0.61 + rand() * 0.12,
          height,
          spacing - 0.034 - rand() * 0.056,
        );
      }
    }
  });
}

export function createWarehouse(map: RasterMap): THREE.Group {
  const warehouse = new THREE.Group();
  warehouse.name = "Warehouse";
  warehouse.add(
    floorSurface(map),
    createFactoryHall(
      map.widthCells * map.resolutionMeters,
      map.heightCells * map.resolutionMeters,
    ),
  );
  const structure = new THREE.Group();
  structure.scale.setScalar(map.resolutionMeters);
  const steel = new Parts();
  const cartons = new Parts();
  const { widthCells: w, heightCells: h } = map;
  steel.box(0x263747, 0, -0.162, 0, w + 0.34, 0.31, h + 0.34);
  steel.box(0x111e2b, 0, -0.35, 0, w + 0.2, 0.08, h + 0.2);
  // Curbs lie outside the map, including at perimeter workstations.
  for (const sign of [-1, 1]) {
    const x = sign * (w / 2 + 0.075);
    const z = sign * (h / 2 + 0.075);
    steel.box(0x74828b, x, 0.058, 0, 0.15, 0.136, h);
    steel.box(0x74828b, 0, 0.058, z, w + 0.3, 0.136, 0.15);
    for (let c = 0; c < w; c++) {
      steel.box(0xf1b741, c + 0.5 - w / 2, 0.13, z, 0.43, 0.012, 0.11);
    }
    for (let r = 0; r < h; r++) {
      steel.box(0xf1b741, x, 0.13, r + 0.5 - h / 2, 0.11, 0.012, 0.43);
    }
  }
  addRacks(map, steel, cartons);
  steel.addTo(
    structure,
    "Powder-coated steel",
    () => new THREE.MeshStandardMaterial({ metalness: 0.43, roughness: 0.44 }),
  );
  cartons.addTo(
    structure,
    "Packed cartons",
    () =>
      new THREE.MeshStandardMaterial({ map: cartonWrap(), roughness: 0.88 }),
  );
  warehouse.add(structure);
  return warehouse;
}
