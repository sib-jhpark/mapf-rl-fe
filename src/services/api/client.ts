import {
  adaptTraining,
  adaptTrajectory,
  type TrainingCommand,
} from "../../contracts/adapters/localTraining.ts";
import {
  isLiveMapAvailable,
  mapGenerationHeaders,
} from "../maps/mapGeneration.ts";
import { checkEdges } from "../../components/map/edges.ts";
import type {
  LocalMapState,
  LocalCatalogActivation,
  LocalEdgeApproval,
  LocalEdgeSnapshot,
} from "../../contracts/local-map-control.generated.ts";
import { adaptMotionProfiles } from "../../contracts/adapters/motionProfile.ts";
import type {
  MotionProfilesOutcome,
  SetMotionProfilesRequest,
} from "../../contracts/provisioning.generated.ts";
import type { CreateOrderInput } from "../../domain/mutation/types.ts";
import {
  normalizeProblem,
  ProblemError,
} from "../../contracts/adapters/problem.ts";
import type { NormalizedProblem } from "../../contracts/adapters/problem.ts";
import type {
  CancelOrderRequest,
  ReassignOrderRequest,
  InstantActionRequest,
  IncidentActionRequest,
  MutationOutcome,
} from "../../domain/mutation/types.ts";

import type {
  CreateRobotRequest,
  RetryRobotRequest,
  ProvisioningOutcome,
  ProvisioningCapabilities,
  RemoveRobotRequest,
  RobotRemovalOutcome,
} from "../../contracts/provisioning.generated.ts";
import {
  adaptProvisioningOutcome,
  adaptProvisioningCapabilities,
  adaptRobotRemovalOutcome,
} from "../../contracts/adapters/provisioning.ts";

export { ProblemError };

async function readProblem(response: Response): Promise<NormalizedProblem> {
  let body: unknown;
  try {
    body = await response.json();
  } catch (err) {
    // Empty or non-JSON error bodies have already been consumed.
    if (!(err instanceof SyntaxError)) throw err;
  }
  return normalizeProblem(
    body && typeof body === "object" ? body : {},
    response.status,
  );
}

export interface FetchSnapshotOptions {
  signal?: AbortSignal;
  correlationId?: string;
}

export interface MutationRequestOptions {
  requestId: string;
  signal?: AbortSignal;
  correlationId?: string;
  timeoutMs?: number;
}

type CsrfTokenProvider = () => string | null;

function browserCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="mapf-csrf-token"]',
  );
  if (meta?.content) return meta.content;
  const cookie = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("mapf_csrf="));
  return cookie ? decodeURIComponent(cookie.slice("mapf_csrf=".length)) : null;
}

/** Normalize operator input before recording or sending an immutable queue intent. */
export function queueOrderInput(
  payload: CreateOrderInput,
):
  | Omit<
      import("../../contracts/queue.generated.ts").CreateQueueTaskRequest,
      "requestId"
    >
  | Omit<
      import("../../contracts/queue.generated.ts").CreateWaveRequest,
      "requestId"
    > {
  if ("tasks" in payload)
    return {
      mapId: payload.mapId,
      mapRevision: payload.mapRevision,
      tasks: payload.tasks,
    };
  if ("assignments" in payload && payload.assignments.length !== 1)
    throw new Error("Queue submission requires one robot assignment");
  const task =
    "task" in payload
      ? payload.task
      : "assignments" in payload
        ? {
            robotId: payload.assignments[0].robotId,
            steps: [payload.assignments[0]],
          }
        : {
            steps: [
              {
                goalColumn: payload.goalColumn,
                goalRow: payload.goalRow,
                ...(payload.arrivalAction
                  ? { arrivalAction: payload.arrivalAction }
                  : {}),
              },
            ],
          };
  const steps = task.steps.map(({ goalColumn, goalRow, arrivalAction }) => ({
    goalColumn,
    goalRow,
    ...(arrivalAction ? { arrivalAction } : {}),
  }));
  return {
    mapId: payload.mapId,
    mapRevision: payload.mapRevision,
    task: { ...task, steps },
  };
}

/**
 * Versioned REST API client for MAPF-RL Core /api/v1.
 * Uses same-origin BFF and HttpOnly session cookies.
 * All mutations carry an immutable client-generated UUIDv4 requestId.
 */
export class CoreApiClient {
  private readonly baseUrl: string;
  private readonly csrfTokenProvider: CsrfTokenProvider;

  constructor(
    baseUrl: string = "",
    csrfTokenProvider: CsrfTokenProvider = browserCsrfToken,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.csrfTokenProvider = csrfTokenProvider;
  }

  async experiment<T>(
    path: string,
    body?: { requestId: string; [key: string]: unknown },
    signal?: AbortSignal,
  ): Promise<T> {
    const route = "/api/v1/local-experiments/" + path;
    const result = body
      ? (
          await this.postMutation(this.baseUrl + route, body, {
            requestId: body.requestId,
            timeoutMs: 15000,
            signal,
          })
        ).data
      : await this.getJson(route, { signal });
    if (
      !result ||
      typeof result !== "object" ||
      !("contractVersion" in result) ||
      result.contractVersion !== "1.0.0"
    )
      throw new Error("Invalid experiment contract");
    return result as T;
  }

  async fetchTraining(
    options: FetchSnapshotOptions & { motion?: boolean } = {},
  ) {
    const path = "/api/v1/local-training" + (options.motion ? "?motion=1" : "");
    return adaptTraining(await this.getJson(path, options));
  }

  async trainingReplay(runId: string, generation: number, signal: AbortSignal) {
    return adaptTrajectory(
      await this.getJson(
        `/api/v1/local-training/${encodeURIComponent(runId)}/replay/${generation}`,
        { signal },
      ),
      "continuous",
    );
  }

  async commandTraining(command: TrainingCommand) {
    const action = "runId" in command ? "stop" : "start";
    const result = await this.postMutation(
      `${this.baseUrl}/api/v1/local-training/${action}`,
      command,
      { requestId: command.requestId, timeoutMs: 5000 },
    );
    return adaptTraining(result.data);
  }

  async fetchLocalMaps(): Promise<LocalMapState | null> {
    try {
      const value = (await this.getJson("/api/v1/local-maps", {
        signal: AbortSignal.timeout(5000),
      })) as LocalMapState;
      if (
        value.contractVersion !== "1.0.0" ||
        !Number.isInteger(value.generation) ||
        !["ACTIVE", "STOPPING", "RESETTING", "PREPARING", "FAILED"].includes(
          value.phase,
        ) ||
        !Array.isArray(value.maps)
      )
        throw new Error("Invalid local map control response");
      return value;
    } catch (err) {
      if (err instanceof ProblemError && err.problem.status === 404)
        return null;
      throw err;
    }
  }

  async liveEdges() {
    const data = (await this.getJson("/api/v1/local-maps/edges", {
      signal: AbortSignal.timeout(5000),
    })) as LocalEdgeSnapshot;
    if (
      data.contractVersion !== "1.0.0" ||
      !Number.isInteger(data.generation) ||
      !Array.isArray(data.busy) ||
      !Array.isArray(data.history) ||
      !Array.isArray(data.rows) ||
      !data.rows.length ||
      data.rows.length > 256 ||
      data.rows.some(
        (row) =>
          typeof row !== "string" ||
          !/^[.#RMHW^>v<]{1,256}$/.test(row) ||
          row.length !== data.rows[0].length,
      )
    )
      throw new Error("Invalid live edge snapshot");
    for (const v of data.history) {
      if (!Number.isInteger(v.generation) || typeof v.approvedAt !== "string")
        throw new Error("Invalid edge revision");
      checkEdges(data.rows, v.edges);
    }
    return data;
  }

  async applyLiveEdges(
    mapId: string,
    generation: number,
    edges: LocalEdgeApproval["edges"],
  ) {
    const requestId = crypto.randomUUID();
    await this.postMutation(
      this.baseUrl + "/api/v1/local-maps/edges",
      {
        contractVersion: "1.0.0",
        mapId,
        generation,
        requestId,
        edges,
        approve: "APPLY_EDGES",
      } satisfies LocalEdgeApproval,
      { requestId, timeoutMs: 10000 },
    );
  }

  async activateCatalogMap(
    command: LocalCatalogActivation,
  ): Promise<LocalMapState> {
    const result = await this.postMutation(
      this.baseUrl + "/api/v1/local-maps/activate-version",
      command,
      { requestId: command.requestId, timeoutMs: 15000 },
    );
    return result.data as LocalMapState;
  }

  async activateLocalMap(
    mapId: string,
    generation: number,
    requestId: string = crypto.randomUUID(),
  ): Promise<LocalMapState> {
    const result = await this.postMutation(
      `${this.baseUrl}/api/v1/local-maps/activate`,
      { contractVersion: "1.0.0", requestId, mapId, generation },
      { requestId, timeoutMs: 10000 },
    );
    return result.data as LocalMapState;
  }

  /**
   * Fetches the authoritative operator snapshot from /api/v1/operations/snapshot.
   */
  async fetchOperationsSnapshot(
    options: FetchSnapshotOptions = {},
  ): Promise<unknown> {
    return this.getJson("/api/v1/operations/snapshot", options);
  }

  private async getJson(
    path: string,
    options: FetchSnapshotOptions = {},
  ): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      ...mapGenerationHeaders(),
      Accept: "application/json, application/problem+json",
    };

    if (options.correlationId) {
      headers["X-Correlation-Id"] = options.correlationId;
    }

    try {
      const response = await fetch(url, {
        method: "GET",
        headers,
        credentials: "same-origin",
        signal: options.signal,
      });

      if (response.ok) {
        return await response.json();
      }

      throw new ProblemError(await readProblem(response));
    } catch (err: unknown) {
      if (err instanceof ProblemError) {
        throw err;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      const problem = normalizeProblem(err, 503);
      throw new ProblemError(problem);
    }
  }

  async motionProfiles(
    options: FetchSnapshotOptions = {},
  ): Promise<MotionProfilesOutcome> {
    return adaptMotionProfiles(
      await this.getJson("/api/v1/motion-profiles", options),
    );
  }

  async saveMotionProfiles(
    command: SetMotionProfilesRequest,
  ): Promise<MotionProfilesOutcome> {
    const outcome = await this.postMutation(
      `${this.baseUrl}/api/v1/motion-profiles`,
      command,
      { requestId: command.requestId, timeoutMs: 5000 },
    );
    return adaptMotionProfiles(outcome.data);
  }

  async robotProvisioningCapabilities(
    options: FetchSnapshotOptions = {},
  ): Promise<ProvisioningCapabilities> {
    return adaptProvisioningCapabilities(
      await this.getJson("/api/v1/robot-provisioning/capabilities", options),
    );
  }

  async createRobot(command: CreateRobotRequest): Promise<ProvisioningOutcome> {
    const outcome = await this.postMutation(
      `${this.baseUrl}/api/v1/robots`,
      command,
      { requestId: command.requestId, timeoutMs: 5000 },
    );
    return adaptProvisioningOutcome(outcome.data);
  }

  async robotProvisioning(
    robotId: string,
    options: FetchSnapshotOptions = {},
  ): Promise<ProvisioningOutcome> {
    return adaptProvisioningOutcome(
      await this.getJson(
        `/api/v1/robots/${encodeURIComponent(robotId)}/provisioning`,
        options,
      ),
    );
  }

  async retryRobotProvisioning(
    robotId: string,
    command: RetryRobotRequest,
  ): Promise<ProvisioningOutcome> {
    const outcome = await this.postMutation(
      `${this.baseUrl}/api/v1/robots/${encodeURIComponent(robotId)}/provisioning/retry`,
      command,
      { requestId: command.requestId, timeoutMs: 5000 },
    );
    return adaptProvisioningOutcome(outcome.data);
  }

  async removeRobot(
    robotId: string,
    command: RemoveRobotRequest,
  ): Promise<RobotRemovalOutcome> {
    const outcome = await this.postMutation(
      `${this.baseUrl}/api/v1/robots/${encodeURIComponent(robotId)}/remove`,
      command,
      { requestId: command.requestId, timeoutMs: 5000 },
    );
    return adaptRobotRemovalOutcome(outcome.data);
  }

  async robotRemovalCapabilities(
    options: FetchSnapshotOptions = {},
  ): Promise<ProvisioningCapabilities> {
    return adaptProvisioningCapabilities(
      await this.getJson("/api/v1/robot-removal/capabilities", options),
    );
  }

  async robotRemoval(
    robotId: string,
    options: FetchSnapshotOptions = {},
  ): Promise<RobotRemovalOutcome> {
    return adaptRobotRemovalOutcome(
      await this.getJson(
        `/api/v1/robots/${encodeURIComponent(robotId)}/removal`,
        options,
      ),
    );
  }

  /**
   * Submits a new dispatch order intent with UUIDv4 requestId.
   */
  async createOrder(
    payload: CreateOrderInput,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    if ("task" in payload || "tasks" in payload)
      return this.enqueueOrder(payload, options);
    return this.postMutation(
      `${this.baseUrl}/api/v1/orders${"assignments" in payload ? "" : "/auto-assign"}`,
      { ...payload, requestId: options.requestId },
      options,
    );
  }

  async enqueueOrder(
    payload: CreateOrderInput,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    const command = queueOrderInput(payload);
    return this.postMutation(
      `${this.baseUrl}/api/v1/${"tasks" in command ? "waves" : "queue/tasks"}`,
      { ...command, requestId: options.requestId },
      options,
    );
  }

  async cancelQueueTask(
    taskId: string,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    return this.postMutation(
      `${this.baseUrl}/api/v1/queue/tasks/${encodeURIComponent(taskId)}/cancel`,
      { requestId: options.requestId },
      options,
    );
  }

  /**
   * Requests cancellation of an existing order.
   */
  async cancelOrder(
    payload: CancelOrderRequest,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    const { orderId, ...command } = payload;
    return this.postMutation(
      `${this.baseUrl}/api/v1/orders/${encodeURIComponent(orderId)}/cancel`,
      { ...command, requestId: options.requestId },
      options,
    );
  }

  /**
   * Reassigns robot / goal targets on an active order.
   */
  async reassignOrder(
    _payload: ReassignOrderRequest,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    return this.unsupportedMutation("REASSIGN_ORDER", options.requestId);
  }

  /**
   * Emits an instant action to a robot (PAUSE, RESUME, ESTOP, CLEAR_ESTOP).
   */
  async sendInstantAction(
    _payload: InstantActionRequest,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    return this.unsupportedMutation("INSTANT_ACTION", options.requestId);
  }

  /**
   * Acknowledges an active operational incident.
   */
  async acknowledgeIncident(
    _payload: IncidentActionRequest,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    return this.unsupportedMutation("ACKNOWLEDGE_INCIDENT", options.requestId);
  }

  /**
   * Marks an incident as resolved.
   */
  async resolveIncident(
    _payload: IncidentActionRequest,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    return this.unsupportedMutation("RESOLVE_INCIDENT", options.requestId);
  }

  private async unsupportedMutation(
    operation: string,
    requestId: string,
  ): Promise<never> {
    throw new ProblemError(
      normalizeProblem({
        type: "urn:mapf-rl:problem:mutation-not-supported",
        title: "Mutation is not available",
        status: 501,
        code: "MUTATION_NOT_SUPPORTED",
        requestId,
        retryable: false,
        detail: `${operation} is disabled until Core exposes its authoritative endpoint.`,
      }),
    );
  }

  private async postMutation(
    url: string,
    body: unknown,
    options: MutationRequestOptions,
  ): Promise<MutationOutcome> {
    if (
      !isLiveMapAvailable() &&
      !url.startsWith(`${this.baseUrl}/api/v1/local-experiments/`) &&
      url !== `${this.baseUrl}/api/v1/local-maps/activate` &&
      url !== `${this.baseUrl}/api/v1/local-maps/activate-version` &&
      url !== `${this.baseUrl}/api/v1/local-training/start` &&
      url !== `${this.baseUrl}/api/v1/local-training/stop`
    ) {
      throw new ProblemError(
        normalizeProblem({
          status: 409,
          code: "LOCAL_MAP_UNAVAILABLE",
          title:
            "Live controls are unavailable until the map connection recovers",
          requestId: options.requestId,
          retryable: false,
        }),
      );
    }
    const csrfToken = this.csrfTokenProvider();
    if (!csrfToken) {
      throw new ProblemError(
        normalizeProblem({
          type: "urn:mapf-rl:problem:csrf-token-unavailable",
          title: "CSRF token is unavailable",
          status: 403,
          code: "CSRF_TOKEN_UNAVAILABLE",
          requestId: options.requestId,
          retryable: false,
        }),
      );
    }
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...mapGenerationHeaders(),
      Accept: "application/json, application/problem+json",
      "X-CSRF-Token": csrfToken,
    };

    if (options.correlationId) {
      headers["X-Correlation-Id"] = options.correlationId;
    }

    options.signal?.throwIfAborted();
    const payload = JSON.stringify(body);
    const controller = new AbortController();
    const signal = options.signal
      ? AbortSignal.any([options.signal, controller.signal])
      : controller.signal;
    const timeoutId =
      options.timeoutMs && options.timeoutMs > 0
        ? setTimeout(() => controller.abort(), options.timeoutMs)
        : undefined;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: payload,
        credentials: "same-origin",
        signal,
      });

      if (response.ok) {
        const data = await response.json();
        return {
          status: "ACCEPTED",
          entityId:
            data.taskId ||
            data.waveId ||
            data.orderId ||
            data.robotId ||
            data.id,
          entityVersion: data.entityVersion,
          orderUpdateId: data.orderUpdateId,
          data,
        };
      }

      const problem = await readProblem(response);
      problem.requestId = options.requestId;
      throw new ProblemError(problem);
    } catch (err: unknown) {
      if (err instanceof ProblemError) {
        throw err;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        const timeoutProblem = normalizeProblem(
          {
            type: "urn:mapf-rl:problem:mutation-timeout",
            title: "Mutation Timeout / Outcome Uncertain",
            status: 504,
            code: "MUTATION_TIMEOUT_UNCERTAIN",
            requestId: options.requestId,
            retryable: true,
            detail: `Mutation request timed out after ${options.timeoutMs || 5000}ms. Outcome is uncertain.`,
          },
          504,
        );
        throw new ProblemError(timeoutProblem);
      }
      // A connection loss or truncated success response cannot prove that a
      // submitted order was rejected. Preserve its request ID for recovery.
      throw new ProblemError(
        normalizeProblem({
          status: 503,
          code: "MUTATION_OUTCOME_UNCERTAIN",
          title: "Mutation outcome unknown",
          detail:
            "The response was interrupted. Check the result before retrying.",
          requestId: options.requestId,
          retryable: true,
        }),
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const defaultApiClient = new CoreApiClient(
  import.meta.env?.VITE_MAPF_CORE_BASE_URL || "",
);
