import { memo } from "react";
import { ChartNoAxesColumn, ChevronDown } from "lucide-react";
import type { TrainingResult } from "../../contracts/adapters/localTraining.ts";

const muted = "text-[#636369] dark:text-[#A1A1A6]";

function policy(row: TrainingResult) {
  return row.generation === 0 ? "Yield" : `MBRL G${row.generation}`;
}

function change(value: number) {
  const delta = value.toFixed(2);
  return Number(delta) === 0 ? "0.00" : value > 0 ? "+" + delta : delta;
}

export const TrainingResults = memo(
  function TrainingResults({
    rows = [],
    ko,
  }: {
    rows?: (TrainingResult & { unverified?: string[] })[];
    ko: boolean;
  }) {
    const peak = Math.max(0, ...rows.map((row) => row.capa));
    let reference: TrainingResult | undefined;
    // The worker appends the initial Yield evaluation, then one decision per attempt.
    const comparisons = [];
    for (const row of rows) {
      comparisons.push({ row, previous: reference });
      if (row.generation === 0 || row.accepted) reference = row;
    }
    comparisons.reverse();

    return (
      <section className="space-y-2" aria-labelledby="dev-title">
        <h2
          id="dev-title"
          className="flex items-center gap-2 font-bold text-sm"
        >
          <ChartNoAxesColumn size={16} className="text-[var(--apple-blue)]" />
          {ko ? "DEV 평가 결과" : "DEV evaluation"}
        </h2>
        <p className={`leading-relaxed ${muted}`}>
          {ko
            ? "첫 후보는 반복 양보 정책(Yield)과 비교합니다. 이후에는 가장 최근에 채택한 정책이 기준이 됩니다."
            : "The first candidate is compared with Yield. Only accepted policies replace the reference."}
        </p>
        {reference && (
          <p className="flex flex-wrap justify-between gap-1">
            {reference.accepted
              ? ko
                ? "최근 채택 정책"
                : "Last accepted"
              : ko
                ? "초기 기준"
                : "Initial reference"}
            <strong>
              {policy(reference)} · {reference.capa.toFixed(2)}{" "}
              {ko ? "건/h" : "jobs/h"}
            </strong>
          </p>
        )}
        {comparisons.length === 0 ? (
          <p className="bg-[var(--soft)] rounded-xl p-3">
            {ko
              ? "첫 평가 후 시간당 처리량(CAPA)과 시도별 결과가 표시됩니다."
              : "Throughput (CAPA) and decisions appear after evaluation."}
          </p>
        ) : (
          <>
            <div className="flex justify-between text-[11px] font-semibold">
              <span>{ko ? "정책 · 판정" : "Policy · decision"}</span>
              <span>{ko ? "CAPA (건/h)" : "CAPA (jobs/h)"}</span>
            </div>
            <div className="divide-y divide-[var(--line)]">
              {comparisons.map(({ row, previous }) => (
                <details key={row.generation} className="group">
                  <summary className="cursor-pointer list-none py-2">
                    <div className="flex items-center gap-1.5">
                      <ChevronDown
                        size={13}
                        className="group-open:rotate-180"
                      />
                      <strong>{policy(row)}</strong>
                      <span
                        className={row.accepted ? "text-[var(--green)]" : muted}
                        title={row.status}
                      >
                        {row.accepted === null
                          ? ko
                            ? "초기"
                            : "Initial"
                          : row.accepted
                            ? ko
                              ? "채택"
                              : "Accepted"
                            : ko
                              ? "기각"
                              : "Rejected"}
                      </span>
                      <b className="ml-auto">{row.capa.toFixed(2)}</b>
                    </div>
                    <div
                      aria-hidden="true"
                      className="mt-1.5 h-1 rounded-full bg-[var(--soft)]"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--apple-blue)]"
                        style={{
                          width: `${peak ? (row.capa / peak) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </summary>
                  <dl className="grid grid-cols-[1fr_auto] gap-1.5 bg-[var(--soft)] p-3 rounded-xl mb-2 [&>dd]:text-right [&>dd]:font-semibold">
                    {previous && (
                      <>
                        <dt>{ko ? "비교 기준" : "Reference"}</dt>
                        <dd>{policy(previous)}</dd>
                        <dt>{ko ? "CAPA 차이" : "CAPA change"}</dt>
                        <dd>{change(row.capa - previous.capa)}</dd>
                      </>
                    )}
                    <dt>{ko ? "지원 요청" : "Requests"}</dt>
                    <dd>{row.supportRequests}</dd>
                    <dt>{ko ? "완료 0건 로봇" : "Zero jobs"}</dt>
                    <dd>{row.starved}</dd>
                    <dt>{ko ? "소형 전원 완료" : "Small success"}</dt>
                    <dd>
                      {row.successes} / {row.cases}
                    </dd>
                    <dt>{ko ? "연쇄 양보" : "Chain"}</dt>
                    <dd>
                      {row.unverified?.includes("chain")
                        ? ko
                          ? "미검증"
                          : "Unverified"
                        : row.chains}
                    </dd>
                    <dt>{ko ? "재양보" : "Re-yield"}</dt>
                    <dd>
                      {row.unverified?.includes("reyield")
                        ? ko
                          ? "미검증"
                          : "Unverified"
                        : row.reyields}
                    </dd>
                  </dl>
                </details>
              ))}
            </div>
            <p className={`leading-relaxed ${muted}`}>
              {ko
                ? "CAPA는 연속 주문의 시간당 평균 처리량입니다. 지원 요청과 완료 0건 로봇은 장면별 합계이며, 양보는 전원이 완료한 소형 장면만 셉니다."
                : "CAPA averages jobs per hour. Requests and zero-job robots sum across scenes. Yield counts require full team success."}
            </p>
          </>
        )}
      </section>
    );
  },
  // Results are immutable within a run. Ignore incoming motion samples.
  (a, b) => a.ko === b.ko && a.rows?.length === b.rows?.length,
);
