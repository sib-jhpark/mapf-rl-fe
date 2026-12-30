import { grids } from "./experimentMap.ts";
import { isFulfillmentFrame } from "./fulfillmentDemo.ts";
import {
  isFulfillment,
  slots,
  ports,
  chargers as fcChargers,
  starts,
  portSymbol,
} from "../../domain/map/fulfillment.ts";
import {
  paintFulfillment,
  fulfillmentLabels,
  fulfillmentFocus,
} from "./fulfillmentPaint.ts";
import type { MapNodeType } from "../../domain/map/types.ts";
import {
  maxTrainingCells,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import type { CameraOptions, Display } from "./playback.ts";
import {
  fulfillmentPlanHome,
  overviewCellPixels,
  trainingBounds,
  planPoint,
  labYaw,
} from "./geometry.ts";
import { paintLoops, previewGeometry } from "./previewLanes.ts";
import { isCenterFrame } from "./centerDemo.ts";
import {
  centerZones,
  equipmentAt,
  outside,
  type Cell,
} from "./centerLayout.ts";
import { PlanCamera, planGestures, recentPath } from "./planCamera.ts";
import { planNodeAt, nodeCardPosition, type PlanNode } from "./planNode.ts";
import { drawMapNode } from "../map/drawMapNode.ts";
import { controlFloor, controlRobot } from "./controlMap.ts";
import {
  bindGuideHover,
  centerRackCells,
  centerCaptions,
  centerStations,
  drawFlowLabels,
} from "./centerGuide.ts";
import { observerStats } from "./observerStats.ts";
import { selectionColor, selectionFill } from "../map/mapRobotDisplay.ts";
import { paintCenter } from "./centerPaint.ts";

// Reserve the individual station symbols as label-free click targets.
const stations: Cell[] = [
  ...centerStations.map(({ cell }) => cell),
  ...centerZones.flatMap((zone) =>
    zone.bays.map((bay) => zone.cell(bay.x, bay.y)),
  ),
];

// Prefer the space directly above each robot, then try one more row
// above it. Use the sides only when the upper positions are blocked.
const labelPositions = [
  [0, -1],
  [1, -1],
  [-1, -1],
  [0, -2],
  [1, -2],
  [-1, -2],
  [1, 0],
  [-1, 0],
];

// Static floor is painted once per layout. Moving glyphs and overlays use one canvas.
export function openPlan(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  select: (i: number, track: boolean) => void,
  requestDraw: () => void,
  reportZoom: (value: number) => void,
  detach: () => void,
  inspect: (node?: PlanNode) => void,
  hover: (type?: MapNodeType) => void,
): Display {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  let key = "",
    free: TrainingFrame["free"] | undefined;
  let bounds: ReturnType<typeof trainingBounds>;
  const floor = document.createElement("canvas");
  // Measure label widths once per ID, including the changing rack level.
  const widths = new Map<string, number>();
  const ink = floor.getContext("2d")!;
  let picks: { x: number; y: number }[] = [];
  let hit = 0;
  let interactive = false,
    isCenter = false;
  let selectedNode: PlanNode | undefined;
  let anchor:
    | { x: number; y: number; scale: number; w: number; h: number }
    | undefined;
  const resize = new ResizeObserver(requestDraw);
  resize.observe(canvas);
  signal.addEventListener("abort", () => resize.disconnect(), { once: true });
  const camera = new PlanCamera();
  const guideCells = new Map<number, MapNodeType>();
  bindGuideHover(canvas, signal, hover, (px, py) => {
    if (!isCenter && !guideCells.size) return;
    const { x, y } = camera.unproject({ x: px, y: py });
    const { widthCells, heightCells } = bounds;
    if (x >= 0 && x < widthCells && y >= 0 && y < heightCells)
      return guideCells.get(Math.floor(y) * widthCells + Math.floor(x));
  });
  let percent = 0;
  let labels: { x: number; y: number; slot: number; width: number }[] = [];
  function update(detached: boolean) {
    if (detached) detach();
    requestDraw();
  }
  planGestures(
    canvas,
    signal,
    camera,
    update,
    select,
    (point) => {
      const label = labels.find(
        (l) =>
          Math.abs(l.x - point.x) <= l.width / 2 &&
          Math.abs(l.y - point.y) <= 8,
      );
      if (label) return label.slot;
      let selected = -1,
        distance = hit;
      picks.forEach((p, i) => {
        const d = Math.hypot(point.x - p.x, point.y - p.y);
        if (d < distance) {
          selected = i;
          distance = d;
        }
      });
      return selected;
    },
    (point) => {
      if (interactive && free)
        inspect(planNodeAt(bounds, free, isCenter, camera.unproject(point)));
    },
  );

  canvas.addEventListener(
    "keydown",
    (e) => {
      if (
        !interactive ||
        !free ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing
      )
        return;
      const at = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
      const p = camera.unproject(at);
      if (e.key !== "Enter") {
        if (!selectedNode) return;
        p.x = selectedNode.column + 0.5;
        p.y = bounds.heightCells - selectedNode.row - 0.5;
        switch (e.key) {
          case "ArrowLeft":
            p.x--;
            break;
          case "ArrowRight":
            p.x++;
            break;
          case "ArrowUp":
            p.y--;
            break;
          case "ArrowDown":
            p.y++;
            break;
          default:
            return;
        }
      }
      e.preventDefault();
      const node = planNodeAt(bounds, free, isCenter, p);
      if (!node) return;
      const to = camera.project(p);
      if (to.x < 0 || to.x > at.x * 2 || to.y < 0 || to.y > at.y * 2)
        update(camera.gesture(1, to, at));
      inspect(node);
    },
    { signal },
  );

  function layout(
    frame: TrainingFrame,
    style: string,
    dark: boolean,
    detailed: boolean,
    overviewPixels: number,
  ) {
    const center = isCenterFrame(frame);
    const fc = isFulfillment(frame);
    const grid = grids.get(frame.free);
    const pixels =
      style === "classic" || detailed ? 96 : grid ? overviewPixels : 36;
    const prefix =
      pixels +
      "|" +
      style +
      "|" +
      dark +
      "|" +
      (center || fc ? frame.scene : frame.kind) +
      "|" +
      (fc ? detailed + "|" : "");
    if (free === frame.free && key.startsWith(prefix)) return;
    free = frame.free;
    const id = fc
      ? prefix
      : prefix + (grid ? grid.rows.join("\n") : JSON.stringify(free));
    if (key === id) return;
    key = id;

    const w = bounds.widthCells,
      h = bounds.heightCells;
    // The full-centre overview occupies about 16 CSS pixels per cell.
    // Only allocate the large detailed texture when zoomed in.
    const margin = fc ? 10 : center ? -outside : 0;
    const step = fc
      ? detailed
        ? 34
        : 16
      : Math.min(pixels, 4096 / Math.max(w, h + margin * 2));
    floor.width = Math.max(1, Math.round(w * step));
    floor.height = Math.max(1, Math.round((h + margin * 2) * step));
    ink.setTransform(step, 0, 0, step, 0, margin * step);
    const warehouse = frame.kind === "continuous" || frame.kind === "preview";
    const concrete = dark ? "#354253" : "#e6ecf2";
    ink.fillStyle = warehouse ? "#3c4d62" : dark ? "#1b2430" : "#a4b5c7";
    ink.fillRect(0, 0, w, h);
    // Only the number of traversable cells is bounded by the API. Never
    // enumerate an arbitrarily large rectangle when falling back from 3D.
    const sparse = w * h > maxTrainingCells;
    guideCells.clear();
    if (fc) {
      for (const { x, y } of slots) guideCells.set((h - 1 - y) * w + x, "rack");
      for (const { x, y, kind } of Object.values(ports))
        guideCells.set((h - 1 - y) * w + x, portSymbol(kind));
      for (const { x, y } of fcChargers)
        guideCells.set((h - 1 - y) * w + x, "charger");
      paintFulfillment(
        ink,
        style === "classic" ? "classic" : "control",
        dark,
        detailed,
      );
      return;
    }
    if (center) {
      for (const [x, y] of centerRackCells(frame.free))
        guideCells.set((h - 1 - y) * w + x, "rack");
      for (const {
        cell: [x, y],
        type,
      } of centerStations)
        guideCells.set((h - 1 - y) * w + x, type);
    }
    if (style !== "classic") {
      controlFloor(ink, bounds, free, center, dark, sparse, detailed);
      if (grid) {
        const px = detailed ? 32 : 18;
        ink.save();
        ink.scale(1 / px, 1 / px);
        grid.rows.forEach((r, j) =>
          [...r].forEach((c, i) => {
            if (c === "." || c === "#") return;
            if (c === "R" || c === "W") {
              const type = c === "R" ? "rack" : "place";
              guideCells.set(j * w + i, type);
              drawMapNode(ink, type, i * px, j * px, px, px, dark);
            } else {
              ink.fillStyle = "#0891b2";
              ink.font = "bold " + px * 0.76 + "px sans-serif";
              ink.fillText(
                "↑→↓←"["^>v<".indexOf(c)],
                i * px + 0.15 * px,
                j * px + 0.78 * px,
              );
            }
          }),
        );
        ink.restore();
      }
      if (center) {
        const size = detailed ? 32 : 18;
        ink.save();
        ink.scale(1 / size, 1 / size);
        for (const {
          cell: [x, y],
          type,
        } of centerStations)
          drawMapNode(
            ink,
            type,
            x * size,
            (h - 1 - y) * size,
            size,
            size,
            dark,
          );
        ink.restore();
      }
      return;
    }
    const aisles = new Set<number>();
    for (const [x, y] of free) {
      const p = planPoint(bounds, x, y);
      if (sparse) {
        ink.fillStyle = concrete;
        ink.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
      } else aisles.add(Math.floor(p.y) * w + Math.floor(p.x));
    }
    if (sparse) return;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (aisles.has(y * w + x)) {
          ink.fillStyle = concrete;
          ink.fillRect(x, y, 1.01, 1.01);
          ink.fillStyle = dark ? "#a2b9d33d" : "#778ba542";
          if (x % 3 === 0) ink.fillRect(x, y, 0.016, 1);
          if (y % 3 === 0) ink.fillRect(x, y, 1, 0.016);
          if (warehouse) {
            ink.fillStyle = dark ? "#8faaca" : "#8da9c4";
            if (x === 0 || !aisles.has(y * w + x - 1))
              ink.fillRect(x + 0.045, y, 0.06, 1);
            if (x === w - 1 || !aisles.has(y * w + x + 1))
              ink.fillRect(x + 0.895, y, 0.06, 1);
            if (!aisles.has((y - 1) * w + x))
              ink.fillRect(x, y + 0.045, 1, 0.06);
            if (!aisles.has((y + 1) * w + x))
              ink.fillRect(x, y + 0.895, 1, 0.06);
          }
        } else if (center && equipmentAt(x, h - 1 - y)) {
          ink.fillStyle = dark ? "#273344" : "#d3dfeb";
          ink.fillRect(x, y, 1.01, 1.01);
        } else if (warehouse) {
          ink.fillStyle = "#4a88bf";
          for (const z of [0.055, 0.875])
            ink.fillRect(x + 0.05, y + z, 0.9, 0.07);
          for (const u of [0.09, 0.52]) {
            ink.fillStyle = dark ? "#8294a8" : "#9aacbd";
            ink.fillRect(x + u, y + 0.17, 0.38, 0.66);
            ink.fillStyle = "#d1e1f0";
            ink.fillRect(x + u + 0.16, y + 0.17, 0.06, 0.66);
          }
        }
      }
    if (center) paintCenter(ink, true, dark);
    else if (
      frame.kind === "preview" &&
      previewGeometry(w, h, (x, y) => !aisles.has(y * w + x))
    ) {
      paintLoops(ink, h, true);
    } else if (warehouse) {
      ink.scale(0.01, 0.01);
      ink.font = "bold 35px sans-serif";
      ink.fillStyle = dark ? "#ccd7e6" : "#40526a";
      for (let x = 0; x < w - 2; x += 13)
        for (let y = 0; y < h; y += 7) {
          const zone = 1 + x / 13 + (y / 7) * Math.ceil(w / 13);
          if (aisles.has(y * w + x + 1))
            ink.fillText(
              "Z" + String(zone).padStart(2, "0"),
              100 * x + 116,
              100 * y + 63,
            );
        }
    }
  }
  function box(x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-0.26, -0.18, 0.52, 0.36);
    ctx.fillStyle = "#f2ac56";
    ctx.fillRect(-0.23, -0.15, 0.46, 0.3);
    ctx.fillStyle = "#fff0bf";
    ctx.fillRect(-0.035, -0.15, 0.07, 0.3);
    ctx.restore();
  }
  function drawHandling(
    frame: TrainingFrame,
    scale: number,
    visible: (point: { x: number; y: number }) => boolean,
    symbols: boolean,
  ) {
    for (const s of frame.conveyors ?? []) {
      ctx.save();
      ctx.translate(s.x + 13, 7 + s.z);
      ctx.scale(1, s.side);
      ctx.fillStyle = s.pick ? "#39845b" : "#d96b25";
      ctx.fillRect(-0.39, 0.51, 0.78, 1.38);
      ctx.fillStyle = "#3d403d";
      ctx.fillRect(-0.335, 0.51, 0.67, 1.38);
      ctx.fillStyle = "#a3a49f";
      for (let i = 0; i < 10; i++)
        ctx.fillRect(-0.3, 0.54 + i * 0.13, 0.6, 0.086);
      if (s.boxZ !== null) box(0, Math.abs(s.boxZ) - 5.5);
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = s.vacuum ? "#39845b" : "#e2e8f0";
      ctx.strokeRect(-0.13, Math.abs(s.headZ) - 5.63, 0.26, 0.26);
      ctx.restore();
    }
    for (const [kind, x, y, yaw, lift, owner] of symbols
      ? []
      : (frame.cargo ?? [])) {
      const p = planPoint(bounds, x, y);
      if (!visible(camera.project(p))) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-yaw);
      const tint = ["", "#699479", "#d96b25", "#d9ac68"][kind];
      ctx.fillStyle = owner < 0 ? "#30455ba0" : "#354355";
      ctx.fillRect(-0.44, -0.418, 0.88, 0.836);
      ctx.lineWidth = Math.max(0.042, 1.25 / scale);
      ctx.strokeStyle = tint;
      ctx.strokeRect(-0.435, -0.408, 0.87, 0.816);
      ctx.fillStyle = tint;
      if (kind === 1) {
        ctx.fillRect(-0.55, -0.31, 0.085, 0.62);
        ctx.fillRect(-0.32, -0.295, 0.64, 0.59);
        ctx.fillStyle = "#414941";
        ctx.fillRect(-0.275, -0.24, 0.55, 0.48);
      } else if (kind === 2) {
        for (const y of [-0.3, -0.047, 0.21])
          ctx.fillRect(-0.325, y, 0.65, 0.094);
      } else {
        ctx.fillRect(-0.34, -0.31, 0.68, 0.62);
        ctx.fillStyle = "#845321";
        for (const x of [-0.19, 0.12]) ctx.fillRect(x, -0.31, 0.07, 0.62);
      }
      if (owner >= 0) {
        ctx.fillStyle = lift === 1 ? "#39845b" : "#e9b936";
        ctx.beginPath();
        ctx.moveTo(0.53, 0);
        ctx.lineTo(0.31, -0.155);
        ctx.lineTo(0.31, 0.155);
        ctx.fill();
      }
      ctx.restore();
    }
    if (isFulfillmentFrame(frame)) return;
    for (const i of frame.cartons ?? []) {
      const r = frame.robots[i],
        p = planPoint(bounds, r.x, r.y);
      box(p.x, p.y);
    }
  }
  function draw(
    frame: TrainingFrame,
    slot: number,
    follow: boolean,
    { clean, plan }: CameraOptions,
  ) {
    if (!plan) return;
    const { control, dark, ko } = plan;
    if (!bounds || free !== frame.free) {
      const next = trainingBounds(frame.free);
      if (
        !bounds ||
        bounds.widthCells !== next.widthCells ||
        bounds.heightCells !== next.heightCells ||
        bounds.origin.xMeters !== next.origin.xMeters ||
        bounds.origin.yMeters !== next.origin.yMeters
      )
        camera.reset();
      bounds = next;
    }
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w * h === 0) return;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3e6 / (w * h)));
    const W = Math.round(w * ratio),
      H = Math.round(h * ratio);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = control
      ? dark
        ? "#161618"
        : "#fbfbfd"
      : dark
        ? "#151c26"
        : "#c6d2df";
    ctx.fillRect(0, 0, w, h);
    const r = frame.robots[slot];
    const centerView = isCenterFrame(frame) ? frame : undefined;
    interactive = control && !clean;
    isCenter = !!centerView;
    selectedNode = interactive ? plan.node : undefined;
    const fc = isFulfillment(frame);
    const margin = fc ? 10 : centerView ? -outside : 0;
    const fit = Math.max(
      0.0001,
      Math.min(
        Math.max(1, w - 26) / (bounds.widthCells + 0.25),
        Math.max(1, h - 18) /
          (bounds.heightCells +
            (fc
              ? 2 * margin
              : centerView
                ? 1.75
                : frame.conveyors
                  ? 1.1
                  : 0.25)),
      ),
    );
    const target = follow ? planPoint(bounds, r.x, r.y) : undefined;
    camera.configure(
      {
        cx: w / 2,
        cy: h / 2,
        fit,
        width: bounds.widthCells,
        height: bounds.heightCells,
        home: fc ? fulfillmentPlanHome(h, fit) : undefined,
      },
      target && fc ? fulfillmentFocus(target) : target,
      Math.min(w, h) / (fc ? 15 : centerView?.handling[slot] ? 7 : 5),
    );
    const scale = camera.scale;
    const detailed = camera.zoom >= 2;
    layout(
      frame,
      control ? "control" + detailed : "classic",
      dark,
      detailed,
      overviewCellPixels(fit, ratio),
    );
    const z = Math.round(camera.zoom * 100);
    if (z !== percent) {
      percent = z;
      reportZoom(z);
    }
    const { x: left, y: top } = camera.project({ x: 0, y: 0 });
    const visible = (p: { x: number; y: number }) =>
      p.x >= -scale && p.x <= w + scale && p.y >= -scale && p.y <= h + scale;
    picks = frame.robots.map((robot) =>
      camera.project(planPoint(bounds, robot.x, robot.y)),
    );
    labels = [];
    ctx.imageSmoothingQuality = fc && !detailed ? "high" : "low";
    ctx.drawImage(
      floor,
      left,
      top - margin * scale,
      scale * bounds.widthCells,
      scale * (bounds.heightCells + margin * 2),
    );
    // The inspector follows camera motion without a React update per animation frame.
    if (selectedNode) {
      const { x, y } = camera.project(
        planPoint(bounds, selectedNode.x, selectedNode.y),
      );
      if (
        !anchor ||
        x !== anchor.x ||
        y !== anchor.y ||
        scale !== anchor.scale ||
        w !== anchor.w ||
        h !== anchor.h
      ) {
        anchor = { x, y, scale, w, h };
        const style = canvas.parentElement!.style;
        style.setProperty("--node-x", x + "px");
        style.setProperty("--node-y", y + "px");
        style.setProperty("--node-size", scale + "px");
        const card = nodeCardPosition(selectedNode.type, { x, y }, scale, w, h);
        style.setProperty("--node-left", card.left + "px");
        style.setProperty("--node-top", card.top + "px");
        style.setProperty("--node-width", card.width + "px");
        style.setProperty("--node-height", card.height + "px");
        style.setProperty(
          "--node-visible",
          x < 0 || x > w || y < 0 || y > h ? "hidden" : "visible",
        );
      }
    } else anchor = undefined;
    ctx.translate(left, top);
    ctx.scale(scale, scale);
    if (fc && !clean) fulfillmentLabels(ctx, scale, dark, plan.ko);
    if (centerView && !clean) drawFlowLabels(ctx, scale, dark, plan.ko);
    const highlight = control
      ? selectionColor(dark)
      : dark
        ? "#70c9ff"
        : "#0059ba";
    if (!clean && plan.trails) {
      const points = recentPath(frame, slot, plan.clip, plan.motion);
      ctx.beginPath();
      for (const sample of points) {
        const p = planPoint(bounds, sample.x, sample.y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.lineWidth = 3 / scale;
      ctx.lineJoin = "round";
      ctx.strokeStyle = dark ? "#79baff" : "#0071e3";
      ctx.stroke();
    }
    const symbols = control && !detailed;
    drawHandling(frame, scale, visible, symbols);
    function drawParcels() {
      for (const parcel of isFulfillmentFrame(frame)
        ? frame.parcels
        : (centerView?.parcels ?? [])) {
        const p = planPoint(bounds, parcel.x, parcel.y);
        if (!visible(camera.project(p))) continue;
        box(p.x, p.y);
        if ("scanning" in parcel && parcel.scanning) {
          ctx.save();
          ctx.fillStyle = dark ? "#4ade80" : "#008453";
          ctx.fillRect(p.x - 0.35, p.y - 0.04, 1.54, 0.08);
          if (!clean && scale > 10) {
            ctx.font = "bold 0.64px system-ui,sans-serif";
            ctx.fillText(ko ? "스캔" : "Scan", p.x - 3.7, p.y + 0.23);
          }
          ctx.restore();
        }
      }
    }
    if (symbols) drawParcels();
    if (
      !clean &&
      plan.goals &&
      (!control || Math.hypot(r.goal[0] - r.x, r.goal[1] - r.y) > 0.6)
    ) {
      const goal = planPoint(bounds, ...r.goal);
      ctx.strokeStyle = highlight;
      ctx.lineWidth = Math.max(0.055, 1.3 / scale);
      ctx.beginPath();
      ctx.moveTo(goal.x, goal.y - 0.45);
      ctx.lineTo(goal.x + 0.45, goal.y);
      ctx.lineTo(goal.x, goal.y + 0.45);
      ctx.lineTo(goal.x - 0.45, goal.y);
      ctx.closePath();
      ctx.fillStyle = control ? "#ffcf54" : "#83ceff";
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(goal.x, goal.y, 0.1, 0, Math.PI * 2);
      ctx.fillStyle = "#242422";
      ctx.fill();
    }
    hit = Math.max(control || fc ? 4 : 9, scale * 0.5);
    const rows = control ? observerStats(frame) : undefined;
    frame.robots.forEach((robot, i) => {
      if (!visible(picks[i])) return;
      const unit = centerView?.handling[i];
      const { x, y } = planPoint(bounds, robot.x, robot.y);
      ctx.save();
      ctx.translate(x, y);
      const phase = rows?.[i].phase;
      const color = robot.held
        ? "#dc343a"
        : phase === "charge"
          ? dark
            ? "#ffd60a"
            : "#ff9500"
          : phase === "empty" || phase === "active"
            ? dark
              ? "#2997ff"
              : "#0071e3"
            : "#30d158";
      if (!clean && i === slot) {
        ctx.strokeStyle = highlight;
        ctx.lineWidth = Math.max(0.05, 1.7 / scale);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.62, 8 / scale), 0, Math.PI * 2);
        if (control) {
          ctx.fillStyle = selectionFill(dark);
          ctx.fill();
        }
        ctx.stroke();
      }
      ctx.save();
      ctx.beginPath();
      if (control) {
        controlRobot(
          ctx,
          rows![i],
          color,
          highlight,
          !clean && i === slot,
          dark,
          scale,
          detailed && frame.kind === "preview",
        );
      } else {
        const yaw = robot.yawRadians ?? labYaw(robot.heading);
        ctx.rotate(-yaw);
        const type = fc ? starts[i].type : undefined;
        if (fc && scale < 8) ctx.scale(8 / scale, 8 / scale);
        const length = unit?.model === "stacker" || type === "P" ? 0.47 : 0.4;
        ctx.roundRect(-length, -0.32, length * 2, 0.64, 0.105);
        ctx.fillStyle = robot.held
          ? "#cc4037"
          : !clean && i === slot
            ? "#58b7ff"
            : unit?.model === "roller" || type === "G"
              ? "#8cdeea"
              : unit || type === "M"
                ? "#abbcff"
                : "#f2f7ff";
        ctx.fill();
        ctx.lineWidth = fc ? Math.max(0.036, 1 / Math.max(scale, 8)) : 0.036;
        ctx.strokeStyle = "#1d293b";
        ctx.stroke();
        ctx.fillStyle = "#425365";
        ctx.fillRect(-0.343, -0.17, 0.038, 0.34);
        if (unit?.model === "roller" || type === "G") {
          ctx.fillStyle = "#16435c";
          for (let j = -2; j <= 2; j++)
            ctx.fillRect(0.11 * j - 0.024, -0.23, 0.048, 0.46);
        } else if (unit || type === "P") {
          ctx.fillStyle = "#2c414e";
          for (const edge of [-1, 1])
            ctx.fillRect(edge * 0.325 - 0.051, -0.28, 0.102, 0.56);
          if (unit?.reach) {
            ctx.fillStyle = "#bd540b";
            const { sx, sy } = centerZones[unit.zone];
            const travel = unit.reach * sx * sy;
            for (const edge of [-1, 1])
              ctx.fillRect(edge * 0.1 - 0.032, 0, 0.064, -travel);
          }
        }
        if (unit) ctx.rotate(yaw - unit.travelYaw);
        ctx.fillStyle = robot.held ? "#fff" : "#124569";
        ctx.beginPath();
        ctx.moveTo(0.23, -0.185);
        ctx.lineTo(0.39, 0);
        ctx.lineTo(0.23, 0.185);
        ctx.fill();
      }
      ctx.restore();
      if (
        !control &&
        (centerView?.dockSlots.includes(i) ||
          (isFulfillmentFrame(frame) && frame.services[i]?.action === "charge"))
      ) {
        ctx.lineWidth = Math.max(0.052, 1.5 / scale);
        ctx.strokeStyle = control ? color : "#038467";
        ctx.strokeRect(-0.45, -0.48, 0.9, 0.96);
      }
      ctx.restore();
    });
    if (!symbols) drawParcels();
    if (clean) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = control
      ? "bold 9px 'JetBrains Mono',monospace"
      : "600 11px ui-monospace,monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const order = frame.robots
      .map((_, i) => i)
      .sort(
        (a, b) =>
          Number(b === slot) - Number(a === slot) ||
          Number(frame.robots[b].held) - Number(frame.robots[a].held),
      );
    for (const i of order) {
      const p = picks[i],
        held = frame.robots[i].held,
        chosen = i === slot;
      if (
        p.x < 0 ||
        p.x > w ||
        p.y < 0 ||
        p.y > h ||
        (!held && !chosen && (!plan.labels || scale < 10))
      )
        continue;
      const unit = centerView?.handling[i];
      const text =
        (held ? "! " : "") +
        (fc
          ? starts[i].id
          : (control && (chosen || detailed) ? "robot-" : "") +
            String(i + 1).padStart(2, "0")) +
        (unit?.level && (chosen || detailed) ? " L" + unit.level : "");
      const key = (control ? "c" : "p") + text;
      let width = widths.get(key);
      if (width === undefined) {
        width = Math.ceil(ctx.measureText(text).width) + 10;
        widths.set(key, width);
      }
      const gap = control
        ? Math.max(6, scale * 0.45) + 11
        : Math.max(7, scale * 0.65) + 10;
      for (const [dx, dy] of labelPositions) {
        const x = dx
          ? p.x + dx * (Math.max(8, scale * 0.62) + width / 2 + 5)
          : Math.max(width / 2 + 2, Math.min(w - width / 2 - 2, p.x));
        const y = p.y + (dy === -2 ? -gap - 16 : dy * gap);
        if (x - width / 2 < 0 || x + width / 2 > w) continue;
        if (
          (centerView &&
            !held &&
            !chosen &&
            centerCaptions.some(
              ({ row }) =>
                Math.abs(y - top - scale * (bounds.heightCells - row - 0.5)) <
                14,
            ) &&
            Math.abs(x - left - (scale * bounds.widthCells) / 2) < 88) ||
          y < 8 ||
          y > h - 8 ||
          labels.some(
            (l) =>
              Math.abs(l.x - x) < (l.width + width) / 2 + 2 &&
              Math.abs(l.y - y) < 17,
          )
        )
          continue;
        if (
          !chosen &&
          !held &&
          picks.some(
            (q) => Math.abs(q.x - x) < width / 2 + 5 && Math.abs(q.y - y) < 13,
          )
        )
          continue;
        if (centerView) {
          const col = (x - left) / scale - 0.5;
          const row = bounds.heightCells - (y - top) / scale - 0.5;
          if (
            stations.some(
              ([u, v]) =>
                Math.abs(v - row) < 8 / scale + 0.34 &&
                Math.abs(u - col) < width / (2 * scale) + 0.34,
            )
          )
            continue;
        }
        labels.push({ x, y, width, slot: i });
        if (dx || dy === -2) {
          // Connect displaced badges to the edge of the matching glyph.
          const distance = Math.hypot(x - p.x, y - p.y);
          const start = (gap - 9) / distance;
          ctx.beginPath();
          ctx.moveTo(p.x + (x - p.x) * start, p.y + (y - p.y) * start);
          ctx.lineTo(x, y);
          ctx.lineWidth = 1;
          ctx.strokeStyle = dark ? "#bac9da99" : "#47556999";
          ctx.stroke();
        }
        ctx.beginPath();
        const half = control ? 7 : 8;
        ctx.roundRect(x - width / 2, y - half, width, half * 2, 3.5);
        ctx.fillStyle = held
          ? "#c52232"
          : control
            ? dark
              ? "#1c1c1ef2"
              : "#fffffff2"
            : chosen
              ? "#0071e3"
              : "#243140";
        ctx.fill();
        ctx.lineWidth = control ? 0.8 : 1;
        ctx.strokeStyle = held
          ? "#fff"
          : control
            ? chosen
              ? highlight
              : dark
                ? "#ffffff20"
                : "#00000016"
            : "#30384088";
        ctx.stroke();
        ctx.fillStyle = held
          ? "white"
          : control
            ? chosen
              ? highlight
              : dark
                ? "#f5f5f7"
                : "#1d1d1f"
            : "white";
        ctx.fillText(text, x, y + 0.5);
        break;
      }
    }
  }
  return {
    backend: "2D",
    draw,
    fit() {
      camera.reset();
      requestDraw();
    },
    zoom(factor) {
      update(camera.gesture(factor));
    },
  };
}
