import * as THREE from "three/webgpu";

// Linear, high-dynamic-range reflections of clerestory windows and ceiling
// strips. A single environment texture serves every rack and vehicle.
function workshopEnvironment() {
  const width = 512,
    height = 256;
  const pixels = new Uint16Array(width * height * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let y = 0; y < height; y++) {
    const elevation = Math.PI * ((y + 0.5) / height - 0.5);
    const up = Math.sin(elevation);
    const radius = Math.cos(elevation);
    for (let x = 0; x < width; x++) {
      const azimuth = (2 * Math.PI * (x + 0.5)) / width;
      const east = Math.cos(azimuth) * radius;
      const north = Math.sin(azimuth) * radius;
      const ambient = 0.08 + Math.max(0, up) * 0.25;
      const skylight =
        up > 0.32 &&
        Math.abs(north / up) < 1.4 &&
        Math.abs(Math.cos((6 * east) / up)) < 0.14
          ? 4.8
          : 0;
      const window =
        up > 0.04 &&
        up < 0.38 &&
        east < -0.65 &&
        Math.abs(Math.cos(22 * north)) > 0.16
          ? 3.2
          : 0;
      const warm = north > 0.8 && up > 0.12 && up < 0.21 ? 2.5 : 0;
      const i = (y * width + x) * 4;
      pixels[i] = half(ambient * 0.75 + skylight * 0.9 + window * 0.55 + warm);
      pixels[i + 1] = half(
        ambient * 0.88 + skylight + window * 0.8 + warm * 0.62,
      );
      pixels[i + 2] = half(ambient + skylight + window + warm * 0.3);
      pixels[i + 3] = half(1);
    }
  }
  const texture = new THREE.DataTexture(
    pixels,
    width,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function lightWarehouse(
  scene: THREE.Scene,
  span: number,
  webGPU: boolean,
) {
  scene.background = new THREE.Color(0x101923);
  scene.environment = workshopEnvironment();
  scene.environmentIntensity = 0.78;
  scene.add(new THREE.HemisphereLight(0xe0efff, 0x646c77, 0.6));

  const key = new THREE.DirectionalLight(0xffedd4, 2.25);
  key.position.set(-span * 0.42, span, span * 0.36);
  key.castShadow = true;
  const shadowSize = webGPU && span > 40 ? 4096 : 2048;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  const radius = span * 0.55 + 1;
  Object.assign(key.shadow.camera, {
    left: -radius,
    right: radius,
    top: radius,
    bottom: -radius,
    near: 0.05,
    far: span * 3 + 4,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00008;
  key.shadow.normalBias = 0.008;
  key.shadow.radius = 2;
  const rim = new THREE.DirectionalLight(0x92caff, 1.1);
  rim.position.set(0.45, 0.35, -1);
  scene.add(key, key.target, rim);
  return () => {
    key.shadow.dispose();
    scene.environment?.dispose();
    scene.environment = null;
  };
}
