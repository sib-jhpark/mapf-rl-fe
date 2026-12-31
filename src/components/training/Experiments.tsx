import { compatiblePhysics, experimentSpeedLimit } from "./experimentRun.ts";
import { OperationsAlarms } from "../common/OperationsAlarms.tsx";
import {
  MapActions,
  MapSelection,
  type MapCommand,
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
import { MapViewport } from "../map/MapViewport.tsx";
import {
  TrainingHeading,
  TrainingHint,
  TrainingMeter,
  TrainingCommand,
} from "./TrainingControls.tsx";
import { TrainingResults } from "./TrainingResults.tsx";
import { TrainingPanel } from "./TrainingPanel.tsx";
import { ExperimentEditor } from "./ExperimentEditor.tsx";
import { CapaBenchmark, CapaTable } from "./CapaBenchmark.tsx";
import { ExperimentResults } from "./ExperimentResults.tsx";
import { ExperimentFields } from "./ExperimentFields.tsx";
import {
  baselineIds,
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
  catalogOpen,
  closeCatalog,
  onExperiment,
  onOperations,
  copyMap,
  catalogError,
  command,
  handled,
  initialMap,
  onRecording,
}: {
  visible?: boolean;
  catalogOpen: boolean;
  closeCatalog: () => void;
  onExperiment: () => void;
  onOperations: () => void;
  copyMap: ReactNode;
  catalogError: string;
  command?: MapCommand;
  handled: () => void;
  initialMap?: Saved;
  onRecording: (run: Run, id: string) => void;
}) {
  const ko = useAppConfig().language === "ko",
    t = (k: string, e: string) => (ko ? k : e);
  const [maps, setMaps] = useState<Saved[]>([]),
    [active, setActive] = useState<Active>(),
    [history, setHistory] = useState<Run[]>([]);
  const [key, select] = useState(""),
    [open, expand] = useState(false),
    [editor, edit] = useState<"select" | "create" | false>(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  const [samples, setSamples] = useState(10);
  const [capaMethods, setCapaMethods] = useState(baselineIds);
  const [capaPolicy, setCapaPolicy] = useState("");
  function restoreBenchmark(c: Run["config"]) {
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
  const [settings, setSettings] = useState(defaultSettings);
  const { robots, maxGenerations: gens, seed, seconds } = settings;
  const canPreview =
    inRange(robots, limits.robots) && inRange(seed, limits.seed);
  const validTime = inRange(seconds, limits.seconds);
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
  const selected =
    run?.runId === runId && keyOf(run.config) === key ? run : undefined;
  const view =
    detail?.runId === runId && keyOf(detail.config) === key
      ? detail
      : undefined;
  const progress = selected?.progress;
  const blocked = pending || busy || !active?.available || !!connection;
  function choose(m?: Saved) {
    select(m ? keyOf(m) : "");
    edit(false);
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
      edit(false);
    }
  }, [visible]);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([
      api.experiment<{ maps: Saved[] }>("maps", undefined, c.signal),
      api.experiment<{ runs: Run[] }>("runs", undefined, c.signal),
    ])
      .then(([catalog, h]) => {
        if (c.signal.aborted) return;
        for (const m of catalog.maps) checkGrid(m);
        setMaps(catalog.maps);
        setHistory(h.runs);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(String(e));
      });
    return () => c.abort();
  }, [revision, catalogOpen]);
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
          select(keyOf(a.run.config));
          inspect(a.run.runId);
          setSettings(settingsFrom(a.run.config));
          restoreBenchmark(a.run.config);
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
            "maps/validate",
            {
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
  }, [current, robots, seed, busy, canPreview]);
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
      `${current.name} v${current.revision} · ${robots} AMR · ${seconds} s · seed ${seed}`,
      mode === "train"
        ? `MBRL × ${gens}`
        : config.generation
          ? `MBRL G${config.generation}`
          : "",
      benchmark &&
        "CAPA × " +
          samples +
          (benchmark.force
            ? t(" 재측정", " fresh")
            : t(" · 저장값 재사용", " · reuse saved")),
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
  const modeTitle = modeLabel(progress?.stage);
  const viewportStatus = busy
    ? modeTitle
    : t("첫 주문 미리보기", "Order preview");
  function modeLabel(code?: string) {
    if (!code) return t("준비", "Preparing");
    if (code === "COMPARE") return methods[progress?.method ?? ""] ?? code;
    const labels: Record<string, string> = {
      BASELINE: "기준 평가",
      COLLECT: "경험 수집",
      FIT: "정책 계산",
      EVALUATE: "후보 평가",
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
    edit("select");
    reload((i) => i + 1);
  }
  function openTool(tool: MapCommand) {
    if (tool === "create") {
      if (busy || pending) {
        fail(
          t(
            "실험 중에는 편집할 수 없습니다.",
            "Finish the active run before editing.",
          ),
        );
        return;
      }
      edit("create");
      reload((i) => i + 1);
    } else expand(true);
  }
  useEffect(() => {
    if (visible && command) {
      openTool(command);
      handled();
    }
  }, [visible, command]);
  const mapActions = (
    <MapActions
      open={openTool}
      blocked={busy || pending}
      warning={!!(connection || error || active?.available === false)}
    />
  );
  const disabled = blocked || !preview || !canPreview || !validTime;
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
  const fields = (training: boolean) =>
    current && (
      <ExperimentFields
        training={training}
        ko={ko}
        map={current}
        preview={preview}
        settings={settings}
        disabled={busy || pending}
        change={(patch) => setSettings({ ...settings, ...patch })}
      />
    );
  function trainingSettings(inRail: boolean) {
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
        {view?.error && <p role="alert">{view.error}</p>}
        {busy && progress && (
          <div className="space-y-1">
            <div className="flex justify-between gap-2">
              <strong>
                {progress.stage === "COMPARE"
                  ? t("알고리즘 비교", "Comparison")
                  : progress.generation === 0
                    ? t("초기 기준 · Yield", "Initial · Yield")
                    : t("학습 시도", "Attempt") +
                      " " +
                      progress.generation +
                      " / " +
                      gens}
              </strong>
              <span>{num(progress.tickRate / ticksPerSecond)}×</span>
            </div>
            {!!total && done != null && (
              <TrainingMeter value={done} total={total}>
                {progress.fit
                  ? t("정책 계산", "Policy fit")
                  : t("장면", "Case")}
              </TrainingMeter>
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
          {fields(true)}
          <TrainingHint ko={ko} />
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
        </form>
      </section>
    );
  }
  const mapDialog = (editor || catalogOpen) && (
    <ExperimentEditor
      create={editor === "create"}
      demo={() => {
        choose();
        if (catalogOpen) onExperiment();
      }}
      maps={maps}
      ko={ko}
      close={() => {
        edit(false);
        closeCatalog();
      }}
      history={history}
      copyMap={copyMap}
      onOperations={() => {
        edit(false);
        onOperations();
      }}
      blocked={busy || pending}
      catalogError={catalogError || error}
      choose={(m) => {
        setMaps((items) => [m, ...items.filter((i) => keyOf(i) !== keyOf(m))]);
        choose(m);
        if (catalogOpen) onExperiment();
      }}
    />
  );
  if (!visible) return catalogOpen ? mapDialog : null;
  return (
    <div className="mx-page">
      <MapSelection.Provider value={busy || pending ? undefined : openMaps}>
        <div className="mx-viewport">
          {current ? (
            <MapViewport
              key={key}
              experiment={{
                views: experimentViews(current),
                maximum:
                  selected && busy
                    ? experimentSpeedLimit(selected.config)
                    : undefined,
                phaseKey: JSON.stringify([progress?.stage, progress?.method]),
                name,
                status: viewportStatus,
              }}
              active={busy}
              live={!!progress?.frame && busy}
              empty={
                busy
                  ? t(
                      "계산 중 · 위치 기록 대기 또는 고속 모드",
                      "Computing or fast mode",
                    )
                  : t("배치 설정을 확인하세요", "Check placement settings")
              }
              replayGeneration={null}
              runId={runId}
              context={modeTitle}
              mapActions={mapActions}
              training={
                <>
                  {busy && progress ? (
                    <span>
                      G{progress.generation} ·{" "}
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
              {trainingSettings(true)}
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
              <TrainingResults key={runId} ko={ko} rows={view?.generations} />
            </MapViewport>
          ) : (
            <TrainingPanel mapActions={mapActions} />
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
                            ? "CAPA × " + c.capaSamples
                            : c.mode === "train"
                              ? t("학습", "Train")
                              : t("비교", "Compare"),
                          c.ticks / ticksPerSecond + " s",
                          c.robots + " AMR",
                          "seed " + c.seed,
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
                                  ...settings,
                                  ...workloadFrom(c),
                                });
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
                                restoreBenchmark(c);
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
