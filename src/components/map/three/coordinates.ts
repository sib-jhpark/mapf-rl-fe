import type { Robot } from "../../../domain/robot/types.ts";
import {
  cellToWorld,
  type MapDimensions,
  type Point2D,
} from "../../../utils/coordinates/coordinates.ts";

// Scene space uses metres, Y up, north along -Z. Local robot forward is +X,
// so the server's counterclockwise yaw is already the correct Y rotation.
export function scenePosition(map: MapDimensions, point: Point2D) {
  return {
    x:
      point.x -
      map.origin.xMeters -
      (map.widthCells * map.resolutionMeters) / 2,
    z:
      (map.heightCells * map.resolutionMeters) / 2 -
      (point.y - map.origin.yMeters),
  };
}

export function cellPosition(map: MapDimensions, column: number, row: number) {
  return scenePosition(
    map,
    cellToWorld({ column, row }, map.resolutionMeters, map.origin),
  );
}

export function shortestTurn(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function isOutdated(robot: Robot, streamCurrent: boolean) {
  return (
    !streamCurrent ||
    robot.freshness !== "CURRENT" ||
    robot.connectivity !== "CONNECTED"
  );
}

// Blend between two confirmed samples only. Never coast past the latest
// report, smooth a stop, or cut diagonally through a corner on a sparse feed.
export function blendDuration(previous: Robot, next: Robot, cellSize: number) {
  const dt = next.simulationTimeMs - previous.simulationTimeMs;
  const dx = Math.abs(previous.pose.xMeters - next.pose.xMeters);
  const dy = Math.abs(previous.pose.yMeters - next.pose.yMeters);
  if (
    previous.id !== next.id ||
    previous.sessionEpoch !== next.sessionEpoch ||
    previous.simulatorBootId !== next.simulatorBootId ||
    previous.currentOrderId !== next.currentOrderId ||
    previous.orderUpdateId !== next.orderUpdateId ||
    next.stateVersion <= previous.stateVersion ||
    dt <= 0 ||
    dt > 500 ||
    isOutdated(previous, true) ||
    isOutdated(next, true) ||
    next.safety !== "NORMAL" ||
    next.operationalState !== "EXECUTING" ||
    Math.min(dx, dy) > 0.001 ||
    Math.max(dx, dy) > cellSize
  )
    return 0;
  return Math.min(dt, 160);
}
