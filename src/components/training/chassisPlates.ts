import * as THREE from "three/webgpu";
import { markChassis } from "./silhouette.ts";
import { maxTrainingRobots } from "../../contracts/adapters/localTraining.ts";

// Atlas of enamel number plates. The same mark is legible from either side
// and above. Slot numbers are presentation IDs, never physical serial numbers.
function buildAtlas() {
  const c = document.createElement("canvas");
  c.width = 10 * 192;
  c.height = Math.ceil(maxTrainingRobots / 10) * 32;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "900 23px sans-serif";
  for (let i = 0; i < maxTrainingRobots; i++) {
    g.save();
    g.translate((i % 10) * 192, Math.floor(i / 10) * 32);
    g.fillStyle = "#141f2a";
    g.fillRect(0, 0, 192, 32);
    g.fillStyle = "#c6d3da";
    g.fillRect(1, 1, 190, 1);
    g.fillStyle = "#f5fbff";
    g.fillText("AMR  " + String(i + 1).padStart(2, "0"), 96, 17);
    g.fillStyle = "#39845b";
    g.fillRect(2, 28, 188, 2);
    g.transform(1, 0, -0.45, 1, 7, 0);
    g.fillStyle = "#ffbc43";
    for (const x of [11, 21, 31, 152, 162, 172]) g.fillRect(x, 5, 6, 20);
    g.restore();
  }
  const atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

export function chassisPlates() {
  // From the MiR250 mesh: the side fairing is at +/- 272 mm, the top
  // insert is at 297.5 mm. Stay clear of the 560 mm moving lift platform.
  const corners = [
    [-0.164, 0.225, 0.274],
    [0.164, 0.225, 0.274],
    [0.164, 0.279, 0.274],
    [-0.164, 0.279, 0.274],
    [0.164, 0.225, -0.274],
    [-0.164, 0.225, -0.274],
    [-0.164, 0.279, -0.274],
    [0.164, 0.279, -0.274],
    [-0.348, 0.299, -0.152],
    [-0.348, 0.299, 0.152],
    [-0.296, 0.299, 0.152],
    [-0.296, 0.299, -0.152],
  ];
  const n = corners.length * maxTrainingRobots;
  const positions = new THREE.BufferAttribute(
    new Float32Array(n * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const normals = new THREE.BufferAttribute(
    new Float32Array(n * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(n * 2), 2).setUsage(
    THREE.DynamicDrawUsage,
  );
  const faces = [];
  for (let i = 0; i < n; i += 4) faces.push(i, i + 1, i + 2, i, i + 2, i + 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("normal", normals);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ map: buildAtlas(), toneMapped: false }),
  );
  // The enamel is part of the visible robot. Exclude it from the
  // hidden-body pass even where it stands proud of the powder coat.
  mesh.renderOrder = 1;
  markChassis(mesh.material);
  mesh.frustumCulled = false;
  mesh.name = "AMR number plates";
  const p = new THREE.Vector3();
  function place(slot: number, index: number, pose: THREE.Matrix4) {
    const column = slot % 10,
      row = Math.floor(slot / 10);
    for (let i = 0; i < corners.length; i++) {
      const k = index * corners.length + i;
      p.fromArray(corners[i]).applyMatrix4(pose);
      positions.setXYZ(k, p.x, p.y, p.z);
      if (i >= 8) normals.setXYZ(k, 0, 1, 0);
      else {
        const side = i < 4 ? 1 : -1;
        normals.setXYZ(k, side * pose.elements[8], 0, side * pose.elements[10]);
      }
      const u = i % 4 === 0 || i % 4 === 3 ? 0.01 : 0.99;
      const v = i % 4 < 2 ? 0.96 : 0.04;
      uv.setXY(
        k,
        (column + u) / 10,
        1 - (row + v) / Math.ceil(maxTrainingRobots / 10),
      );
    }
  }
  function finish(count: number) {
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count * 18);
    if (count)
      positions.needsUpdate = normals.needsUpdate = uv.needsUpdate = true;
  }
  return { mesh, place, finish };
}
