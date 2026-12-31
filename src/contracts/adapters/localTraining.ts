import { isRobotModel } from "../../domain/robot/types.ts";
// Local-only Core 1.0.0 snapshots and opt-in 1.1.0 motion windows.
// Simulation samples stay separate from the operational snapshot and command store.
const states = [
  "QUEUED",
  "RUNNING",
  "STOPPING",
  "STOPPED",
  "COMPLETED",
  "FAILED",
] as const;
const stages = ["BASELINE", "COLLECT", "FIT", "EVALUATE", "DECIDE"] as const;
export const maxTrainingRobots = 100;
export const maxTrainingCells = 4096;
export const maxExperimentSide = 256;
export const maxExperimentCells = maxExperimentSide ** 2;
export type TrainingCommand =
  | { requestId: string; robots: number; maxGenerations: number }
  | { requestId: string; runId: string };

export type PayloadPose = [
  kind: number,
  x: number,
  y: number,
  yaw: number,
  lift: number,
  owner: number,
  extension: number,
];
export interface Transfer {
  slot: number;
  pick: number;
  place: number;
  from: [number, number];
  to: [number, number];
}
export interface StationPose {
  slot?: number;
  elapsed?: number;
  x: number;
  z: number;
  side: number;
  pick: boolean;
  headZ: number;
  headY: number;
  vacuum: boolean;
  boxZ: number | null;
  boxY: number;
}
export interface TrainingFrame {
  robotIds?: string[];
  noSelection?: boolean;
  cargo?: PayloadPose[];
  conveyors?: StationPose[];
  cartons?: number[];
  scene: string;
  kind: string;
  tick: number;
  limit: number;
  free: [number, number][];
  robots: {
    robotModel?: import("../../domain/robot/types.ts").RobotModel;
    x: number;
    y: number;
    heading: 0 | 1 | 2 | 3;
    yawRadians?: number | null;
    goal: [number, number];
    jobs: number;
    held: boolean;
  }[];
}

export interface TrainingResult {
  generation: number;
  accepted: boolean | null;
  status: string;
  capa: number;
  successes: number;
  cases: number;
  supportRequests: number;
  starved: number;
  chains: number;
  reyields: number;
}

export interface MotionWindow {
  tickMs: 100;
  frames: {
    tick: number;
    robots: [
      x: number,
      y: number,
      yaw: number,
      heading: 0 | 1 | 2 | 3,
      goalX: number,
      goalY: number,
      jobs: number,
      held: boolean,
    ][];
  }[];
}

export interface TrainingProgress {
  motion?: MotionWindow | null;
  seq: number;
  updatedAt: string;
  stage: (typeof stages)[number];
  generation: number;
  parentGeneration: number;
  caseIndex: number;
  caseTotal: number;
  replayGeneration?: number | null;
  fit?: {
    table: "primary" | "secondary";
    depth: number;
    horizon: number;
  } | null;
  frame: TrainingFrame | null;
  results: TrainingResult[];
}

export interface TrainingRun {
  runId: string;
  robots: number;
  maxGenerations: number;
  status: (typeof states)[number];
  createdAt: string;
  updatedAt: string;
  error: string | null;
  progress: TrainingProgress | null;
}

export interface TrainingSnapshot {
  contractVersion: "1.0.0" | "1.1.0";
  available: boolean;
  run: TrainingRun | null;
}

const validCount = (n: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
const point = (p: number[]) =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isSafeInteger);
const utc = (s: string) =>
  typeof s === "string" &&
  /(?:Z|\+00:00)$/.test(s) &&
  Number.isFinite(Date.parse(s));
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function validFrame(frame: TrainingFrame, cellLimit = maxTrainingCells) {
  return (
    frame &&
    typeof frame.scene === "string" &&
    typeof frame.kind === "string" &&
    validCount(frame.limit, 1) &&
    validCount(frame.tick, 0, frame.limit) &&
    Array.isArray(frame.free) &&
    validCount(frame.free.length, 1, cellLimit) &&
    frame.free.every(point) &&
    Array.isArray(frame.robots) &&
    validCount(frame.robots.length, 1, maxTrainingRobots) &&
    frame.robots.every(
      (r) =>
        r &&
        Number.isFinite(r.x) &&
        Number.isFinite(r.y) &&
        validCount(r.heading, 0, 3) &&
        (r.robotModel == null || isRobotModel(r.robotModel)) &&
        (r.yawRadians == null || Number.isFinite(r.yawRadians)) &&
        point(r.goal) &&
        validCount(r.jobs) &&
        typeof r.held === "boolean",
    )
  );
}

// A packet can only describe a contiguous suffix of the current scene.
function validMotion(frame: TrainingFrame, motion: MotionWindow) {
  const rows = motion.frames;
  return (
    motion.tickMs === 100 &&
    Array.isArray(rows) &&
    validCount(rows.length, 1, Math.min(frame.tick, 12)) &&
    rows.every(
      (row, i) =>
        row?.tick === frame.tick - rows.length + i &&
        Array.isArray(row.robots) &&
        row.robots.length === frame.robots.length &&
        row.robots.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 8 &&
            Number.isFinite(p[0]) &&
            Number.isFinite(p[1]) &&
            Number.isFinite(p[2]) &&
            validCount(p[3], 0, 3) &&
            Number.isSafeInteger(p[4]) &&
            Number.isSafeInteger(p[5]) &&
            validCount(p[6]) &&
            typeof p[7] === "boolean",
        ),
    )
  );
}

function validResult(result: TrainingResult) {
  return (
    result &&
    validCount(result.generation) &&
    (result.generation === 0
      ? result.accepted === null
      : typeof result.accepted === "boolean") &&
    typeof result.status === "string" &&
    Number.isFinite(result.capa) &&
    result.capa >= 0 &&
    validCount(result.cases, 1) &&
    validCount(result.successes, 0, result.cases) &&
    [
      result.supportRequests,
      result.starved,
      result.chains,
      result.reyields,
    ].every((n) => validCount(n))
  );
}

export function adaptTraining(value: unknown): TrainingSnapshot {
  const data = value as TrainingSnapshot;
  if (
    (data?.contractVersion !== "1.0.0" && data?.contractVersion !== "1.1.0") ||
    typeof data.available !== "boolean"
  )
    throw new Error("Unsupported local training response");
  const run = data.run;
  if (run === null) return data;
  if (
    !run ||
    !uuid.test(run.runId) ||
    !states.includes(run.status) ||
    !utc(run.createdAt) ||
    !utc(run.updatedAt) ||
    !validCount(run.robots, 2, maxTrainingRobots) ||
    !validCount(run.maxGenerations, 1, 100) ||
    !(run.error === null || typeof run.error === "string")
  )
    throw new Error("Invalid training run");
  const p = run.progress;
  if (
    p !== null &&
    (!p ||
      !validCount(p.seq, 1) ||
      !utc(p.updatedAt) ||
      !stages.includes(p.stage) ||
      !validCount(p.generation, 0, run.maxGenerations) ||
      !validCount(p.parentGeneration, 0, p.generation) ||
      !validCount(p.caseTotal) ||
      !validCount(p.caseIndex, 0, p.caseTotal) ||
      (p.replayGeneration != null &&
        !validCount(p.replayGeneration, 0, p.generation)) ||
      !Array.isArray(p.results) ||
      p.results.length > run.maxGenerations + 1 ||
      !p.results.every(validResult) ||
      (p.fit != null &&
        (p.stage !== "FIT" ||
          !["primary", "secondary"].includes(p.fit.table) ||
          !validCount(p.fit.horizon, 1) ||
          !validCount(p.fit.depth, 0, p.fit.horizon))) ||
      (p.motion != null &&
        (data.contractVersion !== "1.1.0" ||
          !p.frame ||
          !Array.isArray(p.frame.robots) ||
          !validMotion(p.frame, p.motion))) ||
      (p.frame !== null &&
        (p.stage === "FIT" || p.stage === "DECIDE" || !validFrame(p.frame))))
  )
    throw new Error("Invalid training progress");
  return data;
}

/** The warehouse fixture loops. A DEV capture includes its final boundary and stops. */
export interface Trajectory {
  robotModels?: import("../../domain/robot/types.ts").RobotModel[];
  cargoFrames?: PayloadPose[][];
  transfers?: Transfer[];
  contractVersion: "1.0.0";
  kind: "preview" | "continuous";
  scene: string;
  tickMs: 100;
  periodTicks: number;
  free: TrainingFrame["free"];
  frames: [number, number, number, number, number, number?, boolean?][][];
}

export function adaptTrajectory(
  value: unknown,
  kind: Trajectory["kind"],
  experiment = false,
): Trajectory {
  const c = value as Trajectory;
  const n = c?.frames?.[0]?.length;
  const preview = kind === "preview";
  if (
    preview &&
    (!Array.isArray(c?.cargoFrames) || !Array.isArray(c.transfers) || n !== 24)
  )
    throw new Error("Expected a complete 24-AMR preview");
  if (
    c?.cargoFrames != null &&
    (!preview ||
      !Array.isArray(c.cargoFrames) ||
      c.cargoFrames.length !== c.periodTicks + 1 ||
      !c.cargoFrames.every(
        (f) =>
          Array.isArray(f) &&
          f.length === 24 &&
          f.every(
            (p) =>
              Array.isArray(p) &&
              p.length === 7 &&
              p.every(Number.isFinite) &&
              validCount(p[0], 1, 3) &&
              p[4] >= 0 &&
              p[4] <= 1 &&
              validCount(p[5], -1, n - 1) &&
              p[6] >= 0 &&
              p[6] <= 1,
          ),
      ))
  )
    throw new Error("Invalid load trajectory");
  if (
    c?.transfers != null &&
    (!preview ||
      !Array.isArray(c.transfers) ||
      c.transfers.length > 24 ||
      !c.transfers.every(
        (t) =>
          validCount(t.slot, 0, n - 1) &&
          point(t.from) &&
          point(t.to) &&
          validCount(t.pick, 0, c.periodTicks - 1) &&
          validCount(t.place, t.pick + 24, t.pick + c.periodTicks - 24),
      ))
  )
    throw new Error("Invalid transfer schedule");
  if (
    c?.contractVersion !== "1.0.0" ||
    (c.robotModels != null &&
      (!Array.isArray(c.robotModels) ||
        c.robotModels.length !== n ||
        !c.robotModels.every(isRobotModel))) ||
    c.kind !== kind ||
    typeof c.scene !== "string" ||
    c.tickMs !== 100 ||
    !validCount(
      c.periodTicks,
      1,
      experiment ? Number.MAX_SAFE_INTEGER : 3000,
    ) ||
    !Array.isArray(c.free) ||
    !validCount(
      c.free.length,
      1,
      experiment ? maxExperimentCells : maxTrainingCells,
    ) ||
    !c.free.every(point) ||
    !Array.isArray(c.frames) ||
    c.frames.length !== c.periodTicks + (preview ? 0 : 1) ||
    !validCount(n, 1, experiment ? 100 : 30) ||
    !c.frames.every(
      (f) =>
        Array.isArray(f) &&
        f.length === n &&
        f.every(
          (p) =>
            Array.isArray(p) &&
            p.length === (preview ? 5 : 7) &&
            Number.isFinite(p[0]) &&
            Number.isFinite(p[1]) &&
            Number.isFinite(p[2]) &&
            Number.isSafeInteger(p[3]) &&
            Number.isSafeInteger(p[4]) &&
            (preview || (validCount(p[5]!) && typeof p[6] === "boolean")),
        ),
    )
  )
    throw new Error("Invalid AMR trajectory");
  return c;
}

export function isTrainingActive(run?: { status: string } | null) {
  return (
    run?.status === "RUNNING" ||
    run?.status === "QUEUED" ||
    run?.status === "STOPPING"
  );
}

// Commands and polling may race. A terminal run must not go live again,
// and late stage snapshots must not rewind an already displayed frame.
export function reconcileTraining(
  current: TrainingSnapshot | undefined,
  next: TrainingSnapshot,
) {
  const a = current?.run,
    b = next.run;
  if (!current || !a || !b) return next;
  if (a.runId !== b.runId)
    return Date.parse(b.createdAt) < Date.parse(a.createdAt) ? current : next;
  if (
    states.indexOf(b.status) < states.indexOf(a.status) ||
    (!isTrainingActive(a) && b.status !== a.status) ||
    Date.parse(b.updatedAt) < Date.parse(a.updatedAt)
  )
    return current;
  const before = a.progress?.frame;
  const progress = b.progress;
  const after = progress?.frame;
  const rewind =
    before &&
    progress &&
    after &&
    a.progress?.generation === progress.generation &&
    a.progress?.stage === progress.stage &&
    a.progress?.caseIndex === progress.caseIndex &&
    before.scene === after.scene &&
    before.kind === after.kind &&
    before.tick > after.tick;
  if (rewind || (progress?.seq ?? 0) <= (a.progress?.seq ?? 0)) {
    if (
      current.available === next.available &&
      a.status === b.status &&
      a.updatedAt === b.updatedAt &&
      a.error === b.error
    )
      return current;
    return { ...next, run: { ...b, progress: a.progress } };
  }
  // The server emits sorted free cells. Preserve their identity across polls
  // so the scene, plan and minimap can share their static geometry.
  if (
    before &&
    progress &&
    after &&
    before.kind === after.kind &&
    before.free.length === after.free.length &&
    before.free.every(
      ([x, y], i) => x === after.free[i][0] && y === after.free[i][1],
    )
  ) {
    return {
      ...next,
      run: {
        ...b,
        progress: { ...progress, frame: { ...after, free: before.free } },
      },
    };
  }
  return next;
}
