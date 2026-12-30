import type { MapTopology, RasterMap } from "../../domain/map/types.ts";
import type { Robot } from "../../domain/robot/types.ts";
import type { Order } from "../../domain/order/types.ts";
import {
  worldToScreen,
  type GridCell,
  type MapDimensions,
} from "../../utils/coordinates/coordinates.ts";
import { getNodeTypeUiMeta } from "../../utils/map/topology.ts";
import {
  findRobotOrder,
  selectionColor,
  selectionFill,
} from "./mapRobotDisplay.ts";
import type { RobotTrail } from "./robotTrails.ts";

interface CanvasView {
  baseWidth: number;
  baseHeight: number;
  mapDim: MapDimensions;
  isDark: boolean;
}
export function drawNodeHighlights(
  ctx: CanvasRenderingContext2D,
  {
    baseWidth,
    baseHeight,
    mapDim,
    isDark,
    hoverCell,
    topology,
    robotPlacementNodeIds,
    selectedNodeId,
    glow,
  }: CanvasView & {
    hoverCell?: GridCell;
    topology: MapTopology | null;
    robotPlacementNodeIds: number[];
    selectedNodeId: number | null;
    glow: boolean;
  },
) {
  const { widthCells, heightCells } = mapDim;
  const cellW = baseWidth / widthCells,
    cellH = baseHeight / heightCells;
  if (hoverCell) {
    const hx = (hoverCell.column / widthCells) * baseWidth;
    const hy = ((heightCells - 1 - hoverCell.row) / heightCells) * baseHeight;
    ctx.save();
    ctx.fillStyle = isDark
      ? "rgba(41, 151, 255, 0.16)"
      : "rgba(0, 113, 227, 0.12)";
    ctx.beginPath();
    ctx.roundRect(hx + 1, hy + 1, cellW - 2, cellH - 2, 5);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = isDark ? "#2997FF" : "#0071E3";
    ctx.stroke();
    ctx.restore();
  }

  if (topology) {
    ctx.save();
    for (const [index, id] of robotPlacementNodeIds.entries()) {
      const node = topology.nodeMap.get(id);
      if (!node) continue;
      const nx = node.column * cellW;
      const ny = (heightCells - 1 - node.row) * cellH;
      ctx.fillStyle = "rgba(0, 113, 227, 0.3)";
      ctx.strokeStyle = "#0071E3";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(nx + 1, ny + 1, cellW - 2, cellH - 2, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#0071E3";
      ctx.font = `bold ${Math.max(8, Math.min(14, cellW * 0.4))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(index + 1), nx + cellW / 2, ny + cellH / 2);
    }
    ctx.restore();
  }
  if (selectedNodeId !== null && topology) {
    const node = topology.nodeMap.get(selectedNodeId);
    if (node) {
      const nx = node.column * cellW;
      const ny = (heightCells - 1 - node.row) * cellH;
      const ui = getNodeTypeUiMeta(node.type);

      ctx.save();
      ctx.fillStyle = ui.glowColor;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.roundRect(nx, ny, cellW, cellH, 7);
      ctx.fill();

      ctx.globalAlpha = 1.0;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ui.strokeColor;
      if (glow) {
        ctx.shadowColor = ui.strokeColor;
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}

export function drawFleetOverlays(
  ctx: CanvasRenderingContext2D,
  {
    baseWidth,
    baseHeight,
    mapDim,
    isDark,
    zoom,
    robots,
    orders,
    map,
    selectedRobotId,
    trails,
    showGoals,
    viewLeft,
    viewTop,
    viewRight,
    viewBottom,
  }: CanvasView & {
    zoom: number;
    robots: Robot[];
    orders: Order[];
    map?: RasterMap;
    selectedRobotId: string | null;
    trails?: ReadonlyMap<string, RobotTrail>;
    showGoals: boolean;
    viewLeft: number;
    viewRight: number;
    viewTop: number;
    viewBottom: number;
  },
) {
  if (trails) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    for (const [robotId, trail] of trails) {
      if (trail.points.length < 2) continue;
      const selected = robotId === selectedRobotId;
      ctx.strokeStyle = isDark ? "#64D2FF" : "#0071E3";
      ctx.globalAlpha = selected ? 1 : 0.65;
      ctx.lineWidth = (selected ? 3 : 2) / zoom;
      ctx.beginPath();
      trail.points.forEach((point, index) => {
        const screen = worldToScreen(point, mapDim, baseWidth, baseHeight);
        if (index === 0) ctx.moveTo(screen.x, screen.y);
        else ctx.lineTo(screen.x, screen.y);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  const { widthCells, heightCells } = mapDim;
  const cellW = baseWidth / widthCells,
    cellH = baseHeight / heightCells;
  const cellMin = Math.min(cellW, cellH);
  if ((!showGoals && !selectedRobotId) || !orders.length) return;
  ctx.save();
  const goals = robots.flatMap((robot) => {
    const order = findRobotOrder(robot, orders, map?.mapId, map?.revision);
    return (
      order?.assignments.filter((assign) => assign.robotId === robot.id) ?? []
    );
  });
  goals.sort(
    (a, b) =>
      Number(a.robotId === selectedRobotId) -
      Number(b.robotId === selectedRobotId),
  );
  for (const assign of goals) {
    if (!showGoals && assign.robotId !== selectedRobotId) continue;
    const gx = (assign.goalColumn + 0.5) * cellW;
    const gy = (heightCells - 1 - assign.goalRow + 0.5) * cellH;

    if (
      gx < viewLeft - 30 ||
      gx > viewRight + 30 ||
      gy < viewTop - 30 ||
      gy > viewBottom + 30
    ) {
      continue;
    }

    const isAssignedToSelected = assign.robotId === selectedRobotId;
    const goalR = isAssignedToSelected ? cellMin * 0.55 : cellMin * 0.4;

    ctx.beginPath();
    ctx.arc(gx, gy, goalR, 0, Math.PI * 2);
    ctx.fillStyle = isAssignedToSelected
      ? selectionFill(isDark)
      : "rgba(0, 113, 227, 0.08)";
    ctx.fill();
    ctx.strokeStyle = isAssignedToSelected
      ? selectionColor(isDark)
      : isDark
        ? "#2997FF"
        : "#0071E3";
    ctx.lineWidth = isAssignedToSelected ? 3 : 1.2;
    ctx.setLineDash(isAssignedToSelected ? [] : [4, 3]);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(gx, gy, Math.max(2, cellMin * 0.1), 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  }
  ctx.restore();
}
