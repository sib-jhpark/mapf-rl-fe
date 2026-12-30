import * as THREE from "three/webgpu";

// Three r180 clears the least significant stencil bit differently between
// WebGL and WebGPU. Reserve the next bit for this pass on both backends.
const chassisBit = 0x02;

export function markChassis(material: THREE.Material) {
  material.stencilWrite = true;
  material.stencilWriteMask = chassisBit;
  material.stencilRef = chassisBit;
  material.stencilZPass = THREE.ReplaceStencilOp;
}

// Visible samples claim the bit first, including on an MSAA edge. Hidden
// fragments can only blend once, so overlapping panels never tint a visible
// surface or accumulate opacity. Reuse the exact LOD and instance poses.
export function hiddenBody(body: THREE.InstancedMesh) {
  body.renderOrder = 1;
  for (const material of Array.isArray(body.material)
    ? body.material
    : [body.material]) {
    markChassis(material);
  }
  const overlay = new THREE.InstancedMesh(
    body.geometry,
    new THREE.MeshBasicMaterial({
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      stencilWrite: true,
      stencilFunc: THREE.EqualStencilFunc,
      stencilRef: 0,
      stencilFuncMask: chassisBit,
      stencilWriteMask: chassisBit,
      stencilZPass: THREE.InvertStencilOp,
      transparent: true,
      opacity: 0.44,
      toneMapped: false,
    }),
    body.instanceMatrix.count,
  );
  overlay.instanceMatrix = body.instanceMatrix;
  overlay.renderOrder = 2;
  overlay.frustumCulled = false;
  return overlay;
}
