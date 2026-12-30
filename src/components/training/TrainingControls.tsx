import type { ComponentProps, ReactNode } from "react";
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

export function TrainingInput(props: ComponentProps<"input">) {
  const input =
    "mt-1.5 w-full rounded-xl border border-black/10 dark:border-white/15 bg-transparent px-3 py-2.5 text-sm font-semibold disabled:opacity-60";
  return (
    <input
      type="number"
      required
      className={"training-input " + input}
      {...props}
    />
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
