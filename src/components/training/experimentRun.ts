import {
  maxTrainingRobots,
  type TrainingFrame,
  type TrainingResult,
} from "../../contracts/adapters/localTraining.ts";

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
export const trainingDefaults = { robots: 20, maxGenerations: 6 };
export const defaultSettings = {
  ...trainingDefaults,
  seconds: 300,
  seed: 6601,
  fast: false,
  auto: false,
};
export type Settings = typeof defaultSettings;
export const limits = {
  robots: { min: 2, max: maxTrainingRobots },
  maxGenerations: { min: 1, max: 100 },
  seconds: { min: 1, max: 300 },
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

// EngineConfig::warehouse() for the versioned one-metre profile only.
export function experimentSpeedLimit(config: Run["config"]) {
  return compatiblePhysics(config) ? 1 : undefined;
}
