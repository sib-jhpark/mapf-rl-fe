import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { release } from "./three/release.ts";

export type WarehouseAssets = Awaited<ReturnType<typeof loadWarehouseAssets>>;

async function readAssets() {
  const root = "/models/warehouse/";
  const loader = new THREE.TextureLoader().setPath(root);
  const [albedo, normal, roughness, ao, environment, crate] = await Promise.all(
    [
      loader.loadAsync("albedo.webp"),
      loader.loadAsync("normal.webp"),
      loader.loadAsync("roughness.webp"),
      loader.loadAsync("ao.webp"),
      new HDRLoader().loadAsync(root + "machine-shop-03.hdr"),
      new GLTFLoader().loadAsync(root + "crate.glb"),
    ],
  );
  environment.mapping = THREE.EquirectangularReflectionMapping;
  const dispose = () => {
    release(crate.scene);
    for (const texture of [albedo, normal, roughness, ao, environment])
      texture.dispose();
  };
  return {
    dispose,
    albedo,
    normal,
    roughness,
    ao,
    environment,
    crate: crate.scene.children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >,
  };
}

let shared: ReturnType<typeof readAssets> | undefined;
let users = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;

// Scenes own clones of the stage resources. Keep the source assets warm during mode changes.
export function loadWarehouseAssets(signal: AbortSignal) {
  signal.throwIfAborted();
  clearTimeout(expiry);
  const assets = (shared ??= readAssets().catch((error) => {
    shared = undefined;
    throw error;
  }));
  users++;
  signal.addEventListener(
    "abort",
    () => {
      if (--users === 0)
        expiry = setTimeout(() => {
          const previous = shared;
          shared = undefined;
          void previous?.then(
            (value) => value.dispose(),
            () => {},
          );
        }, 30000);
    },
    { once: true },
  );
  return assets;
}
