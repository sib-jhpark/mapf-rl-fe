import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Brush = CanvasRenderingContext2D;

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

function finish(ctx: Brush) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = THREE.RepeatWrapping;
  return new THREE.MeshBasicMaterial({ map, toneMapped: false });
}

// One tiled elevation. Paint distant details into the albedo once, so the
// loading doors, vents and upper glazing cost no per-frame lights or geometry.
function elevation() {
  const c = surface(1536, 640);
  const rect = (
    color: string | CanvasGradient,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const gradient = (top: number, bottom: number, ...stops: string[]) => {
    const g = c.createLinearGradient(0, top, 0, bottom);
    stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
    return g;
  };
  rect(
    gradient(0, 640, "#1e3546", "#b0c3cf", "#748696", "#41505c"),
    0,
    0,
    1536,
    640,
  );
  for (let i = 0; i < 1536; i += 16) {
    rect("#12273b33", i, 0, 3, 620);
    rect("#d9f6ff22", i + 3, 0, 2, 620);
  }
  rect("#1b2e3c", 0, 82, 1536, 151);
  const panes = gradient(88, 226, "#7eaccb", "#dfedfa", "#fffcdf");
  for (let i = 0; i < 1536; i += 64) {
    rect(panes, i + 4, 88, 59, 137);
    rect("#ddefff55", i + 6, 91, 6, 132);
    rect("#475762", i, 152, 64, 5);
    rect("#d9e3eb", i, 157, 64, 2);
  }
  rect(gradient(235, 296, "#142737a6", "#20364400"), 0, 235, 1536, 61);
  rect("#354959", 0, 453, 1536, 187);
  rect("#ffb644", 0, 450, 1536, 4);
  rect("#1a2732", 0, 594, 1536, 46);
  // Opaque overhead beams, cable trays and utility pipes.
  for (const [y, h] of [
    [26, 22],
    [227, 15],
    [291, 7],
  ]) {
    rect("#1c303e", 0, y, 1536, h);
    rect("#778e9f", 0, y, 1536, 3);
    rect("#0f1826", 0, y + h - 3, 1536, 3);
  }
  rect(gradient(266, 276, "#75331e", "#ff9851", "#812f1e"), 0, 266, 1536, 10);
  for (let x = 0; x < 1536; x += 512) {
    if (x !== 512) {
      // Shutter and its inset inspection windows.
      rect("#14222c", x + 79, 331, 360, 309);
      rect(
        gradient(344, 632, "#313d49", "#93a6b6", "#455463"),
        x + 98,
        343,
        321,
        282,
      );
      for (let y = 345; y < 625; y += 13) {
        rect("#a2b1bf88", x + 99, y, 320, 2);
        rect("#1727378c", x + 99, y + 2, 320, 2);
      }
      for (let i = 0; i < 4; i++) {
        rect("#23313d", x + 116 + i * 75, 438, 59, 41);
        rect(
          gradient(443, 474, "#a6d4e7", "#344b64"),
          x + 121 + i * 75,
          443,
          49,
          30,
        );
      }
      rect("#f4ae3f", x + 90, 338, 335, 4);
      rect("#fff3cf", x + 175, 314, 168, 6);
      rect("#cad9e4", x + 85, 344, 5, 265);
      rect("#cad9e4", x + 426, 344, 5, 265);
    } else {
      for (let i = 0; i < 4; i++) {
        const u = x + 70 + 95 * i;
        rect("#273949", u, 375, 88, 218);
        rect("#a5b2b9", u + 3, 378, 82, 208);
        for (let j = 0; j < 9; j++) rect("#3e5366", u + 18, 398 + j * 5, 52, 3);
        rect("#202f3b", u + 65, 485, 8, 33);
        rect("#f5b93d", u + 20, 459, 32, 13);
      }
    }
    for (const u of [x + 69, x + 443]) {
      rect("#1b2732", u - 6, 531, 20, 109);
      for (let j = 0; j < 3; j++) rect("#ffb637", u - 6, 538 + j * 34, 20, 19);
      rect("#fff2c4", u - 6, 531, 20, 4);
    }
    rect("#192d3e4a", x, 0, 47, 640);
    rect("#1c2e3d", x, 0, 28, 640);
    rect("#637c8d", x + 4, 0, 17, 640);
    rect("#9cb0b7", x + 19, 0, 5, 640);
    rect("#12202c", x, 508, 34, 132);
    rect("#f1a638", x + 3, 517, 27, 104);
    for (let i = 0; i < 4; i++) rect("#232e3d", x + 3, 524 + 26 * i, 27, 10);
  }
  rect(gradient(547, 640, "#06142500", "#08131fc2"), 0, 547, 1536, 93);
  return finish(c);
}

// Keep decorative surroundings outside the true map. The four inward-facing
// panels cull the near wall automatically when orbiting outside the building.
export function createFactoryHall(w: number, h: number) {
  const group = new THREE.Group();
  group.name = "Exterior of simulation bounds";
  const margin = 5;
  const width = w + margin * 2,
    depth = h + margin * 2;
  const height = 7.5;
  const walls: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const length = i % 2 ? depth : width;
    const offset = i % 2 ? width : depth;
    const panel = new THREE.PlaneGeometry(length, height);
    const uv = panel.attributes.uv;
    for (let j = 0; j < uv.count; j++) uv.setX(j, (uv.getX(j) * length) / 18);
    walls.push(
      panel
        .translate(0, height / 2 - 0.04, -offset / 2)
        .rotateY((i * Math.PI) / 2),
    );
  }
  group.add(new THREE.Mesh(mergeGeometries(walls), elevation()));
  for (const wall of walls) wall.dispose();

  // A single static apron with a soft wall shadow and worn perimeter paint.
  const scale = Math.min(58, 2048 / Math.max(width, depth));
  const c = surface(Math.ceil(width * scale), Math.ceil(depth * scale));
  c.scale(c.canvas.width / width, c.canvas.height / depth);
  c.fillStyle = "#344653";
  c.fillRect(0, 0, width, depth);
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? depth : width;
    const shadow = c.createLinearGradient(0, 0, 0, margin);
    ["#101e2a", "#405362", "#596b75", "#384952", "#101e2a"].forEach((v, j) =>
      shadow.addColorStop(j / 4, v),
    );
    c.fillStyle = shadow;
    c.fillRect(0, 0, side, margin);
    c.fillStyle = "#c8d1ce80";
    c.fillRect(0, 2.75, side, 0.054);
    c.fillRect(0, 3.69, side, 0.048);
    for (let x = 0; x < side; x += 3) {
      c.fillStyle = "#0d1d2960";
      c.fillRect(x, 0, 0.028, margin);
      c.fillStyle = "#f4ba4b";
      c.fillRect(x + 0.1, 2.58, 2.15, 0.075);
    }
    c.fillStyle = "#172a38";
    c.fillRect(margin - 1, 3.98, side - 2 * margin + 2, 0.28);
    c.save();
    c.transform(1, 0, -0.7, 1, 0, 0);
    c.fillStyle = "#d89e3d";
    for (let x = margin - 1; x < side - margin + 0.8; x += 0.42)
      c.fillRect(x + 2.8, 4, 0.19, 0.238);
    c.restore();
    c.translate(side, 0);
    c.rotate(Math.PI / 2);
  }
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    finish(c),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  group.add(apron);
  return group;
}

// Bake fixed window light into the concrete before painting any route or
// safety markings. Coordinates here are in metres from the north-west corner.
export function clerestoryLight(c: Brush, w: number, h: number) {
  // Exceptionally long or narrow rasters do not resolve individual panes.
  if (Math.max(w, h) > 180) return;
  c.save();
  c.transform(1, 0, -0.38, 1, h * 0.38, 0);
  const daylight = c.createLinearGradient(0, 0, 0, h);
  daylight.addColorStop(0, "#fff1cc00");
  daylight.addColorStop(0.46, "#fff3d814");
  daylight.addColorStop(1, "#ffeed052");
  c.fillStyle = daylight;
  for (let x = -h * 0.38; x < w; x += 6) {
    for (let pane = 0; pane < 4; pane++) {
      const u = x + pane * 1.26;
      for (let z = 0; z < h; z += 3.3) {
        c.fillRect(u, z, 1.18, 3.16);
      }
    }
  }
  c.restore();
}
