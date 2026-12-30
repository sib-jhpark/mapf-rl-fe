import { memo } from "react";
import { GitCompareArrows } from "lucide-react";

// Core trainer CLI --methods defaults. These are not local-training/start options.
const local = [
  "A*",
  "Yield",
  "Yield North",
  "Yield East",
  "Yield South",
  "Yield West",
];
const central = ["Core", "Space-Time A*", "SIPP", "LaCAM", "Rolling SIPP"];

export const OfflineBaselines = memo(function OfflineBaselines({
  ko,
}: {
  ko: boolean;
}) {
  return (
    <section className="space-y-3" aria-labelledby="offline-title">
      <div>
        <h2
          id="offline-title"
          className="flex items-center gap-2 font-bold text-sm"
        >
          <GitCompareArrows size={18} className="text-[var(--apple-blue)]" />
          {ko ? "오프라인 비교군" : "Offline baselines"}
          <span className="text-xs font-medium text-[#636369] dark:text-[#A1A1A6]">
            {ko
              ? `기본 ${local.length + central.length}종`
              : `${local.length + central.length} defaults`}
          </span>
        </h2>
        <p className="mt-1.5 leading-relaxed text-[#636369] dark:text-[#A1A1A6]">
          {ko
            ? "아래 비교는 웹 학습과 별개로 Core CLI에서 실행합니다."
            : "Run these benchmarks against MBRL separately in the Core CLI. Starting web training does not run them."}
        </p>
      </div>
      <div className="grid gap-3">
        {[
          { title: ko ? "로컬 정책" : "Local policies", methods: local },
          { title: ko ? "중앙 계획기" : "Central planners", methods: central },
        ].map(({ title, methods }) => (
          <div key={title}>
            <h3 className="mb-2 font-semibold">{title}</h3>
            <ul className="flex flex-wrap gap-1.5">
              {methods.map((name) => (
                <li
                  className="rounded-lg bg-[var(--apple-surface-subtle)] px-2.5 py-1.5 font-medium"
                  key={name}
                >
                  {name}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <details className="border-t border-[var(--apple-border)] pt-3">
        <summary className="w-fit cursor-pointer font-semibold text-[var(--status-info)]">
          {ko ? "추가 비교 옵션" : "Additional comparisons"}
        </summary>
        <p className="mt-2 leading-relaxed">
          {ko
            ? "LaCAM*, Joint BFS 또는 저장된 학습 정책을 추가할 수 있습니다. LLLG와 외부 계획기는 별도 실행 파일이 필요합니다."
            : "Add LaCAM*, Joint BFS or saved reference policies. LLLG and external planners require separate executables."}
        </p>
      </details>
    </section>
  );
});
