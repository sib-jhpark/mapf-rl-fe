import { MapActions, type MapDialog } from "../components/map/MapActions.tsx";
import { StreamStatus } from "../components/common/StreamStatus.tsx";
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
  fleetSlots,
  methods,
  fleetLabel,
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
type ReplayItem = Recording | { runId: string; generation: number };
const recordingKey = (item: ReplayItem) =>
  "generation" in item
    ? "policy/" + item.runId + "/" + item.generation
    : item.run.runId + "/" + item.id;

function recordingLabel(item: ReplayItem, ko: boolean) {
  if ("generation" in item) {
    if (!item.generation) return ko ? "초기 정책 · G0" : "Initial policy · G0";
    return (ko ? "학습 정책 · G" : "Training policy · G") + item.generation;
  }
  const { run, id } = item;
  return [
    new Date(run.createdAt).toLocaleString(),
    methods[id] ?? id,
    run.config.robots + " AMR",
    ...(run.config.fleet
      ? [fleetLabel(run.config.fleet, ko, run.config.motion)]
      : []),
  ].join(" · ");
}

function Recordings({ initial, ko }: { initial?: Recording; ko: boolean }) {
  const [list, setList] = useState<ReplayItem[]>([]);
  const [key, pick] = useState(initial ? recordingKey(initial) : "");
  const [data, show] = useState<{
    map: Saved;
    clip: Trajectory;
    maximum?: ReturnType<typeof experimentSpeedLimit>;
  }>();
  const [error, fail] = useState("");
  const [loaded, ready] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    Promise.allSettled([
      api.experiment<{ runs: Run[] }>("runs", undefined, c.signal),
      api.fetchTraining({
        signal: AbortSignal.any([c.signal, AbortSignal.timeout(5000)]),
      }),
    ]).then(([history, training]) => {
      if (c.signal.aborted) return;
      const items: ReplayItem[] =
        history.status === "fulfilled"
          ? history.value.runs.flatMap((run) =>
              (run.recordings ?? []).map((id) => ({ run, id })),
            )
          : [];
      const run = training.status === "fulfilled" ? training.value.run : null;
      const last = run?.progress?.replayGeneration;
      if (run && last != null) {
        for (let generation = last; generation >= 0; generation--)
          items.push({ runId: run.runId, generation });
      }
      if (!items.length) {
        if (history.status === "rejected") fail(String(history.reason));
        else if (training.status === "rejected") fail(String(training.reason));
      }
      setList(items);
      ready(true);
      if (
        items.length &&
        (!initial ||
          !items.some((r) => recordingKey(r) === recordingKey(initial)))
      )
        pick(recordingKey(items[0]));
    });
    return () => c.abort();
  }, [initial]);
  const found = list.find((r) => recordingKey(r) === key);
  useEffect(() => {
    if (!found || "generation" in found) return;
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
          maximum: experimentSpeedLimit(run.config, map),
          clip: adaptTrajectory(
            {
              ...raw,
              free: floor(map),
              robotModels: fleetSlots(map, run.config.fleet),
            },
            "continuous",
            true,
          ),
        });
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [found]);
  const selector = list.length > 0 && (
    <select
      className="max-w-[42vw] bg-transparent text-xs"
      aria-label={ko ? "재생 기록" : "Recording"}
      value={key}
      onChange={(e) => {
        show(undefined);
        fail("");
        pick(e.target.value);
      }}
    >
      {list.map((item) => (
        <option key={recordingKey(item)} value={recordingKey(item)}>
          {recordingLabel(item, ko)}
        </option>
      ))}
    </select>
  );
  if (found && "generation" in found)
    return (
      <MapViewport
        key={key}
        active={false}
        live={false}
        empty=""
        runId={found.runId}
        replayGeneration={found.generation}
        mapActions={selector}
        training={null}
      >
        {null}
      </MapViewport>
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
              ? "재생할 학습 세대나 실험 기록이 없습니다."
              : "No recorded training generations or experiments."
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
  const { snapshot, transportMode, dismissNodeConfirmation } = useOperations();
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
  const [catalog, showCatalog] = useState<MapDialog>();
  const [mounted, mount] = useState(mode === "experiment");
  useEffect(() => {
    if (mode === "experiment") mount(true);
    showCatalog(undefined);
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
      showCatalog(undefined);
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
        className="inline-flex items-center gap-1.5 whitespace-nowrap"
        disabled={
          pending || !available || snapshot?.map?.mapId !== state.activeMapId
        }
        title={
          ko
            ? "승인된 통행 규칙을 포함한 새 맵을 저장하고 실험에서 엽니다."
            : "Save a new map with approved routing rules and open it in experiments."
        }
        onClick={fromLive}
      >
        <FlaskConical size={16} />
        <span>
          {pending
            ? "…"
            : ko
              ? "운영 맵 복제 후 실험"
              : "Copy live map to experiment"}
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
          <StreamStatus />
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
              openMaps={() => showCatalog("select")}
              mapActions={
                <MapActions
                  blocked={pending}
                  edit={() => showCatalog("edit")}
                />
              }
            />
          )}
          {(mounted || catalog || mode === "experiment") && (
            <Experiments
              catalog={catalog}
              showCatalog={showCatalog}
              onExperiment={() => switchTo("experiment")}
              onOperations={() => {
                showCatalog(undefined);
                if (mode !== "operations") switchTo("operations");
              }}
              copyMap={copyMap}
              catalogError={error}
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
