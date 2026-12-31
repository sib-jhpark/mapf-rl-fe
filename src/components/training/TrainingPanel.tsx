import { memo, useState, type ReactNode } from "react";
import { Square } from "lucide-react";
import {
  TrainingHeading,
  TrainingCommand,
  TrainingFields,
  TrainingHint,
  TrainingMeter,
} from "./TrainingControls.tsx";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { isTrainingActive } from "../../contracts/adapters/localTraining.ts";
import { generateUuidV4 } from "../../utils/ids/ids.ts";
import { TrainingResults } from "./TrainingResults.tsx";
import { MapViewport, type DemoSource } from "../map/MapViewport.tsx";
import { trainingDefaults, ticksPerSecond } from "./experimentRun.ts";
import { useTraining } from "./useTraining.ts";

const muted = "text-[#636369] dark:text-[#A1A1A6]";
const warning = "rounded-xl bg-amber-500/10 p-3 text-[var(--status-warning)]";

export const TrainingPanel = memo(function TrainingPanel({
  mapActions,
  demoSource,
  openMapTab,
  common,
  benchmarkError,
}: {
  mapActions: ReactNode;
  demoSource: DemoSource;
  openMapTab?: (tab: "training" | "capa") => void;
  common: boolean;
  benchmarkError: string;
}) {
  const ko = useAppConfig().language === "ko";
  const { snapshot, readError, writeError, stale, pending, submit, motion } =
    useTraining();
  const [settings, setSettings] = useState(trainingDefaults);
  const { robots, maxGenerations: attempts } = settings;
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
          ? "이 학습을 중단할까요? 진행 중인 학습 반복은 완료되지 않습니다."
          : "Stop this run? The current iteration will remain incomplete.",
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
    <MapViewport
      mapActions={mapActions}
      active={active}
      context={p ? "G" + p.generation + " · " + (live ? stage : state) : state}
      runId={run?.runId}
      demoSource={demoSource}
      experimentPanel={{
        initial: common,
        onOpen: () => {
          if (!active && !common) openMapTab?.("capa");
        },
      }}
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
        <TrainingHeading
          id="training-title"
          active={active}
          connected={connected}
          status={readError ? (ko ? "연결 끊김" : "Disconnected") : trainer}
        />
        {!active && !common && !openMapTab && (
          <p role="status">
            {benchmarkError ||
              (ko ? "실험 맵 연결 대기 중" : "Waiting for the experiment map")}
          </p>
        )}
        {!active && openMapTab && (
          <button
            className="text-blue-600 dark:text-blue-400"
            onClick={() => openMapTab(common ? "training" : "capa")}
          >
            {ko ? "맵 실험 열기" : "Open map experiment"}
          </button>
        )}
        <p className={`leading-relaxed ${muted}`}>
          {ko
            ? "공통 학습에서는 단일 기종으로 이동 정책을 학습합니다. 운영 로봇에는 배포되지 않습니다."
            : "General training uses a single robot profile. Policies are not deployed to operational robots."}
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
                      : `${ko ? "학습 반복" : "Iteration"} ${p.generation} / ${run.maxGenerations}`}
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
                  <TrainingMeter value={p.fit.depth} total={p.fit.horizon}>
                    {p.fit.table === "primary"
                      ? ko
                        ? "기본 정책표"
                        : "Primary table"
                      : ko
                        ? "보조 정책표"
                        : "Secondary table"}{" "}
                    ·
                  </TrainingMeter>
                )}
                {active && p.caseTotal > 0 && (
                  <TrainingMeter
                    value={p.caseIndex}
                    total={p.caseTotal}
                    upperBound={
                      p.stage === "COLLECT" ? (ko ? "최대 " : "up to ") : ""
                    }
                  >
                    {ko ? "에피소드" : "Episode"}
                  </TrainingMeter>
                )}
                {active && p.frame && (
                  <div>
                    {ko ? "에피소드 경과 시간" : "Episode elapsed"} ·{" "}
                    {p.frame.tick / ticksPerSecond} /{" "}
                    {p.frame.limit / ticksPerSecond}
                    {ko ? "초" : "s"}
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
                  ? `연속 주문 평가 ${robots}대, 최대 학습 반복 ${attempts}회로 MBRL R5.3 학습을 시작할까요?`
                  : `Start MBRL R5.3 with ${robots} evaluation robots and up to ${attempts} iterations?`,
              )
            )
              void submit({
                requestId: generateUuidV4(),
                robots,
                maxGenerations: attempts,
              });
          }}
        >
          <TrainingFields
            ko={ko}
            values={active && run ? run : settings}
            disabled={active || pending}
            change={(patch) => setSettings({ ...settings, ...patch })}
          />
          <TrainingHint ko={ko} />
          <TrainingCommand
            active={active}
            disabled={
              blocked || (active ? run?.status === "STOPPING" : !connected)
            }
            stop={stopTraining}
          >
            {active
              ? ko
                ? "학습 중단"
                : "Stop training"
              : ko
                ? "새 학습 시작"
                : "Start training"}
          </TrainingCommand>
        </form>
      </section>
      <TrainingResults key={run?.runId} rows={p?.results} ko={ko} />
    </MapViewport>
  );
});
