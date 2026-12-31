import { MapActions, type MapCommand } from "../components/map/MapActions.tsx";
import { FlaskConical } from "lucide-react";
import { OverviewHost } from "../components/map/WorkspaceOverview.tsx";
import { useEffect, useState } from "react";
import { useOperations } from "../app/providers/OperationsContext.tsx";
import { useLiveMapControl } from "../app/providers/LiveMapControl.tsx";
import { useAppConfig } from "../app/providers/ThemeLanguageContext.tsx";
import { pagePaths, type NavTab } from "../app/navigation.ts";
import { OperationsPage } from "./OperationsPage.tsx";
import { Experiments } from "../components/training/Experiments.tsx";
import { MapViewport } from "../components/map/MapViewport.tsx";
import { OperationsAlarms } from "../components/common/OperationsAlarms.tsx";
import {
  checkGrid,
  experimentViews,
  floor,
  keyOf,
  type Saved,
} from "../components/training/experimentMap.ts";
import {
  experimentSpeedLimit,
  methods,
  type Run,
} from "../components/training/experimentRun.ts";
import {
  adaptTrajectory,
  type Trajectory,
} from "../contracts/adapters/localTraining.ts";
import { defaultApiClient as api } from "../services/api/client.ts";
import { generateUuidV4 } from "../utils/ids/ids.ts";

type Mode = "operations" | "experiment" | "replay";
type Recording = { run: Run; id: string };
const recordingKey = ({ run, id }: Recording) => run.runId + "/" + id;

function Recordings({ initial, ko }: { initial?: Recording; ko: boolean }) {
  const [list, setList] = useState<Recording[]>([]);
  const [key, pick] = useState(initial ? recordingKey(initial) : "");
  const [data, show] = useState<{
    map: Saved;
    clip: Trajectory;
    maximum?: number;
  }>();
  const [error, fail] = useState("");
  const [loaded, ready] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api
      .experiment<{ runs: Run[] }>("runs", undefined, c.signal)
      .then(({ runs }) => {
        if (c.signal.aborted) return;
        const items = runs.flatMap((run) =>
          (run.recordings ?? []).map((id) => ({ run, id })),
        );
        setList(items);
        ready(true);
        if (
          items.length &&
          (!initial ||
            !items.some((r) => recordingKey(r) === recordingKey(initial)))
        )
          pick(recordingKey(items[0]));
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [initial]);
  useEffect(() => {
    const found = list.find((r) => recordingKey(r) === key);
    if (!found) return;
    const c = new AbortController();
    const { run, id } = found;
    show(undefined);
    fail("");
    Promise.all([
      api.experiment<{ map: Saved }>(
        "maps/" + run.config.mapId + "/versions/" + run.config.revision,
        undefined,
        c.signal,
      ),
      api.experiment<Trajectory>(
        "runs/" + run.runId + "/replay/" + encodeURIComponent(id),
        undefined,
        c.signal,
      ),
    ])
      .then(([{ map }, raw]) => {
        if (c.signal.aborted) return;
        checkGrid(map);
        if (keyOf(map) !== keyOf(run.config))
          throw Error("Map revision mismatch");
        show({
          map,
          maximum: experimentSpeedLimit(run.config),
          clip: adaptTrajectory(
            { ...raw, free: floor(map) },
            "continuous",
            true,
          ),
        });
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [key, list]);
  const selector = list.length > 0 && (
    <select
      className="max-w-[42vw] bg-transparent text-xs"
      aria-label={ko ? "재생 기록" : "Recording"}
      value={key}
      onChange={(e) => pick(e.target.value)}
    >
      {list.map((item) => (
        <option key={recordingKey(item)} value={recordingKey(item)}>
          {new Date(item.run.createdAt).toLocaleString()} ·{" "}
          {methods[item.id] ?? item.id} · {item.run.config.robots} AMR
        </option>
      ))}
    </select>
  );
  return data ? (
    <MapViewport
      key={key}
      experiment={{
        name: data.map.name + " · v" + data.map.revision,
        status: ko ? "기록 재생" : "Recording",
        views: experimentViews(data.map),
        clip: data.clip,
        maximum: data.maximum,
      }}
      active={false}
      live={false}
      empty=""
      runId={key}
      replayGeneration={null}
      mapActions={selector}
      training={null}
    >
      {null}
    </MapViewport>
  ) : (
    <div className="m-auto p-6 text-sm">
      {selector}
      <p role="status">
        {error ||
          (loaded && !list.length
            ? ko
              ? "재생 가능한 실험 기록이 없습니다. 고속 모드를 끄고 비교를 실행하세요."
              : "No recordings. Run a comparison with Fast mode off."
            : ko
              ? "기록 불러오는 중…"
              : "Loading recording…")}
      </p>
    </div>
  );
}
export function MapWorkspace({
  tab,
  navigate,
}: {
  tab: NavTab;
  navigate: (t: NavTab) => void;
}) {
  const ko = useAppConfig().language === "ko";
  const { state, available } = useLiveMapControl();
  const { snapshot, connectionState, transportMode, dismissNodeConfirmation } =
    useOperations();
  const [command, setCommand] = useState<MapCommand>();
  const [initialMap, copy] = useState<Saved>();
  const [recording, setRecording] = useState<Recording>();
  const [pending, wait] = useState(false);
  const [error, fail] = useState("");
  const [query, setQuery] = useState(location.search);
  const mode: Mode =
    tab === "operations"
      ? "operations"
      : new URLSearchParams(query).get("mode") === "replay"
        ? "replay"
        : "experiment";
  const [catalog, showCatalog] = useState(false);
  const [mounted, mount] = useState(mode === "experiment");
  useEffect(() => {
    if (mode === "experiment") mount(true);
    showCatalog(false);
    if (mode !== "operations") dismissNodeConfirmation();
  }, [mode]);
  function switchTo(next: Mode) {
    const path = next === "operations" ? "operations" : "policies";
    const url = new URL(location.href);
    url.pathname = pagePaths[path];
    if (next === "replay") url.searchParams.set("mode", "replay");
    else url.searchParams.delete("mode");
    history.pushState(null, "", url);
    navigate(path);
    setQuery(url.search);
    fail("");
  }

  useEffect(() => {
    const onPop = () => setQuery(location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  async function fromLive() {
    if (!state || pending) return;
    wait(true);
    fail("");
    try {
      const active = await api.experiment<{ busy: boolean }>("active");
      if (active.busy)
        throw Error(
          ko
            ? "현재 실험이 종료되면 복사할 수 있습니다."
            : "Wait for the current run to finish.",
        );
      const { map } = await api.experiment<{ map: Saved }>("maps/from-live", {
        requestId: generateUuidV4(),
        mapId: state.activeMapId,
        generation: state.generation,
      });
      checkGrid(map);
      copy(map);
      switchTo("experiment");
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  const [overviewHost, setOverviewHost] = useState<HTMLDivElement | null>(null);
  const fixture = transportMode === "FIXTURE_STREAM";
  const copyMap =
    state && !fixture ? (
      <button
        disabled={
          pending || !available || snapshot?.map?.mapId !== state.activeMapId
        }
        onClick={fromLive}
      >
        <FlaskConical size={16} />
        <span>
          {pending
            ? "…"
            : ko
              ? "현재 운영 맵으로 실험"
              : "Experiment on live map"}
        </span>
      </button>
    ) : null;
  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="workspace-bar mx-row relative z-40 text-xs px-4 py-2 border-b border-black/10 dark:border-white/10">
        <div
          className="mx !border-none flex gap-1"
          role="group"
          aria-label={ko ? "지도 모드" : "Map mode"}
        >
          {(["operations", "experiment", "replay"] as const).map((m, i) => (
            <button
              key={m}
              disabled={pending}
              aria-pressed={mode === m}
              onClick={() => {
                if (m !== mode) switchTo(m);
              }}
            >
              {
                (ko
                  ? ["운영", "실험", "리플레이"]
                  : ["Live", "Experiment", "Replay"])[i]
              }
            </button>
          ))}
        </div>
        <div className="workspace-overview" ref={setOverviewHost} />
        {error && <span role="alert">{error}</span>}
        <div className="ml-auto flex items-center gap-2">
          <span>
            {fixture ? "Fixture" : ko ? "운영" : "Live"} · {connectionState}
          </span>
          <OperationsAlarms
            onIncident={() => {
              if (mode !== "operations") switchTo("operations");
            }}
          />
        </div>
      </div>
      <div
        className={
          "min-h-0 flex-1 " +
          (mode === "operations" ? "overflow-auto" : "relative")
        }
      >
        <OverviewHost.Provider value={overviewHost}>
          {mode === "operations" && (
            <OperationsPage
              openMaps={() => showCatalog(true)}
              mapActions={
                <MapActions
                  blocked={pending}
                  open={(action) => {
                    setCommand(action);
                    switchTo("experiment");
                  }}
                />
              }
              copyMap={copyMap}
            />
          )}
          {(mounted || catalog || mode === "experiment") && (
            <Experiments
              catalogOpen={catalog && mode === "operations"}
              closeCatalog={() => showCatalog(false)}
              onExperiment={() => switchTo("experiment")}
              onOperations={() => {
                showCatalog(false);
                if (mode !== "operations") switchTo("operations");
              }}
              copyMap={copyMap}
              catalogError={error}
              command={command}
              handled={() => setCommand(undefined)}
              initialMap={initialMap}
              visible={mode === "experiment"}
              onRecording={(run, id) => {
                setRecording({ run, id });
                switchTo("replay");
              }}
            />
          )}
          {mode === "replay" && <Recordings initial={recording} ko={ko} />}
        </OverviewHost.Provider>
      </div>
    </div>
  );
}
