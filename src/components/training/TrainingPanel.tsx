import { memo, useState } from "react";
import { Activity, Play, Square } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { isTrainingActive } from "../../contracts/adapters/localTraining.ts";
import { generateUuidV4 } from "../../utils/ids/ids.ts";
import { OfflineBaselines } from "./OfflineBaselines.tsx";
import { TrainingResults } from "./TrainingResults.tsx";
import { TrainingMap } from "./TrainingMap.tsx";
import { useTraining } from "./useTraining.ts";

const muted = "text-[#636369] dark:text-[#A1A1A6]";
const input =
  "mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/15 bg-transparent px-3 py-2.5 text-sm font-semibold disabled:opacity-60";
const warning = "rounded-xl bg-amber-500/10 p-3 text-[var(--status-warning)]";
const action = "rail-command w-full text-white enabled:hover:opacity-90";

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
        BASELINE: ko ? "Yield 기준 평가" : "Evaluating Yield",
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
    <TrainingMap
      active={active}
      context={p ? "G" + p.generation + " · " + (live ? stage : state) : state}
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
    >
      <section className="space-y-3">
        <div className="flex flex-wrap justify-between gap-1 items-center">
          <h2
            id="training-title"
            className="flex gap-1.5 items-center font-bold text-sm"
          >
            <Activity className="text-[var(--apple-blue)]" size={17} />
            MBRL <span className="text-[var(--status-info)]">R5.3</span>
          </h2>
          <span
            role="status"
            className="inline-flex items-center gap-1.5 font-semibold"
          >
            <span
              className={`w-2 h-2 rounded-full ${!connected ? "bg-amber-500" : active ? "bg-emerald-500" : "bg-slate-400"}`}
            />
            {readError ? (ko ? "연결 끊김" : "Disconnected") : trainer}
          </span>
        </div>
        <p className={`leading-relaxed ${muted}`}>
          {ko
            ? "모델 기반 강화학습으로 로봇별 이동 정책을 학습합니다. 운영 로봇에는 배포되지 않습니다."
            : "Model-based reinforcement learning for local robot control. No deployment to the operational fleet."}
        </p>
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
                ? "학습을 시작하려면 로컬 인프라에서 training 프로필을 활성화하세요."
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
        {run && (
          <div className="space-y-2.5 border-t border-[var(--apple-border)] pt-3">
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
                    {p.generation === 0
                      ? ko
                        ? "초기 기준 · Yield"
                        : "Initial · Yield"
                      : `${ko ? "학습 시도" : "Attempt"} ${p.generation} / ${run.maxGenerations}`}
                  </span>
                  {p.generation > 0 && (
                    <span>
                      {ko
                        ? `G${p.generation} 비교 기준`
                        : `G${p.generation} reference`}{" "}
                      {p.parentGeneration === 0
                        ? "Yield"
                        : `MBRL G${p.parentGeneration}`}
                    </span>
                  )}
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
                  ? `연속 주문 평가 ${robots}대, 최대 ${attempts}회로 MBRL R5.3 학습을 시작할까요?`
                  : `Start MBRL R5.3 with ${robots} evaluation robots and up to ${attempts} attempts?`,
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
              ? "소형 평가와 경험 수집 대수는 장면별로 다릅니다. 패널을 닫아도 학습은 계속됩니다."
              : "Training and small evaluations vary in fleet size. Closing the panel leaves the run active."}
          </p>
          {active && run ? (
            <button
              type="button"
              className={`${action} bg-[#D70015]`}
              disabled={blocked || run.status === "STOPPING"}
              onClick={stopTraining}
            >
              <Square size={13} fill="currentColor" />
              {ko ? "학습 중단" : "Stop training"}
            </button>
          ) : (
            <button
              type="submit"
              className={`${action} bg-[#0071E3]`}
              disabled={!connected || blocked}
            >
              <Play size={13} fill="currentColor" />
              {ko ? "새 학습 시작" : "Start training"}
            </button>
          )}
        </form>
      </section>
      <TrainingResults key={run?.runId} rows={p?.results} ko={ko} />
      <OfflineBaselines ko={ko} />
    </TrainingMap>
  );
});
