import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  TrainingFrame,
  TrainingResult,
} from "../../contracts/adapters/localTraining.ts";
import { download } from "./experimentMap.ts";

export const methods: Record<string, string> = {
  astar: "A*",
  yield: "Yield",
  "yield-north": "Yield North",
  "yield-east": "Yield East",
  "yield-south": "Yield South",
  "yield-west": "Yield West",
  core: "Core",
  space_time_astar: "Space-Time A*",
  sipp: "SIPP",
  lacam: "LaCAM",
  rolling_sipp: "Rolling SIPP",
  r5: "MBRL",
};
type Policy = { generation: number; accepted: boolean; manifest: string };
export interface Run {
  runId: string;
  config: {
    robots: number;
    seed: number;
    mapId: string;
    revision: number;
    mode: "train" | "compare";
    maxGenerations: number;
    ticks: number;
    methods: string[];
    fast: boolean;
    policyRun?: string;
    generation?: number;
  };
  status: string;
  createdAt: string;
  error?: string;
  ticks?: number;
  elapsedSeconds?: number;
  policies?: Policy[];
  recordings?: string[];
  reference?: Policy & { runId: string };
  progress?: {
    seq: number;
    stage: string;
    generation: number;
    caseIndex: number;
    caseTotal: number;
    frame?: TrainingFrame;
    method?: string;
    ticks: number;
    elapsedSeconds: number;
    tickRate: number;
    fit?: { depth: number; horizon: number };
  };
  generations?: (TrainingResult & {
    unverified?: string[];
    reasons: string[];
    elapsedSeconds: number;
    samples: { chain: number; reyield: number };
    capacityGroups: number;
  })[];
  results?: {
    method: string;
    status: string;
    error?: string;
    capa?: number;
    success?: number;
    waitSeconds?: number;
    collisions?: number;
    support?: number;
    starved?: number;
    controllerMs?: number;
    chains?: number;
    reyields?: number;
    cases?: {
      case: string;
      reason: string;
      decisionUs: Record<string, number>;
      replans: number;
      elapsedTicks: number;
      distanceMeters: number;
      safetyDenials: number;
    }[];
    paired?: { capaDifference?: { lower95: number | null } };
  }[];
  latestCapa?: number;
  trend?: { method: string; capa: number }[];
}
const num = (v?: number | null) => (v == null ? "—" : v.toFixed(1));
function plot(title: string, rows: { name: string; value?: number | null }[]) {
  if (!rows.length) return null;
  return (
    <article>
      <strong>{title}</strong>
      <ResponsiveContainer height={172} width="100%">
        <BarChart data={rows} margin={{ right: 10, top: 14 }}>
          <CartesianGrid
            strokeDasharray="3 4"
            vertical={false}
            stroke="#8496a633"
          />
          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
          <YAxis width={54} tick={{ fontSize: 10 }} />
          <Tooltip contentStyle={{ color: "#132332" }} />
          <Bar
            name={title}
            dataKey="value"
            fill="#0897a5"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </article>
  );
}
export function experimentStatus(value: string, ko: boolean) {
  const labels: Record<string, string> = {
    COMPLETED: "완료",
    RUNNING: "실행 중",
    STOPPED: "중단",
    STOPPING: "중단 중",
    FAILED: "실패",
    INVALID: "무효",
    QUEUED: "대기",
    BASELINE: "초기 기준",
    INSUFFICIENT_EVIDENCE: "근거 부족",
    REGRESSED: "성능 저하",
    EQUIVALENT: "동등",
    IMPROVED: "개선",
  };
  return ko ? (labels[value] ?? value) : value;
}

export function ExperimentResults({
  run,
  ko,
  runs,
  play,
}: {
  run: Run;
  ko: boolean;
  runs: Run[];
  play: (id: string) => void;
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const results = run.results ?? [],
    gens = run.generations ?? [];
  const ref = results.find((r) => r.method === "r5")?.capa;
  const table = results.map((r) => [
    methods[r.method],
    experimentStatus(r.status, ko),
    num(r.capa),
    r.capa && ref != null ? num((100 * (ref - r.capa)) / r.capa) : "—",
    num(r.paired?.capaDifference?.lower95),
    num(r.success == null ? null : r.success * 100),
    num(r.waitSeconds),
    r.collisions,
    r.starved,
    r.support,
    num(r.controllerMs),
    r.chains,
    r.reyields,
  ]);
  const headings = ko
    ? [
        "알고리즘",
        "상태",
        "CAPA",
        "MBRL 우위(%)",
        "차이 하한 95%",
        "전원 완료 %",
        "총 대기 평균(s)",
        "충돌",
        "0건 로봇",
        "지원",
        "제어(ms)",
        "연쇄",
        "재양보",
      ]
    : [
        "Method",
        "Status",
        "CAPA",
        "MBRL Δ %",
        "95% lower",
        "Team %",
        "Wait (s)",
        "Collisions",
        "Starved",
        "Support",
        "Control ms",
        "Chain",
        "Re-yield",
      ];
  const trend = runs
    .filter(
      (r) =>
        r.config.seed === run.config.seed &&
        r.config.ticks === run.config.ticks,
    )
    .flatMap((r) =>
      (r.trend ?? []).map((m) => ({
        name: r.config.robots + " · " + methods[m.method],
        value: m.capa,
        n: r.config.robots,
      })),
    )
    .sort((a, b) => a.n - b.n);
  return (
    <>
      <div className="mx-row">
        <strong>
          {experimentStatus(run.status, ko)} · {run.config.robots} AMR · seed{" "}
          {run.config.seed}
        </strong>
        <button
          onClick={() =>
            download(run.runId + ".json", JSON.stringify(run, null, 2))
          }
        >
          JSON ↓
        </button>
        {table.length > 0 && (
          <button
            onClick={() =>
              download(
                run.runId + ".csv",
                "\ufeff" +
                  [headings, ...table].map((row) => row.join(",")).join("\r\n"),
              )
            }
          >
            CSV ↓
          </button>
        )}
        {!["RUNNING", "QUEUED", "STOPPING"].includes(run.status) &&
          run.recordings?.map((id) => (
            <button key={id} onClick={() => play(id)}>
              ▶ {methods[id] ?? id}
            </button>
          ))}
      </div>
      {run.error && <p role="alert">{run.error}</p>}
      {run.reference && (
        <strong>
          MBRL G{run.reference.generation} ·{" "}
          {run.reference.accepted
            ? t("채택", "Accepted")
            : t("미채택·참고용", "Not adopted · reference only")}
        </strong>
      )}
      {gens.length > 0 && (
        <table>
          <thead>
            <tr>
              {[
                "DEV",
                t("판정", "Decision"),
                "CAPA",
                t("전원 완료", "Success"),
                t("연쇄", "Chain"),
                t("재양보", "Re-yield"),
                t("소요(s)", "Time (s)"),
                t("판정 사유", "Reasons"),
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gens.map((g) => (
              <tr key={g.generation}>
                <td>{g.generation ? "G" + g.generation : "Yield"}</td>
                <td>{experimentStatus(g.status, ko)}</td>
                <td>{num(g.capa)}</td>
                <td>
                  {g.successes}/{g.cases}
                </td>
                <td>
                  {g.samples.chain >= 2 && !g.unverified?.includes("chain")
                    ? g.chains
                    : t("미검증", "Unverified")}
                </td>
                <td>
                  {g.samples.reyield >= 2 && !g.unverified?.includes("reyield")
                    ? g.reyields
                    : t("미검증", "Unverified")}
                </td>
                <td>{num(g.elapsedSeconds)}</td>
                <td>
                  {g.reasons
                    .map((r) =>
                      ko
                        ? ((
                            {
                              "chain.TOO_FEW_GROUPS": "연쇄 양보 표본 부족",
                              "reyield.TOO_FEW_GROUPS": "재양보 표본 부족",
                              "capacity.TOO_FEW_GROUPS": "연속 주문 표본 부족",
                            } as Record<string, string>
                          )[r] ?? r)
                        : r,
                    )
                    .join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {table.length > 0 && (
        <>
          <table>
            <thead>
              <tr>
                {headings.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td key={j}>{v ?? "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <small>
            {t(
              "CAPA는 왕복 주문 건/h, 전원 완료율은 단일 임무 기준입니다. 차이는 MBRL − 비교군이며 추정할 수 없는 값은 — 로 표시합니다. 제어 시간은 CPU 사용률과 다릅니다.",
              "CAPA uses shuttle jobs/h. Team success uses single missions. Δ = MBRL − reference. Unavailable values use —. Controller wall time is shown.",
            )}
          </small>
          {results.map((r) => (
            <details key={r.method}>
              <summary>
                {methods[r.method]} ·{" "}
                {r.error ?? t("장면별 상세", "Trial details")}
              </summary>
              {r.cases?.map((c) => (
                <div key={c.case}>
                  {c.case} · {c.reason} · {num(c.elapsedTicks / 10)}s ·{" "}
                  {c.distanceMeters}m · {t("재계획", "replans")} {c.replans} ·{" "}
                  {t("안전 거부", "denied")} {c.safetyDenials} · p50/95/99{" "}
                  {["50", "95", "99"].map((p) => c.decisionUs[p]).join("/")} µs
                </div>
              ))}
            </details>
          ))}
        </>
      )}
      <div className="mx-cards">
        {plot(
          "DEV · CAPA",
          gens.map((g) => ({ name: "G" + g.generation, value: g.capa })),
        )}
        {plot(
          t("DEV 전원 완료율 (%)", "DEV success (%)"),
          gens.map((g) => ({
            name: "G" + g.generation + (g.accepted ? " ✓" : ""),
            value: g.cases ? (g.successes * 100) / g.cases : null,
          })),
        )}
        {plot(
          t("충돌", "Collisions"),
          results.map((r) => ({
            name: methods[r.method],
            value: r.collisions,
          })),
        )}
        {plot(
          t("작업 0건 로봇", "Zero jobs"),
          results.map((r) => ({ name: methods[r.method], value: r.starved })),
        )}
        {plot(
          "CAPA · jobs/h",
          results.map((r) => ({ name: methods[r.method], value: r.capa })),
        )}
        {plot(
          t("지원 요청", "Assistance"),
          results.map((r) => ({ name: methods[r.method], value: r.support })),
        )}
        {plot(
          t("제어 시간 (ms)", "Control (ms)"),
          results.map((r) => ({
            name: methods[r.method],
            value: r.controllerMs,
          })),
        )}
        {plot(
          t(
            "대수별 CAPA · 동일 시드 및 시간",
            "CAPA by fleet · same seed and duration",
          ),
          trend,
        )}
      </div>
    </>
  );
}
