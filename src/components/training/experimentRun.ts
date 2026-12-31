import type { Motion } from "./experimentMotion.ts";
import {
  maxTrainingRobots,
  type TrainingFrame,
  type TrainingResult,
} from "../../contracts/adapters/localTraining.ts";

import { allRobotModels, type RobotModel } from "../../domain/robot/types.ts";
import { robotSymbols } from "../map/robotSymbols.ts";
import type { Saved } from "./experimentMap.ts";
export type Fleet = Partial<Record<RobotModel, number>>;

export function fleetDefaults(map: Saved): Fleet | undefined {
  if (!map.fleetOptions?.length) return;
  return Object.fromEntries(
    map.fleetOptions.filter((v) => v.count > 0).map((v) => [v.model, v.count]),
  );
}

// The catalog lists models in the same slot order as the CAPA worker.
export function fleetSlots(map: Saved, fleet?: Fleet) {
  if (!fleet || !map.fleetOptions || !inRange(fleetTotal(fleet), limits.robots))
    return;
  return map.fleetOptions.flatMap(({ model }) =>
    Array.from({ length: fleet[model] ?? 0 }, () => model),
  );
}

export function fleetLabel(fleet: Fleet, ko: boolean, motion?: Motion) {
  return allRobotModels
    .filter((m) => fleet[m])
    .map((m) => {
      const name = robotSymbols[m][ko ? "ko" : "en"] + " × " + fleet[m];
      const p = motion?.[m];
      if (!p) return name;
      return (
        name +
        " (" +
        p.speed +
        " m/s · " +
        p.acceleration +
        "/" +
        p.deceleration +
        " m/s² · " +
        p.jerk +
        " m/s³)"
      );
    })
    .join(" · ");
}

export function fleetKey(fleet?: Fleet) {
  return (
    fleet &&
    JSON.stringify(
      Object.fromEntries(
        allRobotModels
          .filter((m) => fleet[m] !== undefined)
          .map((m) => [m, fleet[m]]),
      ),
    )
  );
}

export function fleetTotal(fleet: Fleet) {
  const values = Object.values(fleet);
  return values.every((n) => Number.isInteger(n) && n >= 0 && n <= 100)
    ? values.reduce((sum, n) => sum + n, 0)
    : NaN;
}

export const localPolicies = {
  astar: "A*",
  yield: "Yield",
  "yield-north": "Yield North",
  "yield-east": "Yield East",
  "yield-south": "Yield South",
  "yield-west": "Yield West",
};
export const centralPlanners = {
  core: "Core",
  space_time_astar: "Space-Time A*",
  sipp: "SIPP",
  lacam: "LaCAM",
  rolling_sipp: "Rolling SIPP",
};
const baselines = { ...localPolicies, ...centralPlanners };
export const baselineIds = Object.keys(baselines);
export const methods: Record<string, string> = { ...baselines, r5: "MBRL" };
type Policy = { generation: number; accepted: boolean; manifest: string };
export interface Run {
  runId: string;
  config: {
    physicsEngine?: string;
    motionProfile?: string;
    robots: number;
    seed: number;
    mapId: string;
    revision: number;
    mode: "train" | "compare";
    maxGenerations: number;
    ticks: number;
    methods: string[];
    fast: boolean;
    capaSamples?: number;
    orderMode?: "continuous-random-v1";
    fleet?: Fleet;
    motion?: Motion;
    remeasure?: boolean;
    policyRun?: string;
    generation?: number;
  };
  status: string;
  createdAt: string;
  error?: string;
  ticks?: number;
  elapsedSeconds?: number;
  policies?: Policy[];
  recordings?: string[];
  reference?: Policy & { runId: string };
  progress?: {
    seq: number;
    stage: string;
    generation: number;
    parentGeneration?: number;
    episodeTick?: number | null;
    completedJobs?: number;
    caseIndex: number;
    caseTotal: number;
    frame?: TrainingFrame;
    method?: string;
    ticks: number;
    elapsedSeconds: number;
    tickRate: number;
    fit?: { depth: number; horizon: number };
  };
  generations?: (TrainingResult & {
    unverified?: string[];
    reasons: string[];
    elapsedSeconds: number;
    samples: { chain: number; reyield: number };
    capacityGroups: number;
  })[];
  results?: {
    method: string;
    status: string;
    error?: string;
    minimum?: number;
    maximum?: number;
    stddev?: number;
    validSamples?: number;
    measurementCount?: number;
    previousEngine?: boolean;
    measuredAt?: string;
    sourceRun?: string;
    capa?: number;
    success?: number;
    waitSeconds?: number;
    collisions?: number;
    support?: number;
    starved?: number;
    connectivity?: Record<string, number>;
    controllerMs?: number;
    chains?: number;
    reyields?: number;
    cases?: {
      case: string;
      capa?: number;
      reason: string;
      decisionUs: Record<string, number>;
      replans: number;
      elapsedTicks: number;
      distanceMeters: number;
      safetyDenials: number;
    }[];
    paired?: { capaDifference?: { lower95: number | null } };
  }[];
  latestCapa?: number;
  trend?: { method: string; capa: number }[];
}
export interface Active {
  available: boolean;
  busy: boolean;
  run?: Run;
}

// A run's configuration is immutable and its worker numbers every publication.
export function reconcileActive(
  previous: Active | undefined,
  next: Active,
): Active {
  return previous &&
    previous.available === next.available &&
    previous.busy === next.busy &&
    previous.run?.runId === next.run?.runId &&
    previous.run?.status === next.run?.status &&
    previous.run?.error === next.run?.error &&
    previous.run?.progress?.seq === next.run?.progress?.seq
    ? previous
    : next;
}

export const num = (v?: number | null) =>
  v != null && Number.isFinite(v) ? v.toFixed(1) : "—";
const labels: Record<string, string> = {
  COMPLETED: "완료",
  RUNNING: "실행 중",
  STOPPED: "중단",
  STOPPING: "중단 중",
  FAILED: "실패",
  INVALID: "무효",
  QUEUED: "대기",
  BASELINE: "초기 기준",
  INSUFFICIENT_EVIDENCE: "근거 부족",
  REGRESSED: "성능 저하",
  EQUIVALENT: "동등",
  IMPROVED: "개선",
};
export function experimentStatus(value: string, ko: boolean) {
  return ko ? (labels[value] ?? value) : value;
}

export const ticksPerSecond = 10;

// Both counters and simulated time restart with each CAPA sample.
export function liveCapa(frame: TrainingFrame) {
  let completed = 0;
  let held = 0;
  for (const robot of frame.robots) {
    completed += robot.jobs;
    if (robot.held) held++;
  }
  const hourly =
    frame.tick > 0
      ? (completed * 3600 * ticksPerSecond) / frame.tick
      : undefined;
  return { completed, held, hourly };
}

export const trainingDefaults = { robots: 20, maxGenerations: 6 };
export const defaultSettings = {
  ...trainingDefaults,
  seconds: 300,
  seed: 6601,
  fast: false,
  auto: false,
};
export type Settings = typeof defaultSettings & {
  fleet?: Fleet;
  motion?: Motion;
  manual?: Partial<Record<RobotModel, boolean>>;
};
export const limits = {
  robots: { min: 2, max: maxTrainingRobots },
  maxGenerations: { min: 1, max: 100 },
  seconds: {
    min: 1,
    max: Math.floor(Number.MAX_SAFE_INTEGER / ticksPerSecond),
  },
  seed: { min: 0, max: 2147483647 },
};
export function inRange(n: number, { min, max }: { min: number; max: number }) {
  return Number.isInteger(n) && n >= min && n <= max;
}
export function workloadFrom({ robots, seed, ticks }: Run["config"]) {
  return { robots, seed, seconds: ticks / ticksPerSecond };
}
export function settingsFrom(config: Run["config"]): Settings {
  return {
    ...workloadFrom(config),
    ...(config.motion ? { motion: config.motion } : {}),
    maxGenerations: config.maxGenerations,
    fast: config.fast,
    auto: config.mode === "train" && config.methods.length > 0,
  };
}
export function runConfig(
  map: Pick<Run["config"], "mapId" | "revision">,
  settings: Settings,
  mode: Run["config"]["mode"],
  checked: string[],
  policy: string,
): Run["config"] {
  const { robots, seed, seconds, maxGenerations, fast, auto } = settings;
  const [policyRun, generation] = policy.split("/");
  return {
    mapId: map.mapId,
    revision: map.revision,
    mode,
    ...(settings.motion ? { motion: settings.motion } : {}),
    ...(settings.fleet ? { fleet: settings.fleet } : {}),
    robots,
    seed,
    ticks: seconds * ticksPerSecond,
    fast,
    // A comparison can run while the hidden attempts input is empty.
    maxGenerations:
      mode === "compare" && !inRange(maxGenerations, limits.maxGenerations)
        ? 1
        : maxGenerations,
    methods: mode === "train" ? (auto ? baselineIds : []) : checked,
    ...(mode === "compare" && policyRun
      ? { policyRun, generation: Number(generation) }
      : {}),
  };
}

export function compatiblePhysics(c: Run["config"]) {
  return (
    c.physicsEngine === "warehouse-v1" &&
    c.motionProfile === "warehouse-default-v1"
  );
}

export type ExperimentLimits = number | Partial<Record<RobotModel, number>>;
export function experimentSpeedLimit(
  config: Run["config"],
  map: Saved,
): ExperimentLimits | undefined {
  if (!compatiblePhysics(config)) return;
  if (!config.fleet) return 1;
  return Object.fromEntries(
    (map.fleetOptions ?? []).map(({ model, speed }) => [
      model,
      config.motion?.[model]?.speed ?? speed,
    ]),
  );
}

// Catalog runs are scoped to one map revision. A newer rejected attempt never
// supersedes a previously accepted policy.
export type FinalPolicy = Policy & { run: Run; id: string };
export function finalPolicy(runs: Run[]): FinalPolicy | undefined {
  const candidates = runs
    .filter(
      (r) =>
        r.config.mode === "train" &&
        r.status === "COMPLETED" &&
        compatiblePhysics(r.config) &&
        r.policies?.length,
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  let fallback: FinalPolicy | undefined;
  for (const run of candidates) {
    const policies = [...(run.policies ?? [])].sort(
      (a, b) => b.generation - a.generation,
    );
    for (const policy of policies) {
      const choice = {
        ...policy,
        run,
        id: run.runId + "/" + policy.generation,
      };
      if (policy.accepted) return choice;
      fallback ??= choice;
    }
  }
  return fallback;
}

export type EpisodeBudget = {
  first: number;
  subsequent: number;
  extraPerIteration: number;
};

export function episodeRange(iterations: number, budget?: EpisodeBudget) {
  if (!budget || !inRange(iterations, limits.maxGenerations)) return;
  const { first, subsequent, extraPerIteration } = budget;
  if (
    ![first, subsequent, extraPerIteration].every(Number.isSafeInteger) ||
    first < 1 ||
    subsequent < 1 ||
    extraPerIteration < 0
  )
    return;
  const minimum = first + (iterations - 1) * subsequent;
  const maximum = minimum + iterations * extraPerIteration;
  return Number.isSafeInteger(maximum) ? { minimum, maximum } : undefined;
}

export function trainingSummary(c: Run["config"], ko: boolean) {
  const duration = c.ticks / ticksPerSecond;
  return ko
    ? `최대 학습 반복 ${c.maxGenerations}회 · 에피소드당 최대 ${duration}초 · 난수 시드 ${c.seed}`
    : `Up to ${c.maxGenerations} iterations · ${duration}s per episode · Random seed ${c.seed}`;
}

export function capaOrderLabel(config: Run["config"], ko: boolean) {
  if (config.orderMode === "continuous-random-v1")
    return ko ? "연속 랜덤" : "Continuous random";
  return ko ? "기존 왕복" : "Legacy shuttle";
}
