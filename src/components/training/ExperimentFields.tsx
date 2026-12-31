import { NumberField, TrainingFields } from "./TrainingControls.tsx";
import { baselineIds, type Settings } from "./experimentRun.ts";
import type { Grid, Preview } from "./experimentMap.ts";

export function ExperimentFields({
  training,
  ko,
  map,
  preview,
  settings,
  disabled,
  change,
}: {
  training: boolean;
  ko: boolean;
  map: Grid;
  preview?: Preview;
  settings: Settings;
  disabled: boolean;
  change: (patch: Partial<Settings>) => void;
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const common = (
    <>
      <NumberField
        field="seconds"
        label={t("장면 시간(s)", "Seconds")}
        compact={!training}
        disabled={disabled}
        value={settings.seconds}
        change={(seconds) => change({ seconds })}
      />
      <NumberField
        field="seed"
        label="Seed"
        compact={!training}
        disabled={disabled}
        value={settings.seed}
        change={(seed) => change({ seed })}
      />
    </>
  );
  const fastOption = (
    <label>
      <input
        type="checkbox"
        disabled={disabled}
        checked={settings.fast}
        onChange={(e) => change({ fast: e.target.checked })}
      />
      {t("고속 · 관전 및 재생 기록 생략", "Fast · no live or replay")}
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
            {common}
          </TrainingFields>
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
        <div className="mx-row">
          <NumberField
            field="robots"
            label={t("로봇", "Robots")}
            compact
            disabled={disabled}
            value={settings.robots}
            change={(robots) => change({ robots })}
          />
          {common}
          {fastOption}
        </div>
      )}
      {firstOrders}
    </>
  );
}
