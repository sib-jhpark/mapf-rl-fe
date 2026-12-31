import { useOperations } from "../../app/providers/OperationsContext.tsx";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";

export function StreamStatus() {
  const ko = useAppConfig().language === "ko";
  const {
    connectionState,
    transportMode,
    snapshot,
    diagnostics,
    isSimulatingMotion,
    setIsSimulatingMotion,
  } = useOperations();
  const fixture = transportMode === "FIXTURE_STREAM";
  const title = ko ? "스트림 진단" : "Stream diagnostics";
  const rows = [
    [ko ? "스냅샷" : "Snapshot", snapshot?.freshness ?? "—"],
    [ko ? "수신 시각" : "Snapshot time", snapshot?.snapshotAt ?? "—"],
    [
      ko ? "이벤트 순번" : "Event sequence",
      snapshot?.cursor?.eventSequence ?? "—",
    ],
    [ko ? "중복" : "Duplicates", diagnostics.duplicateCount],
    [ko ? "지연" : "Stale", diagnostics.staleCount],
    [ko ? "누락" : "Gaps", diagnostics.gapCount],
    [ko ? "병합" : "Coalesced", diagnostics.coalescedCount],
  ];
  return (
    <details
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary className="cursor-pointer" title={title}>
        {fixture ? "Fixture" : ko ? "운영" : "Live"} ·{" "}
        {fixture && !isSimulatingMotion
          ? ko
            ? "일시정지"
            : "Paused"
          : connectionState === "Current" && ko
            ? "연결됨"
            : connectionState}
      </summary>
      <div className="apple-card absolute right-0 top-full mt-2 w-64 max-w-[65vw] p-3 shadow-lg">
        <strong>{title}</strong>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-2 tabular-nums">
          {rows.map(([name, value]) => (
            <div className="contents" key={name}>
              <dt>{name}</dt>
              <dd className="text-right break-all">{value}</dd>
            </div>
          ))}
        </dl>
        {fixture && (
          <button
            className="mt-3 text-[var(--apple-blue)]"
            onClick={() => setIsSimulatingMotion(!isSimulatingMotion)}
          >
            {isSimulatingMotion
              ? ko
                ? "시연 일시정지"
                : "Pause demo"
              : ko
                ? "시연 재개"
                : "Resume demo"}
          </button>
        )}
      </div>
    </details>
  );
}
