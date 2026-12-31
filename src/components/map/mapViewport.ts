import type { Display } from "../training/playback.ts";

type OpenScene = (
  signal: AbortSignal,
  lost: () => void,
  forceWebGL: boolean,
) => Promise<Display | undefined>;

// Both cameras live for the lifetime of the monitor. Only the selected view
// draws. Preparing a device never interrupts the clock or clears the plan.
export function trainingViewport(
  plan: Display,
  open: OpenScene,
  redraw: () => void,
  unavailable: () => void,
) {
  let owner: AbortController | undefined;
  let scene: Display | undefined;
  let spatial = false;
  function release() {
    owner?.abort();
    owner = undefined;
    scene = undefined;
  }
  function failed() {
    const retry = scene?.backend === "WebGPU";
    release();
    if (!spatial) return;
    if (retry) void prepare(true);
    else unavailable();
    redraw();
  }
  async function prepare(forceWebGL: boolean) {
    owner = new AbortController();
    const { signal } = owner;
    try {
      const view = await open(
        signal,
        () => {
          if (!signal.aborted) failed();
        },
        forceWebGL,
      );
      if (signal.aborted) return;
      if (!view) return failed();
      scene = view;
      if (spatial) redraw();
    } catch {
      if (!signal.aborted) failed();
    }
  }
  function draw(use3D: boolean, ...args: Parameters<Display["draw"]>) {
    spatial = use3D;
    if (spatial && !owner) void prepare(false);
    const active = scene;
    if (spatial && active) {
      try {
        active.draw(...args);
        if (active === scene) return active;
      } catch {
        if (active === scene) failed();
      }
    }
    plan.draw(...args);
    return plan;
  }
  return { draw, release };
}

export function sceneFactory(
  host: HTMLDivElement,
  requestDraw: () => void,
  selectRobot: (i: number, track: boolean) => void,
): OpenScene {
  return async (owner, lost, forceWebGL) => {
    const { openTrainingScene } = await import("./mapScene.ts");
    if (owner.aborted) return;
    // A lost WebGPU device needs a fresh canvas for its WebGL fallback.
    const canvas = document.createElement("canvas");
    const pins = document.createElement("div");
    pins.className = "amr-pins";
    pins.setAttribute("aria-hidden", "true");
    host.append(canvas, pins);
    owner.addEventListener("abort", () => host.replaceChildren(), {
      once: true,
    });
    return openTrainingScene(
      canvas,
      owner,
      lost,
      requestDraw,
      pins,
      selectRobot,
      forceWebGL,
    );
  };
}
