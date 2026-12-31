import { motionKey, validMotion, experimentError } from "./experimentMotion.ts";
import { compatiblePhysics } from "./experimentRun.ts";
import { useEffect, useState } from "react";
import { defaultApiClient as api } from "../../services/api/client.ts";
import {
  baselineIds,
  capaOrderLabel,
  fleetKey,
  inRange,
  limits,
  methods,
  num,
  experimentStatus,
  ticksPerSecond,
  fleetLabel,
  type Run,
  type Settings,
} from "./experimentRun.ts";
import type { Saved } from "./experimentMap.ts";

type Row = NonNullable<Run["results"]>[number];
type Snapshot = { results: Row[]; engine: string | null };

function Summary({
  ko,
  rows,
  samples,
  select,
}: {
  ko: boolean;
  rows: Row[];
  samples: number;
  select?: (method: string) => React.ReactNode;
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const ranked = [...rows].sort((a, b) => (b.capa ?? -1) - (a.capa ?? -1));
  const max = Math.max(1, ...ranked.map((r) => r.capa ?? 0));
  const ref = rows.find((r) => r.method === "r5")?.capa;
  const headers = ko
    ? [
        "알고리즘",
        "평균 CAPA",
        "최소",
        "최대",
        "표본 표준편차",
        "유효 횟수",
        "상태",
      ]
    : ["Algorithm", "Mean CAPA", "Min", "Max", "Sample SD", "Valid", "Status"];
  return (
    <div className="overflow-x-auto">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
            {ref != null && <th>MBRL Δ / %</th>}
          </tr>
        </thead>
        <tbody>
          {ranked.map((r) => {
            const diff =
              ref != null && r.capa != null && r.method !== "r5"
                ? ref - r.capa
                : null;
            return (
              <tr key={r.method}>
                <td>
                  {select?.(r.method)} {methods[r.method]}
                </td>
                <td>
                  <strong>{num(r.capa)}</strong>
                  {r.capa != null && (
                    <div
                      className="h-1.5 rounded bg-sky-500"
                      style={{ width: (100 * r.capa) / max + "%" }}
                    />
                  )}
                </td>
                <td>{num(r.minimum)}</td>
                <td>{num(r.maximum)}</td>
                <td>{num(r.stddev)}</td>
                <td>
                  {r.validSamples ?? 0}/{samples}
                </td>
                <td>
                  {r.previousEngine && (
                    <div>{t("이전 버전", "Previous version")}</div>
                  )}
                  {r.measuredAt
                    ? new Date(r.measuredAt).toLocaleString()
                    : r.status
                      ? experimentStatus(r.status, ko)
                      : t("미측정", "Not measured")}
                  {r.error && (
                    <div role="alert">{experimentError(r.error, ko)}</div>
                  )}
                </td>
                {ref != null && (
                  <td>
                    {diff == null
                      ? "—"
                      : num(diff) +
                        " / " +
                        (r.capa ? num((100 * diff) / r.capa) + "%" : "—")}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {ranked.map((r) =>
        r.cases?.length ? (
          <details key={r.method}>
            <summary className="cursor-pointer">
              {methods[r.method]} · {t("회차별 CAPA", "Samples")}{" "}
              {r.sourceRun && t("· 저장값", "· saved")}
            </summary>
            {r.cases.map((c, i) => (
              <div key={c.case}>
                {i + 1}. {c.case} · {num(c.capa)} {t("건/h", "jobs/h")} ·{" "}
                {c.reason}
              </div>
            ))}
          </details>
        ) : null,
      )}
    </div>
  );
}

export function CapaTable({ ko, run }: { ko: boolean; run: Run }) {
  return (
    <section className="space-y-2">
      <strong>
        CAPA · {capaOrderLabel(run.config, ko)} · {run.config.robots} AMR ·{" "}
        {run.config.ticks / ticksPerSecond}s · Seed {run.config.seed} ·{" "}
        {experimentStatus(run.status, ko)}
        {run.config.fleet &&
          " · " + fleetLabel(run.config.fleet, ko, run.config.motion)}
        {run.reference &&
          " · MBRL G" + run.reference.generation + " · " + run.reference.runId}
      </strong>
      {run.error && <p role="alert">{experimentError(run.error, ko)}</p>}
      <Summary
        ko={ko}
        samples={run.config.capaSamples!}
        rows={run.results ?? []}
      />
    </section>
  );
}

export function useCapaMeasurements(
  map: Saved,
  settings: Settings,
  samples: number,
  revision: number,
  view?: Run,
  policy = "",
) {
  const [snapshot, setSnapshot] = useState<{
    key: string;
    data?: Snapshot;
    error?: string;
  }>();
  const { robots, seconds, seed } = settings;
  const ticks = seconds * ticksPerSecond;
  const motion = motionKey(settings.motion);
  const valid = validMotion(settings.motion);
  const [policyRun, generation] = policy.split("/");
  const query = new URLSearchParams({
    ...(policyRun && generation ? { policyRun, generation } : {}),
    ...(motion ? { motion } : {}),
    mapId: map.mapId,
    revision: String(map.revision),
    robots: String(robots),
    ticks: String(ticks),
    seed: String(seed),
    samples: String(samples),
    ...(settings.fleet ? { fleet: fleetKey(settings.fleet)! } : {}),
  }).toString();
  useEffect(() => {
    if (
      !valid ||
      !inRange(robots, limits.robots) ||
      !inRange(seconds, limits.seconds) ||
      !inRange(seed, limits.seed)
    )
      return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      api
        .experiment<Snapshot>("capa?" + query, undefined, c.signal)
        .then((data) => {
          if (!Array.isArray(data.results)) throw Error("Invalid CAPA results");
          if (!c.signal.aborted) setSnapshot({ key: query, data });
        })
        .catch((e) => {
          if (!c.signal.aborted) setSnapshot({ key: query, error: String(e) });
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query, revision, robots, seconds, seed, valid]);
  const current = snapshot?.key === query ? snapshot : undefined;
  const saved = current?.data?.results ?? [];
  const missing = baselineIds.filter(
    (m) => !saved.some((r) => r.method === m && !r.previousEngine),
  );
  const result =
    view &&
    view.config.orderMode === "continuous-random-v1" &&
    motionKey(view.config.motion) === motion &&
    fleetKey(view.config.fleet) === fleetKey(settings.fleet) &&
    view.config.capaSamples === samples &&
    view.config.robots === robots &&
    view.config.ticks === ticks &&
    view.config.seed === seed
      ? view
      : undefined;
  return { current, saved, missing, result };
}

export function CapaBenchmark({
  map,
  ko,
  settings,
  samples,
  setSamples,
  selected,
  select,
  policy,
  pick,
  runs,
  view,
  disabled,
  busy,
  revision,
  launch,
}: {
  map: Saved;
  ko: boolean;
  settings: Settings;
  samples: number;
  setSamples: (n: number) => void;
  selected: string[];
  select: (ids: string[]) => void;
  policy: string;
  pick: (id: string) => void;
  runs: Run[];
  view?: Run;
  disabled: boolean;
  busy: boolean;
  revision: number;
  launch: (ids: string[], policy: string, force: boolean) => void;
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const { current, saved, missing, result } = useCapaMeasurements(
    map,
    settings,
    samples,
    revision,
    view,
  );
  const locked = disabled || !current?.data?.engine;
  const rows = baselineIds.map(
    (method) =>
      saved.find((r) => r.method === method) ?? { method, status: "" },
  );
  return (
    <section className="space-y-3">
      <div className="mx-row">
        <label>
          {t("측정 반복 횟수", "Measurement repeats")}{" "}
          <select
            disabled={busy}
            value={samples}
            onChange={(e) => setSamples(Number(e.target.value))}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <select
          aria-label="MBRL"
          value={policy}
          disabled={busy}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">{t("기준값만 측정", "Baselines only")}</option>
          {runs
            .filter(
              (r) => r.status === "COMPLETED" && compatiblePhysics(r.config),
            )
            .flatMap(
              (r) =>
                r.policies?.map((p) => {
                  const id = r.runId + "/" + p.generation;
                  return (
                    <option key={id} value={id}>
                      {new Date(r.createdAt).toLocaleString()} · MBRL G
                      {p.generation}{" "}
                      {p.accepted ? "✓" : t("참고용", "Reference")}
                    </option>
                  );
                }) ?? [],
            )}
        </select>
      </div>
      <p>
        {t(
          "작업을 마칠 때마다 새 목적지를 무작위로 배정합니다. 같은 회차에서는 모든 알고리즘이 로봇별로 같은 주문 순서를 사용합니다.",
          "Each completed job triggers a new random destination. All algorithms use the same per-robot sequence in each repeat.",
        )}
      </p>
      <div className="mx-row">
        <button
          onClick={() =>
            select(selected.length === baselineIds.length ? [] : baselineIds)
          }
        >
          {selected.length === baselineIds.length
            ? t("선택 해제", "Clear")
            : t("전체 선택", "Select all")}
        </button>
        <button
          className="primary"
          disabled={
            locked || (!policy && !selected.some((m) => missing.includes(m)))
          }
          onClick={() => launch(selected, policy, false)}
        >
          {policy
            ? t("MBRL 비교", "Compare MBRL")
            : t("선택 측정", "Measure selected")}{" "}
          ({selected.length})
        </button>
        <button
          disabled={locked || !missing.length}
          onClick={() => launch(missing, "", false)}
        >
          {t("미측정 전체", "Measure missing")} ({missing.length})
        </button>
        <button
          disabled={locked || !selected.length}
          onClick={() => launch(selected, "", true)}
        >
          {t("선택 재측정", "Remeasure selected")}
        </button>
      </div>
      {!current ? (
        <p role="status">{t("기준값 조회 중", "Loading baselines")}</p>
      ) : current.error ? (
        <p role="alert">{current.error}</p>
      ) : !current.data?.engine ? (
        <p role="status">
          {t("CAPA 워커 연결 대기", "Waiting for CAPA worker")}
        </p>
      ) : (
        <>
          <strong>
            {t("저장된 기준값 · 건/h", "Saved baselines · jobs/h")}
          </strong>
          <Summary
            ko={ko}
            rows={rows}
            samples={samples}
            select={(m) => (
              <input
                type="checkbox"
                aria-label={methods[m]}
                checked={selected.includes(m)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...selected, m]
                      : selected.filter((x) => x !== m),
                  )
                }
              />
            )}
          />
        </>
      )}
      {result && (
        <>
          <h3>{t("선택한 실행 결과", "Selected run")}</h3>
          <CapaTable ko={ko} run={result} />
        </>
      )}
    </section>
  );
}
