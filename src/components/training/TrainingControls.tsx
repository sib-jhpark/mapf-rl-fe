import { limits, type Settings } from "./experimentRun.ts";
import { useId, useState, type ReactNode } from "react";
import { Info, Activity, Play, Square } from "lucide-react";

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

export function TrainingHint({ ko, mixed }: { ko: boolean; mixed?: boolean }) {
  return (
    <p className={`leading-relaxed ${muted}`}>
      {mixed
        ? ko
          ? "소규모 학습·평가는 선택한 로봇 중 일부를 사용하고, 연속 주문 평가는 전체 구성을 사용합니다."
          : "Small training and evaluation scenes sample this fleet. Continuous orders use the entire fleet."
        : ko
          ? "소형 평가와 경험 수집 대수는 장면별로 다릅니다. 패널을 닫아도 학습은 계속됩니다."
          : "Training and small evaluations vary in fleet size. Closing the panel leaves the run active."}
    </p>
  );
}

export function FieldHelp({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="training-info"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={label + " ⓘ"}
        onBlur={() => setOpen(false)}
        aria-describedby={open ? id : undefined}
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      <span id={id} hidden={!open}>
        {text}
      </span>
    </span>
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
  help,
}: {
  field: keyof typeof limits;
  label: string;
  value: number;
  disabled: boolean;
  change: (n: number) => void;
  compact?: boolean;
  help?: string;
}) {
  const id = useId();
  const input = (
    <input
      id={id}
      type="number"
      required
      min={limits[field].min}
      max={field === "seconds" ? undefined : limits[field].max}
      disabled={disabled}
      value={Number.isNaN(value) ? "" : value}
      onChange={(e) => change(e.target.valueAsNumber)}
      className={
        compact
          ? undefined
          : "training-input mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/15 bg-transparent px-3 py-2.5 text-sm font-semibold disabled:opacity-60"
      }
    />
  );
  if (!help)
    return (
      <label className="min-w-0">
        {label} {input}
      </label>
    );
  return (
    <div className="min-w-0">
      <div className="training-caption">
        <label htmlFor={id}>{label}</label>
        <FieldHelp label={label} text={help} />
      </div>
      {input}
    </div>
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
  values: TrainingValues & Pick<Settings, "fleet">;
  disabled: boolean;
  change: (patch: Partial<TrainingValues>) => void;
  children?: ReactNode;
}) {
  return (
    <div className="map-fields grid grid-cols-2 gap-2">
      {!values.fleet && (
        <NumberField
          field="robots"
          label={ko ? "연속 주문 평가 대수" : "Evaluation robots"}
          value={values.robots}
          disabled={disabled}
          change={(robots) => change({ robots })}
        />
      )}
      <NumberField
        field="maxGenerations"
        label={ko ? "최대 학습 반복" : "Max iterations"}
        help={
          ko
            ? "경험 수집, 모델 학습, 정책 평가를 반복하는 최대 횟수입니다. 초기 기준 평가 G0는 제외하며 학습이 일찍 끝날 수 있습니다."
            : "Maximum rounds of experience collection, model fitting and evaluation. G0 is excluded. Training can stop early."
        }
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
