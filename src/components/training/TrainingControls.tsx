import { limits, type Settings } from "./experimentRun.ts";
import type { ReactNode } from "react";
import { Activity, Play, Square } from "lucide-react";

export function TrainingHeading({
  id,
  connected,
  active,
  status,
}: {
  id?: string;
  connected: boolean;
  active: boolean;
  status: string;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-1 items-center">
      <h2 id={id} className="flex gap-1.5 items-center font-bold text-sm">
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
        {status}
      </span>
    </div>
  );
}

const muted = "text-[#636369] dark:text-[#A1A1A6]";

export function TrainingMeter({
  value,
  total,
  upperBound = "",
  children,
}: {
  value: number;
  total: number;
  upperBound?: string;
  children: ReactNode;
}) {
  return (
    <label className={"block " + muted}>
      {children} {value} / {upperBound}
      {total}
      <progress
        max={total}
        value={value}
        className="block w-full mt-1.5 h-1.5 rounded-full overflow-hidden accent-blue-500"
      />
    </label>
  );
}

export function TrainingHint({ ko }: { ko: boolean }) {
  return (
    <p className={`leading-relaxed ${muted}`}>
      {ko
        ? "소형 평가와 경험 수집 대수는 장면별로 다릅니다. 패널을 닫아도 학습은 계속됩니다."
        : "Training and small evaluations vary in fleet size. Closing the panel leaves the run active."}
    </p>
  );
}

type TrainingValues = Pick<Settings, "robots" | "maxGenerations">;
export function NumberField({
  field,
  label,
  value,
  disabled,
  change,
  compact = false,
}: {
  field: keyof typeof limits;
  label: string;
  value: number;
  disabled: boolean;
  change: (n: number) => void;
  compact?: boolean;
}) {
  return (
    <label className="min-w-0">
      {label}{" "}
      <input
        type="number"
        required
        {...limits[field]}
        disabled={disabled}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => change(e.target.valueAsNumber)}
        className={
          compact
            ? undefined
            : "training-input mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/15 bg-transparent px-3 py-2.5 text-sm font-semibold disabled:opacity-60"
        }
      />
    </label>
  );
}

export function TrainingFields({
  ko,
  values,
  disabled,
  change,
  children,
}: {
  ko: boolean;
  values: TrainingValues;
  disabled: boolean;
  change: (patch: Partial<TrainingValues>) => void;
  children?: ReactNode;
}) {
  return (
    <div className="map-fields grid grid-cols-2 gap-3">
      <NumberField
        field="robots"
        label={ko ? "연속 주문 평가 대수" : "Evaluation robots"}
        value={values.robots}
        disabled={disabled}
        change={(robots) => change({ robots })}
      />
      <NumberField
        field="maxGenerations"
        label={ko ? "최대 학습 시도" : "Max attempts"}
        value={values.maxGenerations}
        disabled={disabled}
        change={(maxGenerations) => change({ maxGenerations })}
      />
      {children}
    </div>
  );
}

export function TrainingCommand({
  active,
  disabled,
  stop,
  children,
}: {
  active: boolean;
  disabled: boolean;
  stop: () => void;
  children: ReactNode;
}) {
  const Icon = active ? Square : Play;
  return (
    <button
      type={active ? "button" : "submit"}
      className="rail-command w-full enabled:hover:opacity-90"
      disabled={disabled}
      onClick={active ? stop : undefined}
    >
      <Icon size={13} fill="currentColor" />
      {children}
    </button>
  );
}
