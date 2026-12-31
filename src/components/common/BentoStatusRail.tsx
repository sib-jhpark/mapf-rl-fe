import React, { useMemo } from "react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { LiveEdges } from "../map/LiveEdges.tsx";
import { useLiveMapControl } from "../../app/providers/LiveMapControl.tsx";
import {
  useOperations,
  type FleetScale,
} from "../../app/providers/OperationsContext.tsx";
import {
  Bot,
  Play,
  Pause,
  WifiOff,
  Clock,
  Gauge,
  Map,
  ChevronDown,
} from "lucide-react";
import { formatLocaleTime, formatUtcIso } from "../../utils/time/time.ts";

export const BentoStatusRail: React.FC = () => {
  const { t, language } = useAppConfig();
  const {
    snapshot,
    fleetScale,
    setFleetScale,
    isSimulatingMotion,
    setIsSimulatingMotion,
    diagnostics,
    transportMode,
  } = useOperations();

  const robots = useMemo(() => snapshot?.robots || [], [snapshot?.robots]);

  const { totalFleet, executingCount, heldOrIdleCount, disconnectedCount } =
    useMemo(() => {
      let executing = 0;
      let heldOrIdle = 0;
      let disconnected = 0;

      for (let i = 0; i < robots.length; i++) {
        const r = robots[i];
        if (r.connectivity === "DISCONNECTED") {
          disconnected++;
        }
        if (r.operationalState === "EXECUTING") {
          executing++;
        } else if (
          r.operationalState === "IDLE" ||
          r.operationalState === "HELD" ||
          r.operationalState === "CHARGING"
        ) {
          heldOrIdle++;
        }
      }

      return {
        totalFleet: robots.length,
        executingCount: executing,
        heldOrIdleCount: heldOrIdle,
        disconnectedCount: disconnected,
      };
    }, [robots]);

  const freshness = snapshot?.freshness || "DISCONNECTED";
  const snapshotAt = snapshot?.snapshotAt;
  const eventSequence = snapshot?.cursor?.eventSequence ?? 0;

  const efficiencyPct =
    totalFleet > 0 ? Math.round((executingCount / totalFleet) * 100) : 0;
  const connectivityPct =
    totalFleet > 0
      ? Math.round(((totalFleet - disconnectedCount) / totalFleet) * 100)
      : 100;

  const mapPresets: {
    id: string;
    scale: FleetScale;
    labelKo: string;
    labelEn: string;
    desc: string;
  }[] = [
    {
      id: "standard-4",
      scale: 4,
      labelKo: "표준 맵 (32×20)",
      labelEn: "Standard (32×20)",
      desc: "Standard 32x20 Grid",
    },
    {
      id: "mega-100",
      scale: 100,
      labelKo: "메가 맵 (66×40)",
      labelEn: "Mega (66×40)",
      desc: "Mega Warehouse 66x40 Grid",
    },
  ];

  const liveMapLabel = snapshot?.map
    ? `${snapshot.map.widthCells}×${snapshot.map.heightCells}`
    : language === "ko"
      ? "맵 로딩 중"
      : "Loading map";
  const {
    state: liveMapState,
    available: liveMapAvailable,
    activate: activateLiveMap,
  } = useLiveMapControl();
  const liveMapHint =
    language === "ko"
      ? "로봇 등록은 보존하고 선택한 맵의 작업 상태를 초기화합니다. 한 번에 하나의 맵만 실행합니다."
      : "Preserve registered robots and reset the selected map's work state. Only one map runs at a time.";
  const liveTargets = (liveMapState?.maps ?? []).map((map) => ({
    ...map,
    labelKo:
      map.mapType === "catalog"
        ? map.name + " · v" + map.revision
        : map.mapType === "mega"
          ? "메가 맵"
          : "표준 맵 (32×20)",
    labelEn:
      map.mapType === "catalog"
        ? map.name + " · v" + map.revision
        : map.mapType === "mega"
          ? "Mega"
          : "Standard (32×20)",
  }));
  const currentLiveMapId = snapshot?.map?.mapId ?? "";
  const currentLiveTarget = liveTargets.find(
    (target) => target.mapId === currentLiveMapId,
  );

  return (
    <div className="space-y-2.5 relative z-30">
      {/* Fleet Stress Test & Stream Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/80 dark:bg-[#1C1C1E]/80 border border-black/[0.05] dark:border-white/[0.08] backdrop-blur-md text-xs relative z-30">
        <details className="order-last w-full">
          <summary className="cursor-pointer text-[var(--apple-text-secondary)]">
            <Gauge className="inline-block w-3.5 h-3.5 mx-1" />
            {language === "ko" ? "스트림 진단" : "Stream diagnostics"}
          </summary>
          {/* Realtime Stream Diagnostics Pills */}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#86868B]">
            <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5">
              Dup:{" "}
              <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                {diagnostics.duplicateCount}
              </strong>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5">
              Stale:{" "}
              <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                {diagnostics.staleCount}
              </strong>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5">
              Gaps:{" "}
              <strong
                className={
                  diagnostics.gapCount > 0
                    ? "text-[#FF3B30] dark:text-[#FF453A]"
                    : "text-[#1D1D1F] dark:text-[#F5F5F7]"
                }
              >
                {diagnostics.gapCount}
              </strong>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5">
              Coalesced:{" "}
              <strong className="text-[#0071E3] dark:text-[#2997FF]">
                {diagnostics.coalescedCount}
              </strong>
            </span>
          </div>
        </details>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {/* Live selection opens an isolated Core-owned map environment. */}
          <div
            className="relative flex min-w-0 max-w-full items-center"
            title={transportMode === "FIXTURE_STREAM" ? undefined : liveMapHint}
          >
            <label htmlFor="map-preset-select" className="sr-only">
              {transportMode === "FIXTURE_STREAM"
                ? language === "ko"
                  ? "맵 프리셋 선택"
                  : "Select Map Preset"
                : language === "ko"
                  ? "현재 서버 맵"
                  : "Current server map"}
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F2F4F6] dark:bg-[#252528] border border-black/[0.04] dark:border-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7] text-[11px] font-medium hover:border-black/10 dark:hover:border-white/15 transition-all">
              <Map
                className={`w-3.5 h-3.5 shrink-0 ${
                  transportMode === "LIVE_WEBSOCKET"
                    ? "text-[#34C759]"
                    : "text-[#0071E3] dark:text-[#2997FF]"
                }`}
              />
              {transportMode === "FIXTURE_STREAM" ? (
                <>
                  <select
                    id="map-preset-select"
                    aria-label={
                      language === "ko" ? "맵 프리셋 선택" : "Select Map Preset"
                    }
                    value={fleetScale}
                    onChange={(e) =>
                      setFleetScale(Number(e.target.value) as FleetScale)
                    }
                    className="appearance-none bg-transparent outline-none cursor-pointer font-medium text-[11px] pr-1"
                  >
                    {mapPresets.map((preset) => (
                      <option
                        key={preset.id}
                        value={preset.scale}
                        className="bg-white dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        {language === "ko" ? preset.labelKo : preset.labelEn}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3 h-3 text-[#86868B] pointer-events-none shrink-0" />
                </>
              ) : (
                <>
                  <select
                    id="map-preset-select"
                    value={currentLiveMapId}
                    disabled={
                      !liveMapAvailable ||
                      !snapshot?.map ||
                      liveTargets.length === 0
                    }
                    onChange={(event) => {
                      const target = liveTargets.find(
                        (item) => item.mapId === event.target.value,
                      );
                      if (target && target.mapId !== currentLiveMapId) {
                        void activateLiveMap(target.mapId);
                      }
                    }}
                    aria-describedby="live-map-selection-hint"
                    className="appearance-none bg-transparent outline-none cursor-pointer font-medium text-[11px] pr-1 text-inherit"
                  >
                    {!currentLiveTarget && (
                      <option value={currentLiveMapId}>{liveMapLabel}</option>
                    )}
                    {liveTargets.map((target) => (
                      <option
                        key={target.mapId}
                        value={target.mapId}
                        className="bg-white dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        {language === "ko" ? target.labelKo : target.labelEn}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3 h-3 text-[#86868B] pointer-events-none shrink-0" />
                  {liveMapState && liveMapAvailable && (
                    <LiveEdges
                      ko={language === "ko"}
                      mapId={liveMapState.activeMapId}
                      generation={liveMapState.generation}
                    />
                  )}
                  <span id="live-map-selection-hint" className="sr-only">
                    {liveMapHint}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Stream Rate & Motion Toggle */}
          <button
            onClick={() => setIsSimulatingMotion(!isSimulatingMotion)}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
              isSimulatingMotion
                ? "bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30 font-bold animate-pulse"
                : "bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/15 text-[#1D1D1F] dark:text-[#F5F5F7]"
            }`}
          >
            {isSimulatingMotion ? (
              <>
                <Pause className="w-3 h-3 fill-current" />
                <span>
                  {transportMode === "LIVE_WEBSOCKET"
                    ? "Streaming (5Hz)"
                    : "Streaming (10Hz)"}
                </span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Resume Stream</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 5-Card Bento Status Overview */}
      <section
        aria-label="Fleet and System Status Overview"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,215px),1fr))] gap-2"
      >
        {/* Card 1: Total Fleet */}
        <div className="apple-card px-4 py-3 sm:px-4.5 sm:py-3.5 flex flex-col justify-between group select-none relative hover:border-black/10 dark:hover:border-white/15 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-[#0071E3]/10 dark:bg-[#2997FF]/15 flex items-center justify-center text-[#0071E3] dark:text-[#2997FF] shrink-0">
                <Bot className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#86868B] dark:text-[#86868B] truncate tracking-tight">
                {t("bentoFleetTotal")}
              </span>
            </div>
            <span className="text-[10px] sm:text-[11px] font-mono font-medium text-[#86868B] dark:text-[#A1A1A6] shrink-0">
              Active Fleet
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mt-2">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-xl sm:text-2xl font-bold font-mono text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight tabular-nums">
                {totalFleet}
              </span>
              <span className="text-xs font-medium text-[#86868B] dark:text-[#A1A1A6]">
                units
              </span>
            </div>
            <span className="text-[11px] font-mono font-semibold text-[#0071E3] dark:text-[#2997FF]">
              {fleetScale > 4 ? "High-Scale" : "100% Online"}
            </span>
          </div>
        </div>

        {/* Card 2: Executing */}
        <div className="apple-card px-4 py-3 sm:px-4.5 sm:py-3.5 flex flex-col justify-between group select-none relative hover:border-black/10 dark:hover:border-white/15 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-[#34C759]/10 dark:bg-[#30D158]/15 flex items-center justify-center text-[#34C759] dark:text-[#30D158] shrink-0">
                <Play className="w-3 h-3 fill-current" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#86868B] dark:text-[#86868B] truncate tracking-tight">
                {t("bentoExecuting")}
              </span>
            </div>
            <span className="text-[11px] font-mono font-semibold text-[#34C759] dark:text-[#30D158] shrink-0">
              {efficiencyPct}%
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mt-2">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-xl sm:text-2xl font-bold font-mono text-[#34C759] dark:text-[#30D158] tracking-tight tabular-nums">
                {executingCount}
              </span>
              <span className="text-xs font-medium text-[#86868B] dark:text-[#A1A1A6]">
                in transit
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#86868B] dark:text-[#A1A1A6]">
              active
            </span>
          </div>
        </div>

        {/* Card 3: Held / Idle */}
        <div className="apple-card px-4 py-3 sm:px-4.5 sm:py-3.5 flex flex-col justify-between group select-none relative hover:border-black/10 dark:hover:border-white/15 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-[#FF9500]/10 dark:bg-[#FF9F0A]/15 flex items-center justify-center text-[#FF9500] dark:text-[#FF9F0A] shrink-0">
                <Pause className="w-3 h-3 fill-current" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#86868B] dark:text-[#86868B] truncate tracking-tight">
                {t("bentoHeldOrIdle")}
              </span>
            </div>
            <span className="text-[11px] font-mono font-semibold text-[#FF9500] dark:text-[#FF9F0A] shrink-0">
              {totalFleet > 0
                ? `${Math.round((heldOrIdleCount / totalFleet) * 100)}%`
                : "0%"}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mt-2">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-xl sm:text-2xl font-bold font-mono text-[#FF9500] dark:text-[#FF9F0A] tracking-tight tabular-nums">
                {heldOrIdleCount}
              </span>
              <span className="text-xs font-medium text-[#86868B] dark:text-[#A1A1A6]">
                standby
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#86868B] dark:text-[#A1A1A6]">
              buffer
            </span>
          </div>
        </div>

        {/* Card 4: Disconnected */}
        <div className="apple-card px-4 py-3 sm:px-4.5 sm:py-3.5 flex flex-col justify-between group select-none relative hover:border-black/10 dark:hover:border-white/15 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                  disconnectedCount > 0
                    ? "bg-[#FF3B30]/10 dark:bg-[#FF453A]/20 text-[#FF3B30] dark:text-[#FF453A]"
                    : "bg-black/5 dark:bg-white/10 text-[#86868B]"
                }`}
              >
                <WifiOff className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#86868B] dark:text-[#86868B] truncate tracking-tight">
                {t("bentoDisconnected")}
              </span>
            </div>
            <span
              className={`text-[11px] font-mono font-semibold shrink-0 ${
                disconnectedCount > 0
                  ? "text-[#FF3B30] dark:text-[#FF453A]"
                  : "text-[#34C759] dark:text-[#30D158]"
              }`}
            >
              {connectivityPct}% Link
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 mt-2">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span
                className={`text-xl sm:text-2xl font-bold font-mono tracking-tight tabular-nums ${
                  disconnectedCount > 0
                    ? "text-[#FF3B30] dark:text-[#FF453A]"
                    : "text-[#1D1D1F] dark:text-[#F5F5F7]"
                }`}
              >
                {disconnectedCount}
              </span>
              <span className="text-xs font-medium text-[#86868B] dark:text-[#A1A1A6]">
                offline
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#86868B] dark:text-[#A1A1A6]">
              {disconnectedCount > 0 ? "attention" : "nominal"}
            </span>
          </div>
        </div>

        {/* Card 5: Snapshot Freshness & Seq */}
        <div className="apple-card px-4 py-3 sm:px-4.5 sm:py-3.5 flex flex-col justify-between group select-none relative hover:border-black/10 dark:hover:border-white/15 transition-all">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-[#0071E3]/10 dark:bg-[#2997FF]/15 flex items-center justify-center text-[#0071E3] dark:text-[#2997FF] shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#86868B] dark:text-[#86868B] truncate tracking-tight">
                {t("bentoFreshness")}
              </span>
            </div>
            <span className="text-[11px] font-mono font-semibold text-[#0071E3] dark:text-[#2997FF] shrink-0">
              #{eventSequence}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 mt-2">
            <span
              className="text-xs sm:text-sm font-bold font-mono text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight tabular-nums truncate"
              title={`UTC: ${snapshotAt ? formatUtcIso(snapshotAt) : "-"}`}
            >
              {snapshotAt
                ? formatLocaleTime(
                    snapshotAt,
                    language === "ko" ? "ko-KR" : "en-US",
                  )
                : "-"}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  freshness === "CURRENT"
                    ? "bg-[#34C759] dark:bg-[#30D158] animate-pulse"
                    : freshness === "STALE"
                      ? "bg-[#FF9500] dark:bg-[#FF9F0A]"
                      : freshness === "RECONCILING"
                        ? "bg-[#0071E3] dark:bg-[#2997FF] animate-pulse"
                        : "bg-[#FF3B30] dark:bg-[#FF453A]"
                }`}
              />
              <span className="text-[10px] font-medium text-[#86868B] dark:text-[#A1A1A6]">
                {freshness.toLowerCase()}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
