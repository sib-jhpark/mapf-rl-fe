import { Vector3, type PerspectiveCamera } from "three/webgpu";
import type { RasterMap } from "../../../domain/map/types.ts";
import type { Robot } from "../../../domain/robot/types.ts";
import type { Point2D } from "../../../utils/coordinates/coordinates.ts";
import { scenePosition } from "./coordinates.ts";
import type { VehiclePose } from "./vehicles.ts";

export interface MonitorFrame {
  robots: Robot[];
  selectedId: string | null;
  current: boolean;
  labels: boolean;
  follow: boolean;
  route?: readonly Point2D[];
  trail?: readonly Point2D[];
  alerts: ReadonlySet<string>;
}

// Keep text and route annotations crisp when the 3D resolution is capped.
// Lines are display overlays. They never feed back into a motion request.
export function createOverlay(canvas: HTMLCanvasElement, map: RasterMap) {
  const ctx = canvas.getContext("2d")!;
  const v = new Vector3();
  const unit = map.resolutionMeters;

  return function paint(
    camera: PerspectiveCamera,
    poses: VehiclePose[],
    frame: MonitorFrame,
  ) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const project = (x: number, z: number, height: number) => {
      v.set(x, height * unit, z).project(camera);
      if (v.z < -1 || v.z > 1) return null;
      return { x: ((v.x + 1) * w) / 2, y: ((1 - v.y) * h) / 2 };
    };

    function trace(points: readonly Point2D[], planned: boolean) {
      ctx.save();
      ctx.beginPath();
      let last: Point2D | null = null;
      for (const p of points) {
        const at = scenePosition(map, p);
        const pt = project(at.x, at.z, 0.025);
        if (pt) {
          if (last) ctx.lineTo(pt.x, pt.y);
          else ctx.moveTo(pt.x, pt.y);
        }
        last = pt;
      }
      if (!planned) ctx.setLineDash([4, 6]);
      ctx.strokeStyle = "rgba(6, 17, 32, .72)";
      ctx.lineWidth = planned ? 5 : 4;
      ctx.stroke();
      ctx.strokeStyle = planned ? "#c4b5fd" : "#67e8f9";
      ctx.lineWidth = planned ? 2.8 : 2;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 6;
      ctx.stroke();
      if (planned && last) {
        ctx.beginPath();
        ctx.arc(last.x, last.y, 6, 0, 2 * Math.PI);
        ctx.fillStyle = "#4c1d95";
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Project the selection brackets in world space. Their stroke stays the
    // same width in screen pixels while zooming. Do not imply a heading for
    // stale telemetry or obscure a protective stop with a selection colour.
    function selection(pose: VehiclePose, tint: string) {
      const centre = project(pose.x, pose.z, 0.04);
      if (!centre) return;
      const at = (angle: number, radius: number) =>
        project(
          pose.x + unit * radius * Math.cos(angle),
          pose.z - unit * radius * Math.sin(angle),
          0.04,
        );
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const heading = pose.yaw + (i * Math.PI) / 2;
        for (let j = 0; j <= 8; j++) {
          const p = at(heading + 0.22 + j * 0.14, 0.55);
          if (!p) continue;
          if (!j) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
      }
      const nose = at(pose.yaw, 0.64);
      const a = at(pose.yaw - 0.16, 0.51),
        b = at(pose.yaw + 0.16, 0.51);
      if (nose && a && b) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(nose.x, nose.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#061423aa";
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = tint;
      ctx.stroke();
      ctx.restore();
    }
    const selected = poses.find((p) => p.selected);
    if (selected && !selected.stale) {
      if (frame.trail) trace(frame.trail, false);
      if (frame.route) trace(frame.route, true);
    }

    const blockers = new Set(
      selected?.stale ? [] : selected?.robot.trafficWait?.blockingRobotIds,
    );
    const anchor = selected && project(selected.x, selected.z, 0.55);
    if (anchor && blockers.size) {
      ctx.save();
      ctx.strokeStyle = "#ffb947";
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 5]);
      for (const pose of poses) {
        if (!blockers.has(pose.robot.id) || pose.stale) continue;
        const dest = project(pose.x, pose.z, 0.55);
        if (!dest) continue;
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(dest.x, dest.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.font = "600 11px 'Inter', 'Pretendard', sans-serif";
    ctx.textBaseline = "middle";
    const occupied: { x: number; y: number; width: number }[] = [];
    // Prioritize the selection, safety events and traffic waits when dense.
    const queues: VehiclePose[][] = [[], [], [], []];
    for (const p of poses) {
      const r = p.robot;
      const critical =
        frame.alerts.has(r.id) || !["NORMAL", "WAIT"].includes(r.safety);
      const priority = p.selected
        ? 0
        : critical
          ? 1
          : p.stale || r.trafficWait || blockers.has(r.id)
            ? 2
            : 3;
      if (frame.labels || priority < 2) queues[priority].push(p);
    }
    for (const group of queues) {
      for (const pose of group) {
        if (occupied.length >= 48) return;
        const pt = project(
          pose.x,
          pose.z,
          pose.robot.stationState?.loaded ? 0.63 : 0.47,
        );
        if (!pt || pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) continue;
        const r = pose.robot;
        const alarm =
          frame.alerts.has(r.id) || !["NORMAL", "WAIT"].includes(r.safety);
        const waiting = !!r.trafficWait || r.safety === "WAIT";
        const tint = alarm
          ? "#ff98a6"
          : pose.stale
            ? "#adbccd"
            : waiting || blockers.has(r.id)
              ? "#fcd272"
              : pose.selected
                ? "#7cecff"
                : "rgba(200,220,245,.38)";
        if (pose.selected && !pose.stale) selection(pose, tint);
        const marker = alarm
          ? "!"
          : pose.stale
            ? "?"
            : waiting
              ? "Ⅱ"
              : blockers.has(r.id)
                ? "◆"
                : pose.selected
                  ? "◎"
                  : "";
        const id =
          r.id.length > 20 ? r.id.slice(0, 10) + "…" + r.id.slice(-6) : r.id;
        const text = [
          marker,
          id,
          alarm ? (r.safety === "NORMAL" ? "ALERT" : r.safety) : "",
          pose.stale ? "STALE" : waiting ? "WAIT" : "",
        ]
          .filter(Boolean)
          .join("  ");
        const width = ctx.measureText(text).width + 16;
        const x = Math.max(2, Math.min(w - width - 2, pt.x - width / 2));
        const centre = pose.selected ? project(pose.x, pose.z, 0.04) : null;
        const offset = centre
          ? Math.min(76, Math.max(0, (centre.y - pt.y) * 0.75))
          : 0;
        const y = Math.max(2, pt.y - 28 - offset);
        if (
          occupied.some(
            (box) =>
              Math.abs(box.y - y) < 24 &&
              x < box.x + box.width + 4 &&
              x + width + 4 > box.x,
          )
        )
          continue;
        occupied.push({ x, y, width });
        if (pose.selected && y + 21 < pt.y) {
          ctx.beginPath();
          ctx.moveTo(Math.min(x + width - 6, Math.max(x + 6, pt.x)), y + 21);
          ctx.lineTo(pt.x, pt.y);
          ctx.strokeStyle = tint;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.roundRect(x, y, width, 21, 6);
        ctx.fillStyle = alarm ? "#7f1d2d" : "rgba(8, 20, 34, .91)";
        ctx.fill();
        ctx.strokeStyle = tint;
        ctx.lineWidth = pose.selected ? 1.7 : 1;
        ctx.stroke();
        ctx.fillStyle = "#f5faff";
        ctx.fillText(text, x + 8, y + 11);
      }
    }
  };
}
