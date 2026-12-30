import * as THREE from "three/webgpu";

// Reuse only the fixed floor, racks and station frames. Copying depth as
// well as linear colour keeps occlusion, contact shadows and silhouettes
// in the ordinary scene pass. Never reuse a frame across camera changes.
export function overviewCache(
  scene: THREE.Scene,
  camera: THREE.Camera,
  renderer: THREE.WebGPURenderer,
  fixed: THREE.Group,
  mobile: THREE.Group,
  signal: AbortSignal,
) {
  const { positionLocal, screenUV, texture, vec4 } = THREE.TSL;
  const depth = new THREE.DepthTexture(1, 1);
  const target = new THREE.RenderTarget(1, 1, {
    depthTexture: depth,
    samples: renderer.samples,
    type: THREE.HalfFloatType,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
  });
  const copy = new THREE.NodeMaterial();
  copy.fog = false;
  copy.vertexNode = vec4(positionLocal.xy, 0, 1);
  copy.fragmentNode = texture(target.texture, screenUV);
  copy.depthNode = texture(depth, screenUV).r;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy);
  plane.frustumCulled = false;
  plane.renderOrder = -1;
  plane.visible = false;
  scene.add(plane);
  signal.addEventListener("abort", () => target.dispose(), { once: true });

  const pose = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  let cached = false;
  return (enabled: boolean) => {
    fixed.visible = true;
    plane.visible = false;
    if (!enabled) {
      // Release the multisample buffers before allocating a larger view.
      if (target.width !== 1 || target.height !== 1) target.setSize(1, 1);
      cached = false;
      return;
    }
    const { width, height } = renderer.domElement;
    if (
      !pose.equals(camera.matrixWorld) ||
      !projection.equals(camera.projectionMatrix) ||
      width !== target.width ||
      height !== target.height
    ) {
      // Wait for the view to settle before paying for an extra pass.
      cached = false;
      pose.copy(camera.matrixWorld);
      projection.copy(camera.projectionMatrix);
      target.setSize(width, height);
      return;
    }
    if (!cached) {
      mobile.visible = false;
      renderer.setRenderTarget(target);
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(null);
        mobile.visible = true;
      }
      cached = true;
    }
    fixed.visible = false;
    plane.visible = true;
  };
}
