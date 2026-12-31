import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { LocalMapState } from "../../contracts/local-map-control.generated.ts";
import {
  setLiveMapAvailable,
  setMapGeneration,
} from "../../services/maps/mapGeneration.ts";
import { defaultApiClient, ProblemError } from "../../services/api/client.ts";
import { resetRobotMotionCache } from "../../contracts/fixtures/stressFleet.ts";
import { useAppConfig } from "./ThemeLanguageContext.tsx";

type CatalogVersion = {
  name: string;
  revision: number;
  digest: string;
  hasReturnBerths?: boolean;
};
type Selection = {
  mapId: string;
  generation: number;
  version?: CatalogVersion;
  requestId: string;
};
const Context = createContext<{
  state: LocalMapState | null;
  available: boolean;
  activate: (mapId: string, version?: CatalogVersion) => Promise<void>;
}>({ state: null, available: false, activate: async () => {} });
export const useLiveMapControl = () => useContext(Context);

export function LiveMapControl({ children }: { children: React.ReactNode }) {
  const { language } = useAppConfig();
  const [state, setState] = useState<LocalMapState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [activationError, setActivationError] = useState("");
  const controlSeen = useRef(false);

  useEffect(() => {
    setLiveMapAvailable(false);
    if (pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await defaultApiClient.fetchLocalMaps();
        if (stopped) return;
        // A missing endpoint can only indicate a legacy server on first use.
        if (!next && controlSeen.current)
          throw new Error("LOCAL_MAP_UNAVAILABLE");
        if (next) controlSeen.current = true;
        setLiveMapAvailable(!next || next.phase === "ACTIVE");
        setMapGeneration(next?.generation ?? null);
        setState(next);
        setLoaded(true);
        setError(null);
      } catch (err) {
        if (!stopped) {
          setLiveMapAvailable(false);
          setLoaded(true);
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!stopped) timer = setTimeout(() => void poll(), 1000);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pending]);

  const cancelSelection = () => {
    setSelection(null);
    requestAnimationFrame(() =>
      document.getElementById("map-preset-select")?.focus(),
    );
  };
  const recoveringEdges =
    state?.phase === "FAILED" && state.error?.startsWith("EDGE_UPDATE:");
  const resumingOrders =
    state?.phase === "FAILED" && state.error?.startsWith("ACTIVE_ORDERS");
  const resumeLabel = language === "ko" ? "기존 맵 재개" : "Resume current map";
  const resumeDescription =
    language === "ko"
      ? "전환 중 작업이 접수돼 맵 변경을 중단했습니다. 기존 맵에서 작업과 로봇 상태를 유지한 채 운영을 재개합니다."
      : "A new order blocked the switch. Resume the current map with its orders and robot state preserved.";
  const phaseLabel = state
    ? {
        ACTIVE: language === "ko" ? "연결 확인 중" : "Checking connection",
        STOPPING:
          language === "ko" ? "기존 맵 정지 중" : "Stopping current map",
        RESETTING:
          language === "ko" ? "작업 상태 초기화 중" : "Resetting work state",
        PREPARING:
          language === "ko" ? "새 맵 준비 중" : "Preparing selected map",
        FAILED: language === "ko" ? "맵 전환 실패" : "Map switch failed",
      }[state.phase]
    : null;
  const activate = async (mapId: string, version?: CatalogVersion) => {
    if (
      !version &&
      state?.phase === "FAILED" &&
      state.targetRevision &&
      state.targetMapId === mapId
    ) {
      const item = state.maps.find(
        (m) => m.mapId === mapId && m.revision === state.targetRevision,
      );
      if (!item?.name || !item.digest || !item.revision || !item.catalogId)
        return;
      mapId = item.catalogId;
      version = {
        name: item.name,
        revision: item.revision,
        digest: item.digest,
      };
    }
    if (
      !state ||
      pending ||
      (error && state.phase === "ACTIVE") ||
      (state.phase === "ACTIVE" &&
        state.activeMapId === mapId &&
        state.activeRevision === version?.revision)
    )
      return;
    setActivationError("");
    setSelection({
      mapId,
      version,
      generation: state.generation,
      requestId: crypto.randomUUID(),
    });
  };
  const submitActivation = async () => {
    if (!state || !selection || pending) return;
    const { mapId, version, generation, requestId } = selection;
    if (generation !== state.generation) {
      cancelSelection();
      return;
    }
    setSelection(null);
    setPending(true);
    setLiveMapAvailable(false);
    try {
      const next = version
        ? await defaultApiClient.activateCatalogMap({
            contractVersion: "1.0.0",
            requestId,
            mapId,
            generation,
            revision: version.revision,
            digest: version.digest,
            approve: "ACTIVATE_VERSION",
          })
        : await defaultApiClient.activateLocalMap(mapId, generation, requestId);
      setState(next);
      setMapGeneration(next.generation);
      setLiveMapAvailable(next.phase === "ACTIVE");
      setError(null);
      resetRobotMotionCache();
    } catch (err) {
      if (err instanceof ProblemError && err.problem.code === "ACTIVE_ORDERS") {
        setActivationError(
          language === "ko"
            ? "진행 중인 작업이 있습니다. 작업을 완료하거나 취소한 후 맵을 변경하세요."
            : "Complete or cancel active orders before switching maps.",
        );
      } else {
        setActivationError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setPending(false);
    }
  };
  const active = loaded && !pending && (!state || state.phase === "ACTIVE");
  return (
    <Context.Provider value={{ state, available: active && !error, activate }}>
      {activationError && (
        <div className="bg-amber-100 text-amber-900 p-2" role="alert">
          {activationError}{" "}
          <button onClick={() => setActivationError("")}>×</button>
        </div>
      )}
      {error && active && (
        <div
          role="alert"
          className="border-b border-amber-500 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100"
        >
          {language === "ko"
            ? "서버 연결을 확인할 수 없어 Live 조작을 중지했습니다. Fixture 모드는 계속 사용할 수 있습니다. 연결을 자동으로 다시 확인합니다."
            : "Live controls are paused while the server connection is unavailable. Fixture mode remains available. The connection will be checked again automatically."}
        </div>
      )}
      {active ? (
        <React.Fragment key={state?.generation ?? "legacy"}>
          <div
            aria-hidden={selection ? true : undefined}
            style={selection ? { pointerEvents: "none" } : undefined}
          >
            {children}
          </div>
        </React.Fragment>
      ) : (
        <div
          className="min-h-screen flex flex-col items-center justify-center gap-4 bg-white dark:bg-black text-black dark:text-white"
          role="status"
          aria-live="polite"
        >
          <p>
            {state?.phase === "FAILED"
              ? phaseLabel
              : language === "ko"
                ? "맵을 준비하고 있습니다"
                : "Preparing map"}
          </p>
          <p>
            {error ||
              (resumingOrders ? resumeDescription : state?.error) ||
              phaseLabel ||
              (language === "ko" ? "서버 연결 중" : "Connecting")}
          </p>
          {(error || state?.phase === "FAILED") && state && (
            <button
              className="rounded-lg border px-4 py-2"
              onClick={() => void activate(state.targetMapId)}
            >
              {resumingOrders
                ? resumeLabel
                : language === "ko"
                  ? "다시 시도"
                  : "Retry"}
            </button>
          )}
        </div>
      )}
      {selection && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="map-confirm-title"
            aria-describedby="map-confirm-description"
            className="max-w-lg rounded-2xl bg-white p-6 shadow-xl dark:bg-[#1C1C1E] text-[#1D1D1F] dark:text-white"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                cancelSelection();
              }
              if (event.key === "Tab") {
                const buttons =
                  event.currentTarget.querySelectorAll<HTMLButtonElement>(
                    "button",
                  );
                if (event.shiftKey && document.activeElement === buttons[0]) {
                  event.preventDefault();
                  buttons[buttons.length - 1].focus();
                } else if (
                  !event.shiftKey &&
                  document.activeElement === buttons[buttons.length - 1]
                ) {
                  event.preventDefault();
                  buttons[0].focus();
                }
              }
            }}
          >
            <h2 id="map-confirm-title" className="text-lg font-semibold">
              {resumingOrders
                ? resumeLabel
                : selection.version && !recoveringEdges
                  ? language === "ko"
                    ? "운영 반영 승인"
                    : "Approve live activation"
                  : recoveringEdges
                    ? language === "ko"
                      ? "이전 통행 규칙 복구"
                      : "Restore previous routing"
                    : language === "ko"
                      ? "맵 변경 및 작업 초기화"
                      : "Change map and reset work"}
            </h2>
            {selection.version && (
              <div className="my-3 break-words">
                <strong>
                  {selection.version.name} · v{selection.version.revision}
                </strong>
                <div className="font-mono text-xs">
                  {selection.version.digest.slice(0, 16)}
                </div>
              </div>
            )}
            <p id="map-confirm-description" className="mt-3">
              {resumingOrders
                ? resumeDescription
                : recoveringEdges
                  ? language === "ko"
                    ? "작업 이력을 유지하고 기존 규칙으로 재시작합니다."
                    : "Restart with the last confirmed rules and preserve order history."
                  : selection.version
                    ? language === "ko"
                      ? "이 버전의 설비와 마지막으로 승인한 통행 규칙을 운영에 적용합니다. 처음에는 로봇 1대로 시작합니다. 다시 적용하면 해당 버전의 작업 이력·예약·적재 상태가 초기화되고 등록 로봇은 시작 위치로 돌아갑니다. 실험 로봇과 작업은 가져오지 않습니다."
                      : "Apply the layout and last approved routing rules. The first launch starts one robot. Relaunch clears this version’s jobs, history, reservations and cargo and restores registered robots to their starts. Experiment robots and jobs are excluded."
                    : language === "ko"
                      ? "선택한 맵의 오더·작업 이력·예약·적재·실행 상태를 삭제합니다. 등록 로봇은 보존하고 시작 위치·초기 배터리로 되돌립니다."
                      : "Delete the selected map's orders, history, reservations, cargo and execution state. Registered robots are preserved and return to starting positions with initial battery."}
            </p>
            {selection.version?.hasReturnBerths === false && (
              <p
                className="mt-3 text-amber-800 dark:text-amber-300"
                role="alert"
              >
                {language === "ko"
                  ? "이 맵에는 복귀 버퍼가 없습니다. 하차(PLACE)가 포함된 작업은 버퍼를 예약할 수 없어 대기 상태로 남습니다."
                  : "This map has no return berths. Tasks with a PLACE step stay queued because they cannot reserve a berth."}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                autoFocus
                className="rounded-lg border px-4 py-2"
                onClick={cancelSelection}
              >
                {language === "ko" ? "취소" : "Cancel"}
              </button>
              <button
                className="rounded-lg bg-[#0071E3] px-4 py-2 text-white"
                disabled={pending || selection.generation !== state?.generation}
                onClick={() => void submitActivation()}
              >
                {resumingOrders
                  ? resumeLabel
                  : recoveringEdges
                    ? language === "ko"
                      ? "복구"
                      : "Restore"
                    : selection.version
                      ? language === "ko"
                        ? "승인하고 운영 시작"
                        : "Approve and start"
                      : language === "ko"
                        ? "초기화하고 맵 변경"
                        : "Reset and change map"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Context.Provider>
  );
}
