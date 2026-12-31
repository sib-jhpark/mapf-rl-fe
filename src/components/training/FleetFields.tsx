import { robotSymbols } from "../map/robotSymbols.ts";
import type { Saved } from "./experimentMap.ts";
import {
  inRange,
  limits,
  fleetDefaults,
  type Settings,
} from "./experimentRun.ts";
import {
  automaticProfile,
  dynamics,
  matchesProfile,
  validMotion,
  type Profile,
} from "./experimentMotion.ts";

export function FleetFields({
  ko,
  map,
  settings,
  disabled,
  change,
}: {
  ko: boolean;
  map: Saved;
  settings: Settings;
  disabled: boolean;
  change: (patch: Partial<Settings>) => void;
}) {
  const { fleet, robots, motion, manual } = settings;
  if (!map.fleetOptions?.length) return null;
  const t = (k: string, e: string) => (ko ? k : e);
  const titles = {
    speed: t("속도", "Speed"),
    acceleration: t("가속도", "Accel."),
    deceleration: t("감속도", "Decel."),
    jerk: t("저크", "Jerk"),
  };
  const rows = map.fleetOptions.map(({ model, speed: reference }) => {
    const label = robotSymbols[model][ko ? "ko" : "en"];
    const base = automaticProfile(reference);
    const profile = motion?.[model] ?? base;
    const automatic = automaticProfile(reference, profile.speed);
    const custom =
      manual?.[model] ??
      (Number.isFinite(profile.speed) && !matchesProfile(profile, automatic));
    const active = !!fleet?.[model];
    function update(next: Profile, customMode = custom) {
      const profiles = { ...motion };
      if (matchesProfile(base, next)) delete profiles[model];
      else profiles[model] = next;
      change({
        motion: Object.keys(profiles).length ? profiles : undefined,
        manual: { ...manual, [model]: customMode },
      });
    }
    function count(n: number) {
      const next = { ...fleet };
      if (n !== 0) return change({ fleet: { ...next, [model]: n } });
      delete next[model];
      const profiles = { ...motion },
        modes = { ...manual };
      delete profiles[model];
      delete modes[model];
      change({
        fleet: next,
        motion: Object.keys(profiles).length ? profiles : undefined,
        manual: modes,
      });
    }
    function input(field: keyof Profile) {
      const value = profile[field];
      const max = field === "jerk" ? 30 : 3;
      return (
        <input
          type="number"
          min={0.1}
          max={max}
          step={0.1}
          aria-label={label + " " + titles[field]}
          aria-invalid={
            active &&
            !(value >= 0.1 && value <= max && Number.isInteger(value * 10))
          }
          required
          disabled={!active || (field !== "speed" && !custom)}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber;
            update(
              field === "speed" && !custom
                ? automaticProfile(reference, n)
                : { ...profile, [field]: n },
            );
          }}
        />
      );
    }
    return {
      model,
      label,
      active,
      custom,
      input,
      count,
      toggle: () => update(custom ? automatic : profile, !custom),
    };
  });
  return (
    <fieldset className="capa-fleet" disabled={disabled}>
      <legend className="sr-only">{t("로봇 구성", "Fleet composition")}</legend>
      <div className="flex items-center justify-between gap-2">
        <strong>
          {t("로봇 구성", "Fleet")} · {Number.isFinite(robots) ? robots : "—"}
          {t("대", " robots")}
        </strong>
        <button
          type="button"
          onClick={() =>
            change({
              fleet: fleetDefaults(map),
              motion: undefined,
              manual: undefined,
            })
          }
        >
          {t("기본값", "Reset")}
        </button>
      </div>
      {fleet ? (
        <>
          <div className="capa-fields fleet-row fleet-head">
            <span>{t("기종", "Model")}</span>
            <span>{t("대수", "Count")}</span>
            <span>{titles.speed} (m/s)</span>
          </div>
          {rows.map(({ model, label, count, input }) => (
            <div key={model} className="capa-fields fleet-row">
              <span>{label}</span>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                required
                aria-label={label + t(" 대수", " count")}
                value={Number.isNaN(fleet[model]) ? "" : (fleet[model] ?? 0)}
                onChange={(e) => count(e.currentTarget.valueAsNumber)}
              />
              {input("speed")}
            </div>
          ))}
          <details className="fleet-motion">
            <summary>
              {t("상세 주행 설정", "Motion limits")} ·{" "}
              {rows.some((r) => r.active && r.custom)
                ? t("수동 조정", "Custom")
                : t("자동", "Auto")}
            </summary>
            <small>
              {t(
                "자동은 기준 속도에 비례해 상한 내에서 조정합니다. 수동은 속도를 바꿔도 입력값을 유지합니다.",
                "Auto scales each limit with speed up to its cap. Manual keeps your values when speed changes.",
              )}
            </small>
            {rows
              .filter((r) => r.active)
              .map(({ model, label, custom, input, toggle }) => (
                <div key={model} className="fleet-detail">
                  <div className="flex items-center justify-between">
                    <strong>{label}</strong>
                    <label>
                      <input
                        type="checkbox"
                        checked={custom}
                        onChange={toggle}
                        aria-label={label + t(" 수동 조정", " manual")}
                      />
                      {t("수동 조정", "Manual")}
                    </label>
                  </div>
                  <div className="capa-fields">
                    {dynamics.map((k) => (
                      <label key={k}>
                        {titles[k]} ({k === "jerk" ? "m/s³" : "m/s²"}){input(k)}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
          </details>
          {!inRange(robots, limits.robots) ? (
            <small role="alert">
              {t(
                "기종별 대수를 정수로 입력하고 총 2~100대로 맞춰 주세요.",
                "Enter whole counts totaling 2–100 robots.",
              )}
            </small>
          ) : !validMotion(motion) ? (
            <small role="alert">
              {t(
                "속도·가속도·감속도는 0.1~3, 저크는 0.1~30 범위에서 0.1 단위로 입력하세요.",
                "Use 0.1 increments from 0.1 to 3, or up to 30 for jerk.",
              )}
            </small>
          ) : (
            <small>
              {t(
                "총 2~100대 · 속도 0.1~3 m/s · 실험 전용",
                "2–100 robots · 0.1–3 m/s · Simulation only",
              )}
            </small>
          )}
        </>
      ) : (
        <p>{t("이전 단일 기종 설정", "Legacy single profile")}</p>
      )}
    </fieldset>
  );
}
