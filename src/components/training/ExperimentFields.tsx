import { FieldHelp, NumberField, TrainingFields } from "./TrainingControls.tsx";
import {
  episodeRange,
  type EpisodeBudget,
  baselineIds,
  type Settings,
} from "./experimentRun.ts";
import type { Grid, Preview } from "./experimentMap.ts";

export function ExperimentFields({
  training,
  budget,
  rail = false,
  ko,
  map,
  preview,
  settings,
  disabled,
  change,
}: {
  training: boolean;
  budget?: EpisodeBudget;
  rail?: boolean;
  ko: boolean;
  map: Grid;
  preview?: Preview;
  settings: Settings;
  disabled: boolean;
  change: (patch: Partial<Settings>) => void;
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const estimate = episodeRange(settings.maxGenerations, budget);
  const episodeLabel = t("예상 학습 에피소드", "Training episodes");
  const duration = (
    <NumberField
      field="seconds"
      label={
        training
          ? t("에피소드 시간(초)", "Episode time (s)")
          : t("장면 시간(s)", "Seconds")
      }
      help={
        training
          ? t(
              "에피소드 하나의 최대 가상 시간입니다. 300초를 넘겨도 정책 계산 범위는 최대 300초입니다.",
              "Maximum simulation time per episode. The planning window stays at most 300 seconds.",
            )
          : undefined
      }
      compact={!training}
      disabled={disabled}
      value={settings.seconds}
      change={(seconds) => change({ seconds })}
    />
  );
  const seed = (
    <NumberField
      field="seed"
      label={training ? t("난수 시드", "Random seed") : t("주문 시드", "Seed")}
      help={
        training
          ? t(
              "같은 맵과 로봇 구성에서 같은 시드를 사용하면 초기 배치와 주문을 재현할 수 있습니다.",
              "Repeat the same seed on the same map and fleet to reproduce placements and orders.",
            )
          : undefined
      }
      compact={!training}
      disabled={disabled}
      value={settings.seed}
      change={(seed) => change({ seed })}
    />
  );
  const fastOption = (
    <label>
      <input
        type="checkbox"
        disabled={disabled}
        checked={settings.fast}
        onChange={(e) => change({ fast: e.target.checked })}
      />
      {t("고속 · 위치 표시 및 녹화 생략", "Fast · no positions or replay")}
    </label>
  );
  const firstOrders = preview && (
    <details className="order-preview">
      <summary className="cursor-pointer font-semibold">
        {t("시작·작업 자동 보충", "Added starts / jobs")} {preview.addedStarts}{" "}
        / {preview.addedGoals} · {t("최대", "Max")} {preview.capacity} AMR ·{" "}
        {t("첫 비교 주문 보기", "Preview first orders")}
        {!!(preview.unreachable?.length || preview.noReturn?.length) && (
          <strong className="text-amber-600">
            {" "}
            · {t("도달 불가", "Unreachable")} {preview.unreachable?.length} ·{" "}
            {t("복귀 불가", "No return")} {preview.noReturn?.length}
          </strong>
        )}
      </summary>
      <div className="max-h-32 overflow-y-auto mt-1">
        {preview.starts.map(([x, y], i) => {
          const [a, b] = preview.goals[i];
          return (
            <span className="inline-block mr-2" key={i}>
              {" "}
              {preview.unreachable?.includes(i)
                ? t("도달 불가 ", "Unreachable ")
                : preview.noReturn?.includes(i)
                  ? t("복귀 불가 ", "No return ")
                  : ""}
              #{i + 1} ({x},{y})
              {map.rows[map.rows.length - 1 - y][x] === "." ? "*" : ""} → ({a},
              {b}){map.rows[map.rows.length - 1 - b][a] === "." ? "*" : ""}
            </span>
          );
        })}
        <div>* {t("자동 보충", "Automatically added")}</div>
      </div>
    </details>
  );

  return (
    <>
      {training ? (
        <>
          <TrainingFields
            ko={ko}
            disabled={disabled}
            values={settings}
            change={change}
          >
            {duration}
          </TrainingFields>
          <div className="training-caption">
            <span>{episodeLabel}</span>
            <FieldHelp
              label={episodeLabel}
              text={t(
                "최대 반복까지 수집하는 기본 및 추가 에피소드 수입니다. 평가용은 제외하며 조기 종료 시 더 적을 수 있습니다.",
                "Base and optional extra episodes over all iterations. Excludes evaluation. Early stopping reduces the total.",
              )}
            />
            <strong className="ml-auto tabular-nums">
              {estimate
                ? estimate.minimum.toLocaleString() +
                  "–" +
                  estimate.maximum.toLocaleString() +
                  (ko ? "개" : "")
                : "—"}
            </strong>
          </div>
          <details className="training-advanced">
            <summary className="cursor-pointer font-semibold">
              {t("고급 학습 설정", "Advanced training settings")}
            </summary>
            {seed}
          </details>
          <div className="map-options grid gap-2">
            {fastOption}
            <label>
              <input
                type="checkbox"
                disabled={disabled}
                checked={settings.auto}
                onChange={(e) => change({ auto: e.target.checked })}
              />
              {t(
                `학습 후 ${baselineIds.length}종 자동 비교`,
                `Compare all ${baselineIds.length} after training`,
              )}
            </label>
          </div>
        </>
      ) : (
        <div className={rail ? "capa-fields experiment-common" : "mx-row"}>
          {!settings.fleet && (
            <NumberField
              field="robots"
              label={t("로봇", "Robots")}
              compact
              disabled={disabled}
              value={settings.robots}
              change={(robots) => change({ robots })}
            />
          )}
          {duration}
          {seed}
          {fastOption}
        </div>
      )}
      {(!rail || training) && firstOrders}
    </>
  );
}
