import { isFulfillment, starts } from "../../domain/map/fulfillment.ts";
import * as THREE from "three/webgpu";
import {
  maxTrainingRobots,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { scenePosition } from "./three/coordinates.ts";
import type { trainingBounds } from "./geometry.ts";
import {
  pickVehicle,
  vehicleHeights,
  type ProjectedVehicle,
} from "../training/observerProjection.ts";

// Project once per submitted frame. Only transform visible DOM pins, without
// querying layout, raycasting the warehouse or scheduling another frame loop.
export function fleetMarkers(
  canvas: HTMLCanvasElement,
  layer: HTMLDivElement,
  signal: AbortSignal,
  select: (slot: number, track: boolean) => void,
) {
  const pins: HTMLSpanElement[] = [];
  const points: ProjectedVehicle[] = [];
  const heights = new Float32Array(maxTrainingRobots);
  const order = new Uint8Array(maxTrainingRobots);
  const v = new THREE.Vector3();
  const visible: ProjectedVehicle[] = [];
  let down: PointerEvent | undefined;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      down = e.isPrimary && e.button === 0 ? e : undefined;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (
        down &&
        Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 5
      )
        down = undefined;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointercancel",
    () => {
      down = undefined;
    },
    { signal },
  );
  function pick(e: MouseEvent, track: boolean) {
    const rect = canvas.getBoundingClientRect();
    const slot = pickVehicle(
      points,
      e.clientX - rect.left,
      e.clientY - rect.top,
    );
    if (slot !== undefined) select(slot, track);
  }
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (
        down?.pointerId === e.pointerId &&
        Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= 5
      )
        pick(e, false);
      down = undefined;
    },
    { signal },
  );
  canvas.addEventListener("dblclick", (e) => pick(e, true), { signal });
  signal.addEventListener("abort", () => layer.replaceChildren(), {
    once: true,
  });

  function update(
    frame: TrainingFrame,
    map: ReturnType<typeof trainingBounds>,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    selected: number,
    showIds: boolean,
    clean: boolean,
    following: boolean,
  ) {
    const focal = 0.5 * height * camera.projectionMatrix.elements[5];
    const fc = isFulfillment(frame);
    const half = fc ? 18 : 13;
    vehicleHeights(frame, heights);
    visible.length = 0;
    points.length = 0;
    // Reserve scarce label space for the selection and held robots before IDs.
    order[0] = selected;
    let front = 1,
      back = frame.robots.length - 1;
    for (let i = 0; i < frame.robots.length; i++) {
      if (i === selected) continue;
      if (frame.robots[i].held) order[front++] = i;
      else order[back--] = i;
    }
    for (let n = 0; n < frame.robots.length; n++) {
      const slot = order[n];
      const robot = frame.robots[slot];
      const { x, z } = scenePosition(map, robot);
      v.set(x, 0.15, z).applyMatrix4(camera.matrixWorldInverse);
      const depth = -v.z;
      if (depth <= camera.near) continue;
      const radius = Math.max(
        9,
        ((heights[slot] > 0.56 ? 0.5 : 0.4) * focal) / depth,
      );
      v.applyMatrix4(camera.projectionMatrix);
      const px = (1 + v.x) * width * 0.5,
        py = (1 - v.y) * height * 0.5;
      if (px < -radius || px > width + radius || py < -radius) continue;
      v.set(x, heights[slot], z).project(camera);
      const top = (1 - v.y) * height * 0.5;
      if (top > height + radius) continue;
      const point: ProjectedVehicle = {
        slot,
        x: px,
        y: py,
        top,
        radius,
        depth,
        labelY: null,
      };
      points.push(point);
      if (
        clean ||
        (!robot.held &&
          !showIds &&
          (slot !== selected || (following && radius > 36)))
      )
        continue;
      const labelY = Math.round(top - radius * 0.74 - 2);
      if (labelY < 22 || labelY > height - 2 || px < half || px > width - half)
        continue;
      if (
        visible.some(
          (other) =>
            Math.abs(other.x - px) < 2 * half &&
            Math.abs(other.labelY! - labelY) < 22,
        )
      )
        continue;
      point.labelY = labelY;
      point.labelHalfWidth = half;
      const index = visible.length;
      visible.push(point);
      if (!pins[index]) {
        const pin = document.createElement("span");
        layer.append(pin);
        pins.push(pin);
      }
      const pin = pins[index],
        text =
          (robot.held ? "!" : "") +
          (frame.robotIds?.[slot] ??
            (fc ? starts[slot].id : String(slot + 1).padStart(2, "0")));
      const style =
        (fc ? "amr-pin fc-pin " : "amr-pin ") +
        (!frame.noSelection && slot === selected ? " is-selected" : "") +
        (robot.held ? " is-held" : "");
      if (pin.textContent !== text) pin.textContent = text;
      if (pin.className !== style) pin.className = style;
      if (pin.hidden) pin.hidden = false;
      const transform =
        "translate3d(" +
        Math.round(px - half + 1) +
        "px," +
        (labelY - 21) +
        "px,0)";
      if (pin.style.transform !== transform) pin.style.transform = transform;
    }
    for (let i = visible.length; i < pins.length; i++)
      if (!pins[i].hidden) pins[i].hidden = true;
  }
  return update;
}
