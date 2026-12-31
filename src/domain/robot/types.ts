/**
 * Typed domain models for Robot state and telemetry.
 */
import type { CreateRobotRequest } from "../../contracts/provisioning.generated.ts";

export type RobotModel = NonNullable<CreateRobotRequest["robotModel"]>;
export const robotModels = ["lift", "roller", "stacker"] as const;
export const fulfillmentModels = ["P", "M", "G"] as const;
export const allRobotModels: readonly RobotModel[] = [
  ...robotModels,
  ...fulfillmentModels,
];
export function isRobotModel(value: unknown): value is RobotModel {
  return allRobotModels.some((model) => model === value);
}

export type RobotOperationalState =
  | "IDLE"
  | "EXECUTING"
  | "HELD"
  | "STOPPED"
  | "CHARGING"
  | "UNKNOWN";

export type ConnectivityState = "CONNECTED" | "DEGRADED" | "DISCONNECTED";

export type FreshnessState = "CURRENT" | "STALE" | "PARTIAL" | "UNKNOWN";

export type SafetyState =
  | "NORMAL"
  | "WAIT"
  | "CONTROLLED_STOP"
  | "EMERGENCY_STOP"
  | "REJECT"
  | "FAULT";

export interface RobotPose {
  xMeters: number;
  yMeters: number;
  yawRadians: number;
}

export interface ActiveController {
  mode: string;
  identity: string;
  contentDigestSha256?: string;
}

export interface Robot {
  robotModel?: RobotModel;
  trafficWait?: import("../../contracts/provisioning.generated.ts").TrafficWait;
  id: string;
  contentDigestSha256?: string;
  stateVersion: number;
  simulationTimeMs: number;
  occurredAtUtc: string;
  pose: RobotPose;
  operationalState: RobotOperationalState;
  connectivity: ConnectivityState;
  freshness: FreshnessState;
  safety: SafetyState;
  activeController: ActiveController;
  currentOrderId?: string;
  orderUpdateId?: number;
  sessionEpoch?: number;
  simulatorBootId?: string;
  simulatorId?: string;
  batteryPercent?: number;
  stationActionsVersion?: string;
  bufferState?: import("../../contracts/buffer.generated.ts").BufferState;
  stationState?: import("../../contracts/adapters/stationAdapter.ts").StationState;
}
