import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { release } from "../map/three/scene.ts";

export type WarehouseAssets = Awaited<ReturnType<typeof loadWarehouseAssets>>;

export async function loadWarehouseAssets(signal: AbortSignal) {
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
  if (signal.aborted) dispose();
  else signal.addEventListener("abort", dispose, { once: true });
  return {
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
