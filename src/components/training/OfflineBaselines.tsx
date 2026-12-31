import type { ReactNode } from "react";
import { motionKey, validMotion, experimentError } from "./experimentMotion.ts";
import { useCapaMeasurements } from "./CapaBenchmark.tsx";
import { isTrainingActive } from "../../contracts/adapters/localTraining.ts";
import { TrainingMeter } from "./TrainingControls.tsx";
import type { Saved, Preview } from "./experimentMap.ts";
import {
  baselineIds,
  type FinalPolicy,
  fleetKey,
  workloadFrom,
  ticksPerSecond,
  methods,
  num,
  experimentStatus,
  inRange,
  limits,
  fleetLabel,
  type Run,
  type Settings,
} from "./experimentRun.ts";

export function OfflineBaselines({
  ko,
  map,
  settings,
  change,
  samples,
  setSamples,
  selected,
  select,
  disabled,
  busy,
  revision,
  launch,
  stop,
  links,
  policy,
  includePolicy,
  setPolicy,
  train,
  training,
  error,
  preview,
  run,
  view,
  runs,
}: {
  ko: boolean;
  map: Saved;
  settings: Settings;
  change: (patch: Partial<Settings>) => void;
  samples: number;
  setSamples: (n: number) => void;
  selected: string[];
  select: (ids: string[]) => void;
  disabled: boolean;
  busy: boolean;
  revision: number;
  launch: (force: boolean, policy: string) => void;
  stop: () => void;
  policy?: FinalPolicy;
  links: ReactNode;
  includePolicy: boolean;
  setPolicy: (id: string) => void;
  train: () => void;
  training: boolean;
  error: string;
  preview?: Preview;
  run?: Run;
  view?: Run;
  runs: Run[];
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const { current, saved, missing, result } = useCapaMeasurements(
    map,
    settings,
    samples,
    revision,
    view,
    policy?.id,
  );
  const chosen = includePolicy && policy ? policy.id : "";
  const total = baselineIds.length + Number(!!policy);
  const count = selected.length + Number(!!chosen);
  const locked = disabled || !current?.data?.engine || !count;
  const fresh =
    selected.filter((m) => missing.includes(m)).length + Number(!!chosen);
  const mismatch =
    policy &&
    (policy.run.config.robots !== settings.robots ||
      fleetKey(policy.run.config.fleet) !== fleetKey(settings.fleet) ||
      motionKey(policy.run.config.motion) !== motionKey(settings.motion));
  const running =
    busy && run?.config.capaSamples && isTrainingActive(run) ? run : undefined;
  const progress = running?.progress;
  const invalid = (["robots", "seconds", "seed"] as const).find(
    (k) => !inRange(settings[k], limits[k]),
  );
  const fields = {
    robots: t("로봇 수", "Robots"),
    seconds: t("장면 시간(s)", "Seconds"),
    seed: t("주문 시드", "Order seed"),
  };
  const all = count === total;
  const message = !validMotion(settings.motion)
    ? t("주행 설정을 확인하세요.", "Check motion limits.")
    : invalid === "seconds"
      ? t(
          "장면 시간은 1초 이상의 정수로 입력하세요.",
          "Enter whole seconds starting at 1.",
        )
      : invalid
        ? fields[invalid] +
          " · " +
          limits[invalid].min +
          " – " +
          limits[invalid].max
        : error ||
          current?.error ||
          (!current
            ? t("기준값 조회 중", "Loading baselines")
            : !current.data?.engine
              ? t("CAPA 워커 연결 대기", "Waiting for CAPA worker")
              : "");
  const conditions = new Map<string, Run["config"]>();
  for (const { config: c, status } of runs) {
    if (status !== "COMPLETED" || !c.capaSamples) continue;
    const key = [
      c.robots,
      c.ticks,
      c.seed,
      c.capaSamples,
      fleetKey(c.fleet),
      motionKey(c.motion),
    ].join("/");
    if (!conditions.has(key)) conditions.set(key, c);
  }
  const rows = ["r5", ...baselineIds].map((id) => ({
    id,
    stored: saved.find((r) => r.method === id),
  }));
  const format = (n: number) =>
    n.toLocaleString(ko ? "ko-KR" : "en-US", { maximumFractionDigits: 2 });
  return (
    <section className="capa-rail">
      <label className="capa-samples">
        {t("측정 반복 횟수", "Measurement repeats")}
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
      <p>
        {t(
          "연속 랜덤 · 작업을 마칠 때마다 새 목적지를 배정합니다.",
          "Continuous random · Each completed job triggers a new destination.",
        )}
      </p>
      {conditions.size > 0 && (
        <details className="capa-history">
          <summary>
            {t("이전 측정 조건", "Previous settings")} ({conditions.size})
          </summary>
          {Array.from(conditions, ([key, c]) => (
            <button
              key={key}
              disabled={busy}
              onClick={() => {
                change({
                  ...workloadFrom(c),
                  fleet: c.fleet,
                  motion: c.motion,
                  manual: undefined,
                });
                setSamples(c.capaSamples!);
              }}
            >
              {c.robots} {t("대", "robots")} · {c.ticks / ticksPerSecond}s ·
              Seed {c.seed} · {c.capaSamples}
              {t("회", " samples")}
              {c.fleet && <span>{fleetLabel(c.fleet, ko, c.motion)}</span>}
            </button>
          ))}
        </details>
      )}
      {message && <p role="alert">{message}</p>}
      {!!(preview?.unreachable?.length || preview?.noReturn?.length) && (
        <p role="alert">
          {t("도달 불가", "Unreachable")} {preview?.unreachable?.length} ·{" "}
          {t("복귀 불가", "No return")} {preview?.noReturn?.length}
        </p>
      )}
      {!policy && !training && (
        <div className="policy-link">
          <span id="policy-needed">
            {t(
              "이 맵에서 MBRL 학습을 먼저 진행하세요.",
              "Train MBRL on this map first.",
            )}
          </span>
          <button disabled={busy} onClick={train}>
            {t("학습하기", "Train")}
          </button>
        </div>
      )}
      {mismatch && (
        <p role="status">
          {t(
            "MBRL 학습 당시와 로봇 구성 또는 주행 설정이 다릅니다.",
            "Fleet or motion settings differ from MBRL training.",
          )}
        </p>
      )}
      <div className="flex items-center justify-between border-t border-[var(--line)] pt-1">
        <h2>
          {t("선택", "Selected")} · {count}/{total}
        </h2>
        <button
          disabled={busy}
          onClick={() => {
            select(all ? [] : baselineIds);
            setPolicy(all ? "" : (policy?.id ?? ""));
          }}
        >
          {all ? t("선택 해제", "Clear") : t("전체 선택", "Select all")}
        </button>
      </div>
      <table className="capa-results">
        <thead>
          <tr>
            <th scope="col">{t("알고리즘", "Algorithm")}</th>
            <th scope="col">{t("평균 CAPA", "Mean CAPA")}</th>
            <th scope="col">{t("표본분산", "Variance")}</th>
            <th scope="col">{t("실측", "Runs")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, stored }) => {
            const mbrl = id === "r5";
            const unavailable = mbrl && (!policy || training);
            const checked = mbrl ? !!chosen : selected.includes(id);
            const samePolicy =
              policy &&
              result?.config.policyRun === policy.run.runId &&
              result?.config.generation === policy.generation;
            const row =
              !mbrl || samePolicy
                ? result?.results?.find((r) => r.method === id)
                : undefined;
            const label = !mbrl
              ? methods[id]
              : training
                ? t("MBRL · 학습 중", "MBRL · Training")
                : policy
                  ? "MBRL G" + policy.generation
                  : "MBRL";
            const failed = row && row.status !== "COMPLETED" && !busy;
            const reason = row?.error && experimentError(row.error, ko);
            const state =
              progress?.method === id
                ? t("측정 중", "Running")
                : failed
                  ? reason && reason !== row.error
                    ? reason
                    : experimentStatus(row.status, ko)
                  : undefined;
            return (
              <tr key={id} data-selected={checked} aria-disabled={unavailable}>
                <th scope="row">
                  <label>
                    <input
                      type="checkbox"
                      aria-label={label}
                      aria-describedby={
                        unavailable && !training ? "policy-needed" : undefined
                      }
                      checked={checked}
                      disabled={busy || unavailable}
                      onChange={() => {
                        if (mbrl) setPolicy(checked ? "" : (policy?.id ?? ""));
                        else
                          select(
                            checked
                              ? selected.filter((m) => m !== id)
                              : [...selected, id],
                          );
                      }}
                    />
                    <span>
                      {label}
                      {stored?.previousEngine && (
                        <small className="policy-state">
                          {t("이전 버전", "Previous version")}
                        </small>
                      )}
                      {mbrl && !training && (
                        <small className="policy-state">
                          {policy
                            ? policy.accepted
                              ? t("채택", "Accepted")
                              : t("참고용", "Reference")
                            : t("학습 필요", "Train first")}
                        </small>
                      )}
                    </span>
                  </label>
                </th>
                <td title={reason || stored?.measuredAt}>
                  {stored ? num(stored.capa) : (state ?? "—")}
                  {stored && state && (
                    <small className="policy-state">{state}</small>
                  )}
                </td>
                <td>
                  {stored?.stddev == null ? "—" : format(stored.stddev ** 2)}
                </td>
                <td>{stored?.measurementCount ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {saved.some((r) => r.previousEngine) && (
        <p>
          {t(
            "이전 버전의 결과는 같은 조건에서 측정한 참고값입니다. 선택하면 새로 측정합니다.",
            "Previous versions show results for the same settings. Select them to measure again.",
          )}
        </p>
      )}
      <p>
        {t(
          "현재 조건에서 최근 성공한 측정의 평균(건/h)과 표본분산입니다. 실측은 저장값 재사용을 제외한 성공 횟수입니다.",
          "Latest successful mean (jobs/h) and sample variance for these settings. Runs exclude reused results.",
        )}
      </p>
      {samples === 1 && (
        <p>
          {t(
            "측정을 2회 이상 반복하면 표본분산을 표시합니다.",
            "Variance requires at least two samples.",
          )}
        </p>
      )}
      {result?.error && <p role="alert">{experimentError(result.error, ko)}</p>}
      {links}
      <div className="capa-footer">
        {progress && progress.caseTotal > 0 && (
          <TrainingMeter value={progress.caseIndex} total={progress.caseTotal}>
            {methods[progress.method ?? ""] ?? "CAPA"}
          </TrainingMeter>
        )}
        {running ? (
          <button
            type="button"
            className="rail-command"
            disabled={running.status === "STOPPING"}
            onClick={stop}
          >
            {t("측정 중단", "Stop benchmark")}
          </button>
        ) : (
          <>
            {!locked && fresh < count && (
              <p>
                {fresh
                  ? t(
                      `저장값 ${count - fresh}개 재사용`,
                      `Reuse ${count - fresh} saved`,
                    )
                  : t(
                      "선택한 알고리즘은 모두 측정되었습니다.",
                      "All selected results are saved.",
                    )}
              </p>
            )}
            <button
              className="rail-command"
              disabled={locked}
              onClick={() => launch(!fresh, chosen)}
            >
              {!count
                ? t("알고리즘을 선택하세요", "Select algorithms")
                : (fresh
                    ? t("CAPA 측정", "Measure CAPA")
                    : t("CAPA 재측정", "Remeasure CAPA")) +
                  " (" +
                  (fresh || count) +
                  ")"}
            </button>
            {fresh > 0 && fresh < count && (
              <button disabled={locked} onClick={() => launch(true, chosen)}>
                {t("선택 전체 재측정", "Remeasure selected")}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
