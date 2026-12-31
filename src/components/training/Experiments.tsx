import { validMotion, experimentError } from "./experimentMotion.ts";
import { compatiblePhysics, experimentSpeedLimit } from "./experimentRun.ts";
import { OperationsAlarms } from "../common/OperationsAlarms.tsx";
import {
  MapActions,
  MapSelection,
  type MapDialog,
} from "../map/MapActions.tsx";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { defaultApiClient as api } from "../../services/api/client.ts";
import { generateUuidV4 as uuid } from "../../utils/ids/ids.ts";
import {
  isTrainingActive,
  validFrame,
  maxExperimentCells,
  type TrainingFrame,
  type TrainingProgress,
} from "../../contracts/adapters/localTraining.ts";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { MapViewport, type DemoSource } from "../map/MapViewport.tsx";
import {
  TrainingHeading,
  TrainingHint,
  TrainingMeter,
  TrainingCommand,
} from "./TrainingControls.tsx";
import { TrainingResults } from "./TrainingResults.tsx";
import { OfflineBaselines } from "./OfflineBaselines.tsx";
import { TrainingPanel } from "./TrainingPanel.tsx";
import { ExperimentEditor } from "./ExperimentEditor.tsx";
import { CapaBenchmark, CapaTable } from "./CapaBenchmark.tsx";
import { ExperimentResults } from "./ExperimentResults.tsx";
import { FleetFields } from "./FleetFields.tsx";
import { ExperimentFields } from "./ExperimentFields.tsx";
import {
  baselineIds,
  capaOrderLabel,
  finalPolicy,
  fleetDefaults,
  fleetTotal,
  type Settings,
  type Fleet,
  trainingSummary,
  type EpisodeBudget,
  defaultSettings,
  experimentStatus,
  methods,
  num,
  ticksPerSecond,
  inRange,
  limits,
  runConfig,
  settingsFrom,
  workloadFrom,
  reconcileActive,
  type Active,
  fleetLabel,
  type Run,
} from "./experimentRun.ts";
import {
  experimentViews,
  floor,
  keyOf,
  checkGrid,
  type Saved,
  type Preview,
} from "./experimentMap.ts";
import "./experiments.css";

export function Experiments({
  visible = true,
  catalog,
  showCatalog,
  onExperiment,
  onOperations,
  copyMap,
  catalogError,
  initialMap,
  onRecording,
}: {
  visible?: boolean;
  catalog?: MapDialog;
  showCatalog: (mode?: MapDialog) => void;
  onExperiment: () => void;
  onOperations: () => void;
  copyMap: ReactNode;
  catalogError: string;
  initialMap?: Saved;
  onRecording: (run: Run, id: string) => void;
}) {
  const ko = useAppConfig().language === "ko",
    t = (k: string, e: string) => (ko ? k : e);
  const [demoSource, setDemoSource] = useState<DemoSource>("fulfillment");
  const [maps, setMaps] = useState<Saved[]>([]),
    [active, setActive] = useState<Active>(),
    [history, setHistory] = useState<Run[]>([]);
  const [key, select] = useState(""),
    [open, expand] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  const [budget, setBudget] = useState<EpisodeBudget>();
  const [selectedSamples, setSamples] = useState<number>();
  const [capaMethods, setCapaMethods] = useState<string[]>([]);
  const [railPolicy, selectRailPolicy] = useState("");
  const [capaPolicy, setCapaPolicy] = useState("");
  function restoreRunOptions(c: Run["config"]) {
    setComposition(c.fleet ?? null);
    if (!c.capaSamples) return;
    setSamples(c.capaSamples);
    setCapaMethods(c.methods);
    setCapaPolicy(
      compatiblePhysics(c) && c.policyRun
        ? c.policyRun + "/" + c.generation
        : "",
    );
  }
  const [tab, show] = useState(0);
  const [base, setSettings] = useState<Settings>(defaultSettings);
  const [composition, setComposition] = useState<Fleet | null>();
  const [checked, check] = useState(baselineIds),
    [policy, pick] = useState("");
  const [runId, inspect] = useState(""),
    [detail, see] = useState<Run>();
  const [preview, places] = useState<Preview>(),
    [error, fail] = useState(""),
    [connection, offline] = useState(""),
    [pending, wait] = useState(false);
  const [filter, search] = useState(""),
    [revision, reload] = useState(0);
  const busy = !!active?.busy,
    run = active?.run;
  const current = maps.find((m) => keyOf(m) === key);
  const free = useMemo(() => (current ? floor(current) : []), [current]);
  const runs = history.filter((r) => keyOf(r.config) === key);
  const samples =
    selectedSamples ??
    runs.find(
      (r) =>
        r.status === "COMPLETED" &&
        r.config.capaSamples &&
        r.config.orderMode === "continuous-random-v1" &&
        compatiblePhysics(r.config),
    )?.config.capaSamples ??
    10;
  const latest = finalPolicy(runs);
  const selected =
    run?.runId === runId && keyOf(run.config) === key ? run : undefined;
  const view =
    detail?.runId === runId && keyOf(detail.config) === key
      ? detail
      : undefined;
  const progress = selected?.progress;
  const blocked = pending || busy || !active?.available || !!connection;
  const [initialTab, setInitialTab] = useState<"training" | "capa">();
  const fleet = useMemo(
    () =>
      current
        ? composition === undefined
          ? fleetDefaults(current)
          : (composition ?? undefined)
        : undefined,
    [current, composition],
  );
  const settings: Settings = fleet
    ? { ...base, robots: fleetTotal(fleet), fleet }
    : base;
  const { robots, maxGenerations: gens, seed, seconds } = settings;
  const canPreview =
    inRange(robots, limits.robots) && inRange(seed, limits.seed);
  const validTime = inRange(seconds, limits.seconds);
  function changeSettings(patch: Partial<Settings>) {
    const { fleet: next, ...other } = patch;
    if ("fleet" in patch) setComposition(next ?? null);
    setSettings({ ...base, ...other });
  }
  const demoMap = maps.find(
    (m) =>
      m.builtin &&
      m.name ===
        (demoSource === "fulfillment" ? "FC-100" : "Distribution Center"),
  );
  function choose(m?: Saved, initial?: "training" | "capa") {
    setInitialTab(initial);
    selectRailPolicy("");
    const switchingCommon =
      (!m && initial === "training" && current?.builtin) ||
      (!current && initialTab === "training" && m === demoMap);
    if (!switchingCommon) {
      setComposition(undefined);
      setSettings((prev) => ({
        ...prev,
        motion: undefined,
        manual: undefined,
      }));
    }
    select(m ? keyOf(m) : "");
    showCatalog();
    show(0);
    inspect("");
    pick("");
    setCapaPolicy("");
    fail("");
    places(undefined);
    expand(false);
  }
  useEffect(() => {
    if (initialMap) {
      setMaps((items) => [
        initialMap,
        ...items.filter((m) => keyOf(m) !== keyOf(initialMap)),
      ]);
      choose(initialMap);
      reload((v) => v + 1);
    }
  }, [initialMap]);
  useEffect(() => {
    if (!visible) {
      expand(false);
    }
  }, [visible]);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      api.experiment<{ maps: Saved[]; trainingEpisodes?: EpisodeBudget }>(
        "maps",
        undefined,
        c.signal,
      ),
      api.experiment<{ runs: Run[] }>("runs", undefined, c.signal),
    ])
      .then(([catalog, h]) => {
        if (c.signal.aborted) return;
        for (const m of catalog.maps) checkGrid(m);
        setBudget(catalog.trainingEpisodes);
        setMaps(catalog.maps);
        setHistory(h.runs);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [revision, catalog]);
  useEffect(() => {
    const c = new AbortController();
    let timer: number;
    let previous: Run | undefined;
    async function poll() {
      let interval = 2000;
      try {
        const a = await api.experiment<Active>(
          "active",
          undefined,
          AbortSignal.any([c.signal, AbortSignal.timeout(6000)]),
        );
        if (c.signal.aborted) return;
        if (a.busy && a.run) interval = document.hidden ? 2000 : 300;
        const changed = previous?.runId !== a.run?.runId;
        if (a.busy && a.run && changed) {
          selectRailPolicy(
            a.run.config.capaSamples && a.run.config.policyRun
              ? a.run.config.policyRun + "/" + a.run.config.generation
              : "",
          );
          setInitialTab(
            a.run.config.capaSamples
              ? "capa"
              : a.run.config.mode === "train"
                ? "training"
                : undefined,
          );
          select(keyOf(a.run.config));
          inspect(a.run.runId);
          setSettings(settingsFrom(a.run.config));
          restoreRunOptions(a.run.config);
          show(
            a.run.config.capaSamples
              ? 4
              : a.run.config.mode === "train"
                ? 0
                : 1,
          );
        }
        if (changed || previous?.status !== a.run?.status) reload((i) => i + 1);
        previous = a.run;
        setActive((previous) => reconcileActive(previous, a));
        offline("");
      } catch (e) {
        if (!c.signal.aborted) offline(String(e));
      }
      if (!c.signal.aborted) timer = window.setTimeout(poll, interval);
    }
    void poll();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (!runId) return;
    const c = new AbortController();
    let timer: number;
    async function read() {
      try {
        const data = await api.experiment<{ run: Run }>(
          "runs/" + runId + "/results",
          undefined,
          c.signal,
        );
        if (c.signal.aborted) return;
        see(data.run);
        if (isTrainingActive(data.run)) timer = window.setTimeout(read, 1500);
        else reload((i) => i + 1);
      } catch (e) {
        if (!c.signal.aborted) {
          fail(String(e));
          timer = window.setTimeout(read, 5000);
        }
      }
    }
    void read();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [runId]);
  useEffect(() => {
    places(undefined);
    if (!current || busy || !canPreview) return;
    const c = new AbortController();
    const timer = window.setTimeout(
      () =>
        api
          .experiment<Preview>(
            fleet ? "capa/preview" : "maps/validate",
            fleet
              ? {
                  requestId: uuid(),
                  mapId: current.mapId,
                  revision: current.revision,
                  seed,
                  fleet,
                }
              : {
                  requestId: uuid(),
                  name: current.name,
                  rows: current.rows,
                  edges: current.edges,
                  robots,
                  seed,
                },
            c.signal,
          )
          .then((v) => {
            if (!c.signal.aborted) {
              places(v);
              fail("");
            }
          })
          .catch((e) => {
            if (!c.signal.aborted) fail(String(e));
          }),
      240,
    );
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [current, robots, seed, busy, canPreview, fleet]);
  const frame = useMemo(() => {
    if (!current) return null;
    if (progress?.frame && busy) {
      const f = { ...progress.frame, free };
      return validFrame(f, maxExperimentCells) ? f : null;
    }
    if (!preview || busy || !validTime) return null;
    const f: TrainingFrame = {
      scene: current.name,
      kind: "continuous",
      free,
      tick: 0,
      limit: seconds * ticksPerSecond,
      robots: preview.starts.map(([x, y], i) => ({
        x,
        y,
        heading: preview.headings[i],
        robotModel: preview.robotModels?.[i],
        goal: preview.goals[i],
        held: false,
        jobs: 0,
      })),
    };
    return validFrame(f, maxExperimentCells) ? f : null;
  }, [busy, current, free, preview, progress, seconds, validTime]);
  // Settings and results can change without a new sample for the viewport.
  const mapProgress = useMemo<TrainingProgress>(
    () => ({
      stage: "EVALUATE",
      caseIndex: progress?.caseIndex ?? 0,
      caseTotal: progress?.caseTotal ?? 0,
      seq: progress?.seq ?? 0,
      updatedAt: new Date().toISOString(),
      generation: progress?.generation ?? 0,
      parentGeneration: 0,
      results: [],
      frame,
    }),
    [frame, progress],
  );
  async function launch(
    mode: "train" | "compare",
    list: string[],
    benchmark?: { policy: string; force: boolean },
  ) {
    if (!current || !preview || (mode === "train" ? trainDisabled : disabled))
      return;
    const config = runConfig(
      current,
      settings,
      mode,
      list,
      benchmark?.policy ?? policy,
    );
    if (benchmark) {
      config.capaSamples = samples;
      config.remeasure = benchmark.force;
    }
    const prompt = [
      `${current.name} v${current.revision} · ${robots} AMR`,
      mode === "train"
        ? trainingSummary(config, ko)
        : `${seconds} s · seed ${seed}`,
      fleet && fleetLabel(fleet, ko, settings.motion),
      mode === "train"
        ? "MBRL"
        : config.generation
          ? `MBRL G${config.generation}`
          : "",
      benchmark &&
        t("CAPA · 연속 랜덤 × ", "CAPA · Continuous random × ") +
          samples +
          (benchmark.force
            ? t(" 재측정", " fresh")
            : t(" · 저장값이 있으면 재사용", " · reuse if available")),
      config.methods.map((m) => methods[m]).join(", "),
      t("자동 보충 · 시작 ", "Auto starts ") +
        preview.addedStarts +
        t(" · 작업 ", " · jobs ") +
        preview.addedGoals,
      t("실행할까요?", "Start?"),
    ]
      .filter(Boolean)
      .join("\n");
    if (!window.confirm(prompt)) return;
    wait(true);
    fail("");
    try {
      const data = await api.experiment<{ run: Run }>("runs", {
        requestId: uuid(),
        ...config,
      });
      setActive({ available: true, busy: true, run: data.run });
      if (benchmark) {
        setInitialTab("capa");
        selectRailPolicy(benchmark.policy);
      } else if (mode === "train") {
        setInitialTab("training");
        selectRailPolicy("");
      }
      if (!benchmark) expand(false);
      inspect(data.run.runId);
      show(benchmark ? 4 : mode === "train" ? 0 : 1);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function stop() {
    if (
      !run ||
      !window.confirm(
        t("진행 중인 실험을 중단할까요?", "Stop this experiment?"),
      )
    )
      return;
    try {
      await api.experiment("runs/" + run.runId + "/stop", {
        requestId: uuid(),
      });
    } catch (e) {
      fail(String(e));
    }
  }
  function play(id: string) {
    if (view) {
      expand(false);
      onRecording(view, id);
    }
  }
  const name = current
    ? current.name + " · v" + current.revision
    : t("기존 시연 / 공통 학습", "Demo / Research");
  const measuring =
    busy && selected?.config.capaSamples ? selected.config : undefined;
  const modeTitle = modeLabel(progress?.stage);
  const context =
    measuring && progress?.stage === "COMPARE" && progress.caseIndex > 0
      ? modeTitle + " · " + progress.caseIndex + "/" + progress.caseTotal
      : modeTitle;
  const viewportStatus = busy
    ? modeTitle
    : t("첫 주문 미리보기", "Order preview");
  function modeLabel(code?: string) {
    if (!code) return t("준비", "Preparing");
    if (code === "COMPARE") return methods[progress?.method ?? ""] ?? code;
    const labels: Record<string, string> = {
      BASELINE: "기준 평가",
      COLLECT: "경험 수집",
      FIT: "모델 학습",
      EVALUATE: "정책 평가",
      DECIDE: "채택 판정",
      DONE: "완료",
    };
    return ko ? (labels[code] ?? code) : code;
  }
  const stopButton = busy && run && (
    <button
      className="oh-stop"
      disabled={run.status === "STOPPING"}
      onClick={stop}
    >
      {t("중단", "Stop")}
    </button>
  );
  const saving = selected && !busy && view && isTrainingActive(view);
  const status = saving
    ? t("DB 저장 대기", "Saving to DB")
    : (selected?.status ?? view?.status);
  const readout = busy ? progress : view;
  const controlsLabel = t("학습 · 비교 · 이력", "Train · Compare · History");
  function openMaps() {
    if (busy || pending) return;
    showCatalog("select");
  }
  const mapActions = (
    <MapActions
      edit={() => showCatalog("edit")}
      runs={() => expand(true)}
      blocked={busy || pending}
      warning={!!(connection || error || active?.available === false)}
    />
  );
  const disabled =
    blocked ||
    !preview ||
    !canPreview ||
    !validTime ||
    !validMotion(settings.motion);
  const trainDisabled = disabled || !inRange(gens, limits.maxGenerations);
  const workerStatus = connection
    ? t("실험 API 연결 실패", "Experiment API offline")
    : !active
      ? t("연결 중", "Connecting")
      : !active.available
        ? t("학습 워커 오프라인", "Worker offline")
        : busy
          ? modeTitle
          : status
            ? experimentStatus(status, ko)
            : t("대기 중", "Idle");
  const tabs = ko
    ? ["정책 학습", "알고리즘 비교", "결과 분석", "실행 이력", "CAPA 벤치마크"]
    : ["Training", "Compare", "Results", "History", "CAPA benchmark"];
  const links = (
    <section className="experiment-links grid grid-cols-2 gap-1">
      {tabs.slice(1).map((label, i) => (
        <button
          key={label}
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            show(i + 1);
            expand(true);
          }}
        >
          {label}
        </button>
      ))}
    </section>
  );
  const fields = (training: boolean, rail = false) =>
    current && (
      <>
        {!(rail && training) && (
          <FleetFields
            ko={ko}
            map={current}
            settings={settings}
            change={changeSettings}
            disabled={busy || pending}
          />
        )}
        <ExperimentFields
          budget={budget}
          rail={rail}
          training={training}
          ko={ko}
          map={current}
          preview={preview}
          settings={settings}
          disabled={busy || pending}
          change={changeSettings}
        />
      </>
    );
  function trainingSettings(inRail: boolean) {
    const episodeTick = progress?.episodeTick ?? progress?.frame?.tick;
    const total = progress?.fit?.horizon ?? progress?.caseTotal;
    const done = progress?.fit?.depth ?? progress?.caseIndex;
    return (
      <section className="map-training space-y-3">
        <TrainingHeading
          id={inRail ? "training-title" : undefined}
          connected={!!active?.available && !connection}
          active={busy}
          status={workerStatus}
        />
        {inRail && (
          <p className="leading-relaxed text-[#636369] dark:text-[#A1A1A6]">
            <strong>{name}</strong>{" "}
            {t(
              "맵에서만 이동 정책을 학습하고 평가합니다. 운영 로봇에는 배포되지 않습니다.",
              "· Train and evaluate only on this map. No deployment to the operational fleet.",
            )}
          </p>
        )}
        {inRail && (connection || error) && (
          <p role="alert">{connection || error}</p>
        )}
        {view?.error && <p role="alert">{experimentError(view.error, ko)}</p>}
        {busy && progress && (
          <div className="space-y-1">
            <div className="flex justify-between gap-2">
              <strong>
                {progress.stage === "COMPARE"
                  ? t("알고리즘 비교", "Comparison")
                  : progress.generation === 0
                    ? t("초기 기준 · Yield", "Initial · Yield")
                    : t("학습 반복", "Iteration") +
                      " " +
                      progress.generation +
                      " / " +
                      gens}
              </strong>
              <span>{num(progress.tickRate / ticksPerSecond)}×</span>
            </div>
            {progress.generation > 0 && (
              <>
                <progress
                  aria-label={t("현재 학습 반복", "Current iteration")}
                  className="w-full h-1.5 accent-blue-500"
                  max={gens}
                  value={progress.generation}
                />
                <div className="flex justify-between">
                  <span>{modeTitle}</span>
                  {progress.parentGeneration != null && (
                    <span>
                      {t("현재 채택 정책", "Incumbent")} ·{" "}
                      {progress.parentGeneration === 0
                        ? "Yield (G0)"
                        : "G" + progress.parentGeneration}
                    </span>
                  )}
                </div>
              </>
            )}
            {!!total && done != null && (
              <TrainingMeter
                value={done}
                total={total}
                upperBound={
                  progress.stage === "COLLECT" ? t("최대 ", "up to ") : ""
                }
              >
                {progress.fit
                  ? t("정책 계산", "Policy fit")
                  : progress.stage === "COLLECT"
                    ? t("수집 에피소드", "Collection episode")
                    : t("평가 에피소드", "Evaluation episode")}
              </TrainingMeter>
            )}
            {episodeTick != null && progress.caseIndex > 0 && (
              <div className="flex justify-between">
                <span>{t("에피소드 경과 시간", "Episode elapsed")}</span>
                <span className="tabular-nums">
                  {episodeTick / ticksPerSecond} / {seconds}
                  {t("초", "s")}
                </span>
              </div>
            )}
          </div>
        )}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!trainDisabled) void launch("train", []);
          }}
        >
          {fields(true, inRail)}
          {inRail && latest && !busy && (
            <div className="policy-link">
              <span>
                MBRL G{latest.generation} ·{" "}
                {latest.accepted
                  ? t("채택", "Accepted")
                  : t("참고용", "Reference")}
              </span>
              <button
                type="button"
                onClick={() => {
                  selectRailPolicy(latest.id);
                  setInitialTab("capa");
                }}
              >
                {t("CAPA 측정으로 이동", "Go to CAPA")}
              </button>
            </div>
          )}
          <TrainingHint ko={ko} mixed={!!fleet} />
          {inRail && current?.builtin && (
            <button
              type="button"
              className="text-blue-600 dark:text-blue-400"
              disabled={busy || pending}
              onClick={() => {
                setDemoSource(
                  current.name === "FC-100" ? "fulfillment" : "preview",
                );
                choose(undefined, "training");
              }}
            >
              {t("공통 학습 열기", "Open general training")}
            </button>
          )}
          {inRail && links}
          {inRail && (
            <TrainingResults key={runId} ko={ko} rows={view?.generations} />
          )}
          <div className={inRail ? "capa-footer" : undefined}>
            <TrainingCommand
              active={busy}
              disabled={
                busy
                  ? !run || run.status === "STOPPING" || !!connection
                  : trainDisabled
              }
              stop={stop}
            >
              {busy
                ? t("실험 중단", "Stop experiment")
                : t("맵 정책 학습 시작", "Train on map")}
            </TrainingCommand>
          </div>
        </form>
      </section>
    );
  }
  function rememberMap(m: Saved) {
    setMaps((items) => [m, ...items.filter((i) => keyOf(i) !== keyOf(m))]);
  }
  const mapDialog = catalog && (
    <ExperimentEditor
      editing={catalog === "edit"}
      demo={(source) => {
        setDemoSource(source);
        choose();
        if (!visible) onExperiment();
      }}
      maps={maps}
      ko={ko}
      close={() => showCatalog()}
      history={history}
      copyMap={copyMap}
      onOperations={onOperations}
      blocked={busy || pending}
      catalogError={catalogError || error}
      saved={rememberMap}
      choose={(m) => {
        choose(m, initialTab);
        if (!visible) onExperiment();
      }}
    />
  );
  if (!visible) return mapDialog ?? null;
  return (
    <div className="mx-page">
      <MapSelection.Provider value={busy || pending ? undefined : openMaps}>
        <div className="mx-viewport">
          {current ? (
            <MapViewport
              key={key}
              experimentPanel={{
                initial: !!initialTab,
                onOpen: () => setInitialTab((prev) => prev ?? "capa"),
              }}
              experiment={{
                views: experimentViews(current),
                maximum:
                  selected && busy
                    ? experimentSpeedLimit(selected.config, current)
                    : undefined,
                phaseKey: JSON.stringify([progress?.stage, progress?.method]),
                name,
                status: viewportStatus,
                capa: measuring
                  ? {
                      fast: measuring.fast,
                      disconnected: !!connection,
                      tick: progress?.episodeTick,
                      completedJobs:
                        measuring.fast &&
                        progress?.stage === "COMPARE" &&
                        progress.caseIndex > 0
                          ? progress.completedJobs
                          : undefined,
                      limit: measuring.ticks,
                    }
                  : undefined,
              }}
              active={busy}
              live={!!progress?.frame && busy}
              empty={
                measuring?.fast
                  ? t(
                      "고속 측정 중 · 하단 재생바에서 완료 건수를 확인하세요",
                      "Fast mode · see completed jobs in the playback bar",
                    )
                  : busy
                    ? t(
                        "계산 중 · 위치 기록 대기 또는 고속 모드",
                        "Computing or fast mode",
                      )
                    : t("배치 설정을 확인하세요", "Check placement settings")
              }
              runId={runId}
              context={context}
              mapActions={mapActions}
              training={
                <>
                  {busy && progress ? (
                    <span>
                      {measuring ? "CAPA" : "G" + progress.generation} ·{" "}
                      {num(progress.tickRate / ticksPerSecond)}×
                    </span>
                  ) : (
                    status && <span>{experimentStatus(status, ko)}</span>
                  )}
                  {stopButton}
                </>
              }
              progress={mapProgress}
            >
              <section className="experiment-setup">
                {initialTab === "training" ? (
                  <FleetFields
                    ko={ko}
                    map={current}
                    settings={settings}
                    change={changeSettings}
                    disabled={busy || pending}
                  />
                ) : (
                  fields(false, true)
                )}
                <div
                  className="experiment-modes"
                  role="group"
                  aria-label={t("실험 방식", "Experiment mode")}
                >
                  <button
                    type="button"
                    disabled={busy || pending}
                    aria-pressed={initialTab !== "training"}
                    onClick={() => setInitialTab("capa")}
                  >
                    {t("CAPA 측정", "Measure CAPA")}
                  </button>
                  <button
                    type="button"
                    disabled={busy || pending}
                    aria-pressed={initialTab === "training"}
                    onClick={() => setInitialTab("training")}
                  >
                    {t("MBRL 학습", "Train MBRL")}
                  </button>
                </div>
              </section>
              {initialTab === "training" ? (
                trainingSettings(true)
              ) : (
                <OfflineBaselines
                  ko={ko}
                  map={current}
                  runs={runs}
                  settings={settings}
                  change={changeSettings}
                  samples={samples}
                  setSamples={setSamples}
                  selected={capaMethods}
                  select={setCapaMethods}
                  disabled={disabled}
                  busy={busy || pending}
                  revision={revision}
                  links={links}
                  policy={latest}
                  includePolicy={!!latest && railPolicy === latest.id}
                  setPolicy={selectRailPolicy}
                  train={() => setInitialTab("training")}
                  training={!!(busy && run?.config.mode === "train")}
                  error={
                    connection ||
                    error ||
                    (active?.available === false ? workerStatus : "")
                  }
                  preview={preview}
                  run={selected}
                  view={view}
                  stop={stop}
                  launch={(force, policy) =>
                    launch("compare", capaMethods, { policy, force })
                  }
                />
              )}
            </MapViewport>
          ) : (
            <TrainingPanel
              mapActions={mapActions}
              demoSource={demoSource}
              common={initialTab === "training"}
              openMapTab={
                demoMap && !busy && !pending
                  ? (tab) => choose(demoMap, tab)
                  : undefined
              }
              benchmarkError={connection || error}
            />
          )}
        </div>
      </MapSelection.Provider>
      {mapDialog}
      <dialog
        className="mx mx-dialog mx-experiment"
        ref={dialog}
        onCancel={() => expand(false)}
        aria-label={controlsLabel}
      >
        <div className="mx-row mx-heading">
          <strong>{name}</strong>
          <OperationsAlarms compact />
          {(!current || tab !== 0) && (
            <small role="status">{workerStatus}</small>
          )}
          {readout && (
            <span>
              {busy && progress && (
                <>
                  G{progress.generation} ·{" "}
                  {progress.fit
                    ? progress.fit.depth + "/" + progress.fit.horizon
                    : progress.caseIndex + "/" + progress.caseTotal}{" "}
                  · {num(progress.tickRate / ticksPerSecond)}× ·{" "}
                  {num(progress.tickRate)} tick/s ·{" "}
                </>
              )}
              {t("가상", "Virtual")}{" "}
              {num((readout.ticks ?? 0) / ticksPerSecond)}s ·{" "}
              {t("경과", "Elapsed")} {num(readout.elapsedSeconds ?? 0)}s
            </span>
          )}
          {tab !== 0 && stopButton}
          <button style={{ marginLeft: "auto" }} onClick={() => expand(false)}>
            {t("닫기", "Close")}
          </button>
        </div>
        {open && (
          <div className="mx-body">
            {error && <p role="alert">{error}</p>}
            {connection && <p role="alert">{connection}</p>}
            {!current ? (
              <button disabled={busy} onClick={openMaps}>
                {t(
                  "실험에 사용할 맵을 선택하세요.",
                  "Choose or create a map to start.",
                )}
              </button>
            ) : (
              <>
                <div className="mx-row">
                  {tabs.map((l, i) => (
                    <button
                      key={i}
                      aria-pressed={tab === i}
                      onClick={() => show(i)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {tab === 0 && trainingSettings(false)}
                {tab === 4 && (
                  <>
                    {fields(false)}
                    <CapaBenchmark
                      key={key}
                      ko={ko}
                      map={current}
                      settings={settings}
                      samples={samples}
                      setSamples={setSamples}
                      selected={capaMethods}
                      select={setCapaMethods}
                      policy={capaPolicy}
                      pick={setCapaPolicy}
                      runs={runs}
                      view={view}
                      disabled={disabled}
                      busy={busy || pending}
                      revision={revision}
                      launch={(ids, policy, force) =>
                        launch("compare", ids, { policy, force })
                      }
                    />
                  </>
                )}
                {tab === 1 && (
                  <>
                    {fields(false)}
                    <div className="mx-row">
                      <select
                        aria-label="MBRL"
                        value={policy}
                        disabled={busy}
                        onChange={(e) => pick(e.target.value)}
                      >
                        <option value="">
                          {t("비교군만 실행", "Baselines only")}
                        </option>
                        {runs
                          .filter(
                            (r) =>
                              r.status === "COMPLETED" &&
                              compatiblePhysics(r.config),
                          )
                          .flatMap((r) =>
                            r.policies?.map((p) => (
                              <option
                                key={r.runId + p.generation}
                                value={r.runId + "/" + p.generation}
                              >
                                {new Date(r.createdAt).toLocaleString()} MBRL G
                                {p.generation}{" "}
                                {p.accepted
                                  ? t("채택", "Accepted")
                                  : t("미채택·참고용", "Reference")}
                              </option>
                            )),
                          )}
                      </select>
                      <button
                        onClick={() =>
                          check(
                            checked.length === baselineIds.length
                              ? []
                              : baselineIds,
                          )
                        }
                      >
                        {checked.length === baselineIds.length
                          ? t("선택 해제", "Clear")
                          : t("전체 선택", "Select all")}
                      </button>
                      <button
                        disabled={disabled || (!checked.length && !policy)}
                        onClick={() => launch("compare", checked)}
                      >
                        {t("선택 실행", "Run selected")} ({checked.length})
                      </button>
                      <button
                        className="primary"
                        disabled={disabled}
                        onClick={() => launch("compare", baselineIds)}
                      >
                        {t(
                          `${baselineIds.length}종 전체 실행`,
                          `Run all ${baselineIds.length}`,
                        )}
                      </button>
                    </div>
                    <div className="mx-methods">
                      {baselineIds.map((m) => (
                        <div className="mx-row" key={m}>
                          <label>
                            <input
                              type="checkbox"
                              checked={checked.includes(m)}
                              onChange={(e) =>
                                check(
                                  e.target.checked
                                    ? [...checked, m]
                                    : checked.filter((v) => v !== m),
                                )
                              }
                            />
                            {methods[m]}
                          </label>
                          <small>
                            {view?.results?.find((r) => r.method === m)
                              ?.status ??
                              (busy && selected?.config.methods.includes(m)
                                ? progress?.method === m
                                  ? "RUNNING"
                                  : "QUEUED"
                                : "")}
                          </small>
                          <button
                            disabled={disabled}
                            onClick={() => launch("compare", [m])}
                          >
                            ▶ {t("실행", "Run")}
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
                {tab === 2 && view?.config.capaSamples != null && (
                  <CapaTable ko={ko} run={view} />
                )}
                {(tab === 1 || tab === 2) &&
                  view &&
                  !view.config.capaSamples && (
                    <ExperimentResults
                      run={view}
                      ko={ko}
                      runs={runs}
                      play={play}
                    />
                  )}
                {tab === 2 && !view && (
                  <button onClick={() => show(3)}>
                    {t("이력에서 실행 선택", "Choose a run")}
                  </button>
                )}
                {tab === 3 && (
                  <>
                    <input
                      aria-label="Filter"
                      placeholder={t(
                        "날짜 · 대수 · 방법",
                        "Date · robots · method",
                      )}
                      value={filter}
                      onChange={(e) => search(e.target.value)}
                    />
                    {runs.length === 0 && (
                      <small>{t("저장된 실행 없음", "No runs")}</small>
                    )}
                    {runs.map((r) => {
                      const c = r.config,
                        label = [
                          new Date(r.createdAt).toLocaleString(),
                          c.physicsEngine ?? "r5-v1",
                          c.capaSamples
                            ? "CAPA · " +
                              capaOrderLabel(c, ko) +
                              " × " +
                              c.capaSamples
                            : c.mode === "train"
                              ? t("학습", "Train")
                              : t("비교", "Compare"),
                          c.mode === "train"
                            ? trainingSummary(c, ko)
                            : c.ticks / ticksPerSecond + " s",
                          c.robots + " AMR",
                          ...(c.fleet
                            ? [fleetLabel(c.fleet, ko, c.motion)]
                            : []),
                          ...(c.mode === "train" ? [] : ["seed " + c.seed]),
                          ...(c.policyRun ? ["MBRL G" + c.generation] : []),
                          c.methods.map((m) => methods[m]).join(", "),
                          experimentStatus(r.status, ko),
                        ].join(" · ");
                      return (
                        label.toLowerCase().includes(filter.toLowerCase()) && (
                          <div key={r.runId} className="mx-row">
                            <button
                              disabled={busy}
                              onClick={() => {
                                setSettings({
                                  ...base,
                                  ...workloadFrom(c),
                                  motion: c.motion,
                                  manual: undefined,
                                });
                                setComposition(c.fleet ?? null);
                                inspect(r.runId);
                                show(2);
                              }}
                            >
                              {t("결과", "View")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setSettings(settingsFrom(c));
                                check(c.methods);
                                inspect("");
                                pick(
                                  compatiblePhysics(c) && c.policyRun
                                    ? c.policyRun + "/" + c.generation
                                    : "",
                                );
                                restoreRunOptions(c);
                                show(
                                  c.capaSamples
                                    ? 4
                                    : c.mode === "train"
                                      ? 0
                                      : 1,
                                );
                              }}
                            >
                              {t("설정 복제", "Reuse")}
                            </button>
                            {label}
                          </div>
                        )
                      );
                    })}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
