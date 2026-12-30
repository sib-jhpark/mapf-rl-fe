import { memo, useState } from "react";
import { Activity, Play, Square } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import {
  isTrainingActive,
  type TrainingResult,
} from "../../contracts/adapters/localTraining.ts";
import { generateUuidV4 } from "../../utils/ids/ids.ts";
import { TrainingMap } from "./TrainingMap.tsx";
import { useTraining } from "./useTraining.ts";

const muted = "text-[#636369] dark:text-[#A1A1A6]";
const input =
  "mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/15 bg-transparent px-3 py-2.5 text-sm font-semibold disabled:opacity-60";
const warning = "rounded-xl bg-amber-500/10 p-3 text-[var(--status-warning)]";
const action =
  "inline-flex justify-center items-center gap-2 rounded-full px-5 py-3 font-semibold text-white disabled:opacity-50 enabled:hover:opacity-90";

export const TrainingPanel = memo(function TrainingPanel() {
  const ko = useAppConfig().language === "ko";
  const { snapshot, readError, writeError, stale, pending, submit, motion } =
    useTraining();
  const [robots, setRobots] = useState("20");
  const [attempts, setAttempts] = useState("6");
  const run = snapshot?.run;
  const p = run?.progress;
  const active = isTrainingActive(run);
  const blocked = pending || !!readError;
  const connected = !!snapshot?.available && !readError;
  const state = run
    ? {
        RUNNING: ko ? "실행 중" : "Running",
        QUEUED: ko ? "시작 대기" : "Queued",
        STOPPING: ko ? "중단 중" : "Stopping",
        STOPPED: ko ? "중단됨" : "Stopped",
        COMPLETED: ko ? "실행 종료" : "Finished",
        FAILED: ko ? "실패" : "Failed",
      }[run.status]
    : ko
      ? "대기 중"
      : "Idle";
  const stage = p
    ? {
        BASELINE: ko ? "초기 휴리스틱 평가" : "Initial heuristic",
        COLLECT: ko ? "경험 수집" : "Collecting experience",
        FIT: p.fit
          ? ko
            ? "벨만 가치 계산"
            : "Bellman value iteration"
          : ko
            ? "경험 집계 중"
            : "Aggregating samples",
        EVALUATE: ko ? "후보 정책 평가" : "Evaluating candidate",
        DECIDE: ko ? "채택 판정" : "Adoption decision",
      }[p.stage]
    : ko
      ? "준비 중"
      : "Preparing";
  const live = connected && run?.status === "RUNNING" && !stale;
  const empty = !active
    ? ko
      ? "실행하면 가상 로봇의 실제 위치가 표시됩니다."
      : "Start a run to see sampled robot positions."
    : p?.stage === "FIT" || p?.stage === "DECIDE"
      ? ko
        ? "계산 단계에서는 시뮬레이션이 진행되지 않습니다."
        : "No robot motion during computation."
      : ko
        ? "첫 위치 표본을 기다리고 있습니다."
        : "Waiting for positions.";
  function stopTraining() {
    if (!run || blocked || !active || run.status === "STOPPING") return;
    if (
      window.confirm(
        ko
          ? "이 학습을 중단할까요? 진행 중인 시도는 완료되지 않습니다."
          : "Stop this run? The active attempt will remain incomplete.",
      )
    )
      void submit({ requestId: generateUuidV4(), runId: run.runId });
  }
  const incident = readError
    ? ko
      ? "연결 끊김 · 재시도 중"
      : "Disconnected · retrying"
    : stale && active
      ? ko
        ? "수신 지연"
        : "Updates delayed"
      : writeError || run?.error
        ? ko
          ? "학습 오류"
          : "Training error"
        : undefined;
  const trainer = !snapshot
    ? ko
      ? "연결 중"
      : "Connecting"
    : !connected
      ? ko
        ? "학습기 오프라인"
        : "Trainer offline"
      : state;
  return (
    <>
      <TrainingMap
        active={active}
        context={
          p ? "G" + p.generation + " · " + (live ? stage : state) : state
        }
        runId={run?.runId}
        replayGeneration={p?.replayGeneration ?? null}
        progress={p}
        wantMotion={motion}
        live={live}
        empty={empty}
        training={
          <>
            {incident ? (
              <span className="oh-warning" role="alert">
                ⚠ {incident}
              </span>
            ) : (
              <span
                className="oh-status"
                data-active={connected && active}
                role="status"
              >
                {trainer}
              </span>
            )}
            {active && (
              <button
                type="button"
                className="oh-stop"
                disabled={blocked || run?.status === "STOPPING"}
                onClick={stopTraining}
              >
                <Square size={11} fill="currentColor" />
                {ko ? "학습 중단" : "Stop training"}
              </button>
            )}
          </>
        }
      />
      <section
        className="apple-card p-4 sm:p-6 space-y-4 text-xs tabular-nums"
        aria-labelledby="training-title"
      >
        <div className="flex flex-wrap justify-between gap-3 items-center">
          <div>
            <h2
              id="training-title"
              tabIndex={-1}
              style={{ scrollMarginTop: "6rem" }}
              className="flex gap-2 items-center font-bold text-lg tracking-tight"
            >
              <Activity className="text-[var(--apple-blue)]" size={21} />
              {ko
                ? "분산형 로컬 정책 학습"
                : "Decentralized local policy training"}
              <span className="text-xs font-semibold text-[var(--apple-blue)]">
                R5.3
              </span>
            </h2>
            <p className={`mt-1 ${muted}`}>
              {ko
                ? "로컬 전용 실험입니다. 운영 로봇과 배포 정책에는 영향을 주지 않습니다."
                : "Local research only. No commands or deployments to the operational fleet."}
            </p>
          </div>
          <span
            role="status"
            className="inline-flex items-center gap-2 rounded-full px-3 py-2 bg-black/5 dark:bg-white/10 font-semibold"
          >
            <span
              className={`w-2 h-2 rounded-full ${!connected ? "bg-amber-500" : active ? "bg-emerald-500" : "bg-slate-400"}`}
            />
            {readError
              ? ko
                ? "연결 끊김"
                : "Disconnected"
              : !snapshot
                ? ko
                  ? "연결 중"
                  : "Connecting"
                : !connected
                  ? ko
                    ? "학습기 오프라인"
                    : "Trainer offline"
                  : state}
          </span>
        </div>

        {readError ? (
          <p role="alert" className={warning}>
            {ko ? "조회 실패 · 자동 재연결 중" : "Read failed · reconnecting"} —{" "}
            {readError}
          </p>
        ) : (
          snapshot &&
          !connected && (
            <p role="status" className={warning}>
              {ko
                ? "로컬 Infra에서 training 프로필을 활성화하세요."
                : "Enable the training profile in local Infra."}
            </p>
          )
        )}
        {writeError && (
          <p role="alert" className={warning}>
            {ko ? "요청 결과를 확인하세요" : "Check the command outcome"} —{" "}
            {writeError}
          </p>
        )}
        {run?.error && (
          <p role="alert" className={warning}>
            {run.error}
          </p>
        )}
        <div className="grid gap-6 md:grid-cols-2 items-start">
          {run && (
            <div className="space-y-2.5">
              <div className="flex justify-between items-baseline gap-2">
                <h3 className="font-semibold text-sm">
                  {active && connected ? stage : state}
                </h3>
                <code className={muted}>#{run.runId.slice(0, 8)}</code>
              </div>
              {p && (
                <>
                  <div className="flex justify-between gap-2">
                    <span>
                      {ko ? "학습 시도" : "Attempt"} {p.generation} /{" "}
                      {run.maxGenerations}
                    </span>
                    <span>
                      {ko ? "기준 정책" : "Parent"}{" "}
                      {p.parentGeneration === 0
                        ? ko
                          ? "초기"
                          : "Initial"
                        : `G${p.parentGeneration}`}
                    </span>
                  </div>
                  {active && p.fit && (
                    <label className={muted}>
                      {p.fit.table === "primary"
                        ? ko
                          ? "기본 정책표"
                          : "Primary table"
                        : ko
                          ? "보조 정책표"
                          : "Secondary table"}{" "}
                      · {p.fit.depth} / {p.fit.horizon}
                      <progress
                        max={p.fit.horizon}
                        value={p.fit.depth}
                        className="block w-full mt-1.5 h-1.5 rounded-full overflow-hidden accent-blue-500"
                      />
                    </label>
                  )}
                  {active && p.caseTotal > 0 && (
                    <div>
                      <label className={muted}>
                        {ko ? "장면" : "Case"} {p.caseIndex} /{" "}
                        {p.stage === "COLLECT" ? (ko ? "최대 " : "up to ") : ""}
                        {p.caseTotal}
                        <progress
                          max={p.caseTotal}
                          value={p.caseIndex}
                          className="block w-full mt-1.5 h-1.5 rounded-full overflow-hidden accent-blue-500"
                        />
                      </label>
                    </div>
                  )}
                  {stale && active && p.frame && (
                    <p className={warning}>
                      {ko
                        ? "위치 수신 지연 · 마지막 표본을 표시합니다."
                        : "Position updates delayed · showing last sample."}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (active || blocked || !connected) return;
              if (
                window.confirm(
                  ko
                    ? `연속 주문 평가 ${robots}대, 최대 ${attempts}회로 새 학습을 시작할까요?`
                    : `Start a new run with ${robots} evaluation robots and up to ${attempts} attempts?`,
                )
              )
                void submit({
                  requestId: generateUuidV4(),
                  robots: Number(robots),
                  maxGenerations: Number(attempts),
                });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <label>
                {ko ? "연속 주문 평가 대수" : "Evaluation robots"}
                <input
                  className={input}
                  disabled={active || pending}
                  required
                  type="number"
                  min={2}
                  max={100}
                  value={active ? run?.robots : robots}
                  onChange={(e) => setRobots(e.target.value)}
                />
              </label>
              <label>
                {ko ? "최대 학습 시도" : "Max attempts"}
                <input
                  className={input}
                  disabled={active || pending}
                  required
                  type="number"
                  min={1}
                  max={100}
                  value={active ? run?.maxGenerations : attempts}
                  onChange={(e) => setAttempts(e.target.value)}
                />
              </label>
            </div>
            <p className={`leading-relaxed ${muted}`}>
              {ko
                ? "경험 수집과 소형 평가는 장면마다 로봇 수가 다릅니다. 화면을 닫아도 학습은 계속됩니다."
                : "Training and small evaluations vary in fleet size. Closing this page leaves the run active."}
            </p>
            {active && run ? (
              <button
                type="button"
                className={`${action} w-full bg-[#D70015]`}
                disabled={blocked || run.status === "STOPPING"}
                onClick={stopTraining}
              >
                <Square size={13} fill="currentColor" />
                {ko ? "학습 중단" : "Stop training"}
              </button>
            ) : (
              <button
                type="submit"
                className={`${action} w-full bg-[#0071E3]`}
                disabled={!connected || blocked}
              >
                <Play size={13} fill="currentColor" />
                {ko ? "새 학습 시작" : "Start training"}
              </button>
            )}
          </form>
        </div>
        {!!p?.results.length && (
          <Results key={run?.runId} rows={p.results} ko={ko} />
        )}
      </section>
    </>
  );
});

const Results = memo(
  function Results({ rows, ko }: { rows: TrainingResult[]; ko: boolean }) {
    const headers = ko
      ? [
          "시도",
          "판정",
          "CAPA (건/h)",
          "지원 요청",
          "미완료 로봇",
          "소형 전원 완료",
          "연쇄 양보",
          "재양보",
        ]
      : [
          "Attempt",
          "Decision",
          "CAPA (jobs/h)",
          "Requests",
          "Zero jobs",
          "Small success",
          "Chain",
          "Re-yield",
        ];
    return (
      <div className="space-y-2 pt-1">
        <h3 className="text-sm font-semibold">
          {ko ? "개발군 평가" : "DEV evaluation"}
        </h3>
        <div className="overflow-auto max-h-72 rounded-xl border border-black/5 dark:border-white/10">
          <table className="w-full text-right whitespace-nowrap">
            <thead className="sticky top-0 bg-[var(--apple-surface-subtle)]">
              <tr>
                {headers.map((h) => (
                  <th className="py-2 px-3 font-medium first:text-left" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .slice()
                .reverse()
                .map((r) => (
                  <tr
                    key={r.generation}
                    className="border-t border-black/5 dark:border-white/10"
                  >
                    <th
                      scope="row"
                      className="text-left font-medium px-3 py-2.5"
                    >
                      {r.generation
                        ? `G${r.generation}`
                        : ko
                          ? "초기"
                          : "Initial"}
                    </th>
                    <td className="px-3" title={r.status}>
                      {r.accepted === null
                        ? "—"
                        : r.accepted
                          ? ko
                            ? "채택"
                            : "Accepted"
                          : ko
                            ? "기각"
                            : "Rejected"}
                    </td>
                    <td className="px-3 font-semibold">{r.capa.toFixed(2)}</td>
                    <td className="px-3">{r.supportRequests}</td>
                    <td className="px-3">{r.starved}</td>
                    <td className="px-3">
                      {r.successes} / {r.cases}
                    </td>
                    <td className="px-3">{r.chains}</td>
                    <td className="px-3">{r.reyields}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className={`leading-relaxed ${muted}`}>
          {ko
            ? "CAPA는 연속 주문 장면의 시간당 평균 처리량입니다. 지원 요청과 미완료 로봇은 장면별 합계입니다. 양보 수치는 실제 양보 후 전원이 완료한 소형 장면 수입니다."
            : "CAPA averages continuous jobs per hour. Requests and zero-job robots sum across scenes. Yield counts require an observed event and full team success in small scenes."}
        </p>
      </div>
    );
  },
  (a, b) => {
    // A run publishes one immutable result at each decision, in order.
    return a.ko === b.ko && a.rows.length === b.rows.length;
  },
);
