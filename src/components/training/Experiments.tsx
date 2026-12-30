import { ChartColumn, Map as MapIcon, MonitorPlay, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { defaultApiClient as api } from "../../services/api/client.ts";
import { generateUuidV4 as uuid } from "../../utils/ids/ids.ts";
import {
  adaptTrajectory,
  validFrame,
  type TrainingFrame,
  type Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import { TrainingMap } from "./TrainingMap.tsx";
import {
  TrainingHeading,
  TrainingInput,
  TrainingCommand,
} from "./TrainingControls.tsx";
import { TrainingResults } from "./TrainingResults.tsx";
import { TrainingPanel } from "./TrainingPanel.tsx";
import { ExperimentEditor } from "./ExperimentEditor.tsx";
import {
  ExperimentResults,
  experimentStatus,
  methods,
  type Run,
} from "./ExperimentResults.tsx";
import {
  experimentViews,
  floor,
  keyOf,
  checkGrid,
  type Saved,
  type Preview,
} from "./experimentMap.ts";
import "./experiments.css";

interface Active {
  available: boolean;
  busy: boolean;
  run?: Run;
}
const all = Object.keys(methods).filter((m) => m !== "r5");
const num = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : "—");
export function Experiments() {
  const ko = useAppConfig().language === "ko",
    t = (k: string, e: string) => (ko ? k : e);
  const [maps, setMaps] = useState<Saved[]>([]),
    [active, setActive] = useState<Active>(),
    [history, setHistory] = useState<Run[]>([]);
  const [key, select] = useState(""),
    [open, expand] = useState(false),
    [editor, edit] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  const [tab, show] = useState(0),
    [robots, setRobots] = useState(20),
    [gens, setGens] = useState(6),
    [seed, setSeed] = useState(6601),
    [seconds, duration] = useState(300);
  const [auto, automatic] = useState(false),
    [fast, turbo] = useState(false),
    [checked, check] = useState(all),
    [policy, pick] = useState("");
  const [runId, inspect] = useState(""),
    [detail, see] = useState<Run>(),
    [clip, replay] = useState<Trajectory>();
  const [preview, places] = useState<Preview>(),
    [error, fail] = useState(""),
    [connection, offline] = useState(""),
    [pending, wait] = useState(false);
  const [filter, search] = useState(""),
    [revision, reload] = useState(0);
  const started = useRef(false),
    last = useRef(""),
    busy = !!active?.busy,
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
  const playback = useRef<AbortController>();
  useEffect(() => {
    playback.current?.abort();
    return () => playback.current?.abort();
  }, [runId, key, busy]);
  const blocked = pending || busy || !active?.available || !!connection;
  function choose(m?: Saved) {
    select(m ? keyOf(m) : "");
    edit(false);
    show(0);
    replay(undefined);
    inspect("");
    pick("");
    fail("");
    places(undefined);
    expand(false);
  }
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
  }, [revision]);
  useEffect(() => {
    const c = new AbortController();
    let timer: number;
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
        const id = a.run?.runId;
        if (
          a.busy &&
          a.run &&
          (!started.current || last.current.split(":")[0] !== id)
        ) {
          const cfg = a.run.config;
          select(keyOf(cfg));
          inspect(a.run.runId);
          replay(undefined);
          setRobots(cfg.robots);
          setSeed(cfg.seed);
          duration(cfg.ticks / 10);
          setGens(cfg.maxGenerations);
          turbo(cfg.fast);
          if (cfg.mode === "train") automatic(cfg.methods.length > 0);
          show(cfg.mode === "train" ? 0 : 1);
        }
        started.current = true;
        if (last.current !== String(id) + ":" + a.run?.status) {
          last.current = String(id) + ":" + a.run?.status;
          reload((i) => i + 1);
        }
        setActive(a);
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
        if (["RUNNING", "QUEUED", "STOPPING"].includes(data.run.status))
          timer = window.setTimeout(read, 1500);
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
    if (
      !current ||
      busy ||
      !Number.isInteger(robots) ||
      robots < 2 ||
      robots > 100 ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 2147483647
    )
      return;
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
  }, [current, robots, seed, busy]);
  const frame = useMemo(() => {
    if (!current) return null;
    if (progress?.frame && busy) {
      const f = { ...progress.frame, free };
      return validFrame(f, 65536) ? f : null;
    }
    if (
      !preview ||
      busy ||
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 300
    )
      return null;
    const f: TrainingFrame = {
      scene: current.name,
      kind: "continuous",
      free,
      tick: 0,
      limit: seconds * 10,
      robots: preview.starts.map(([x, y], i) => ({
        x,
        y,
        heading: preview.headings[i],
        goal: preview.goals[i],
        held: false,
        jobs: 0,
      })),
    };
    return validFrame(f, 65536) ? f : null;
  }, [busy, current, free, preview, progress, seconds]);
  async function launch(mode: "train" | "compare", list: string[]) {
    if (!current || !preview || (mode === "train" ? trainDisabled : disabled))
      return;
    const [policyRun, generation] = policy.split("/");
    const selectedMethods = mode === "train" ? (auto ? all : []) : list;
    if (
      !window.confirm(
        current.name +
          " v" +
          current.revision +
          " · " +
          robots +
          " AMR · " +
          seconds +
          " s · seed " +
          seed +
          "\n" +
          (mode === "train"
            ? "MBRL × " + gens + "\n"
            : policyRun
              ? "MBRL G" + generation + "\n"
              : "") +
          selectedMethods.map((m) => methods[m]).join(", ") +
          "\n" +
          t("자동 보충 · 시작 ", "Auto starts ") +
          preview.addedStarts +
          t(" · 작업 ", " · jobs ") +
          preview.addedGoals +
          "\n" +
          t("실행할까요?", "Start?"),
      )
    )
      return;
    wait(true);
    fail("");
    try {
      const data = await api.experiment<{ run: Run }>("runs", {
        requestId: uuid(),
        mapId: current.mapId,
        revision: current.revision,
        mode,
        robots,
        maxGenerations: mode === "compare" && trainDisabled ? 1 : gens,
        seed,
        ticks: seconds * 10,
        fast,
        methods: selectedMethods,
        ...(mode === "compare" && policyRun
          ? { policyRun, generation: +generation }
          : {}),
      });
      setActive({ available: true, busy: true, run: data.run });
      expand(false);
      inspect(data.run.runId);
      replay(undefined);
      show(mode === "train" ? 0 : 1);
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
  async function play(id: string) {
    playback.current?.abort();
    const c = (playback.current = new AbortController());
    try {
      const data = await api.experiment<Trajectory>(
        "runs/" + runId + "/replay/" + encodeURIComponent(id),
        undefined,
        c.signal,
      );
      if (c.signal.aborted) return;
      replay(
        adaptTrajectory(
          { ...data, scene: (methods[id] ?? id) + " · " + data.scene, free },
          "continuous",
          true,
        ),
      );
      expand(false);
    } catch (e) {
      if (!c.signal.aborted) fail(String(e));
    }
  }
  const name = current
    ? current.name + " · v" + current.revision
    : t("기존 시연 / 공통 학습", "Demo / Research");
  const viewportStatus = clip
    ? clip.scene.split(" · ")[0] + " " + t("재생", "Replay")
    : busy
      ? modeLabel(progress?.stage)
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
  const buttons = (
    <>
      {busy && run && (
        <button
          className="oh-stop"
          disabled={run.status === "STOPPING"}
          onClick={stop}
        >
          {t("중단", "Stop")}
        </button>
      )}
    </>
  );
  const saving =
    selected &&
    !busy &&
    view &&
    ["RUNNING", "STOPPING", "QUEUED"].includes(view.status);
  const status = saving
    ? t("DB 저장 대기", "Saving to DB")
    : (selected?.status ?? view?.status);
  const readout = busy ? progress : view;
  const modeTitle = modeLabel(progress?.stage);
  const mapsLabel = t("맵 선택 · 제작", "Maps · Create");
  const controlsLabel = t("학습 · 비교 · 이력", "Train · Compare · History");
  const demoLabel = t("시연으로", "Demo");
  const exitLabel = t("재생 종료", "Exit replay");
  function openMaps() {
    edit(true);
    reload((i) => i + 1);
  }
  const mapActions = (
    <div className="mx-actions">
      {clip ? (
        <button
          title={exitLabel}
          aria-label={exitLabel}
          onClick={() => replay(undefined)}
        >
          <Square size={15} />
          <span>{exitLabel}</span>
        </button>
      ) : (
        current && (
          <button
            disabled={busy}
            title={demoLabel}
            aria-label={demoLabel}
            onClick={() => choose()}
          >
            <MonitorPlay size={16} />
            <span>{demoLabel}</span>
          </button>
        )
      )}
      <button
        className="mx-map-action"
        disabled={busy || pending}
        title={mapsLabel}
        aria-label={mapsLabel}
        aria-haspopup="dialog"
        onClick={openMaps}
      >
        <MapIcon size={16} />
        <span>{mapsLabel}</span>
      </button>
      <button
        title={controlsLabel}
        aria-label={controlsLabel}
        aria-haspopup="dialog"
        onClick={() => expand(true)}
      >
        <ChartColumn size={16} />
        <span>{controlsLabel}</span>
        {(connection || error || active?.available === false) && (
          <b className="oh-warning" role="status">
            !
          </b>
        )}
      </button>
    </div>
  );
  const disabled =
    blocked ||
    !preview ||
    ![robots, seconds, seed].every(Number.isInteger) ||
    robots < 2 ||
    robots > 100 ||
    seconds < 1 ||
    seconds > 300 ||
    seed < 0 ||
    seed > 2147483647;
  const trainDisabled =
    disabled || !Number.isInteger(gens) || gens < 1 || gens > 100;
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
    ? ["정책 학습", "알고리즘 비교", "결과 분석", "실행 이력"]
    : ["Training", "Compare", "Results", "History"];
  const fastOption = (
    <label>
      <input
        type="checkbox"
        disabled={busy || pending}
        checked={fast}
        onChange={(e) => turbo(e.target.checked)}
      />
      {t("고속 · 관전 및 재생 기록 생략", "Fast · no live or replay")}
    </label>
  );
  const firstOrders = current && preview && (
    <details className="order-preview">
      <summary className="cursor-pointer font-semibold">
        {t("시작·작업 자동 보충", "Added starts / jobs")} {preview.addedStarts}{" "}
        / {preview.addedGoals} · {t("최대", "Max")} {preview.capacity} AMR ·{" "}
        {t("첫 비교 주문 보기", "Preview first orders")}
      </summary>
      <div className="max-h-32 overflow-y-auto mt-1">
        {preview.starts.map(([x, y], i) => {
          const [a, b] = preview.goals[i];
          return (
            <span className="inline-block mr-2" key={i}>
              {" "}
              #{i + 1} ({x},{y})
              {current.rows[current.rows.length - 1 - y][x] === "." ? "*" : ""}{" "}
              → ({a},{b})
              {current.rows[current.rows.length - 1 - b][a] === "." ? "*" : ""}
            </span>
          );
        })}
        <div>* {t("자동 보충", "Automatically added")}</div>
      </div>
    </details>
  );
  function fields(training: boolean) {
    const Input = training ? TrainingInput : "input";
    const field = (
      label: string,
      n: number,
      set: (v: number) => void,
      min: number,
      max: number,
    ) => (
      <label className="min-w-0">
        {label}{" "}
        <Input
          type="number"
          value={Number.isNaN(n) ? "" : n}
          min={min}
          max={max}
          disabled={busy || pending}
          onChange={(e) => set(e.target.valueAsNumber)}
        />
      </label>
    );
    return (
      <>
        {field(
          training
            ? t("연속 주문 평가 대수", "Evaluation robots")
            : t("로봇", "Robots"),
          robots,
          setRobots,
          2,
          100,
        )}
        {training &&
          field(t("최대 학습 시도", "Max attempts"), gens, setGens, 1, 100)}
        {field(t("장면 시간(s)", "Seconds"), seconds, duration, 1, 300)}
        {field("Seed", seed, setSeed, 0, 2147483647)}
      </>
    );
  }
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
              <span>{num(progress.tickRate / 10)}×</span>
            </div>
            {!!total && (
              <label>
                {progress.fit
                  ? t("정책 계산", "Policy fit")
                  : t("장면", "Case")}{" "}
                {done} / {total}
                <progress
                  max={total}
                  value={done}
                  className="block w-full mt-1.5 h-1.5 rounded-full overflow-hidden accent-blue-500"
                />
              </label>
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
          <div className="map-fields grid grid-cols-2 gap-3">
            {fields(true)}
          </div>
          <div className="map-options grid gap-2">
            {fastOption}
            <label>
              <input
                disabled={busy || pending}
                type="checkbox"
                checked={auto}
                onChange={(e) => automatic(e.target.checked)}
              />
              {t("학습 후 11종 자동 비교", "Compare all 11 after training")}
            </label>
          </div>
          {firstOrders}
          <p className="leading-relaxed text-[#636369] dark:text-[#A1A1A6]">
            {t(
              "소형 평가와 경험 수집 대수는 장면별로 다릅니다. 패널을 닫아도 학습은 계속됩니다.",
              "Training and small evaluations vary in fleet size. Closing the panel leaves the run active.",
            )}
          </p>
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
  return (
    <div className="mx-page">
      <div className="mx-viewport">
        {current ? (
          <TrainingMap
            key={clip ? key + runId + clip.scene : key}
            experiment={{
              views: experimentViews(current),
              name,
              status: viewportStatus,
              clip,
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
            context={modeTitle ?? name}
            mapActions={mapActions}
            training={
              <>
                {busy && progress ? (
                  <span>
                    G{progress.generation} · {num(progress.tickRate / 10)}×
                  </span>
                ) : (
                  status && <span>{experimentStatus(status, ko)}</span>
                )}
                {buttons}
              </>
            }
            progress={{
              stage: "EVALUATE",
              caseIndex: progress?.caseIndex ?? 0,
              caseTotal: progress?.caseTotal ?? 0,
              seq: progress?.seq ?? 0,
              updatedAt: new Date().toISOString(),
              generation: progress?.generation ?? 0,
              parentGeneration: 0,
              results: [],
              frame,
            }}
          >
            {trainingSettings(true)}
            <section className="experiment-links grid grid-cols-3 gap-1">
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
          </TrainingMap>
        ) : (
          <TrainingPanel mapActions={mapActions} />
        )}
      </div>
      {editor && (
        <ExperimentEditor
          maps={maps}
          ko={ko}
          close={() => edit(false)}
          history={history}
          choose={(m) => {
            setMaps((items) => [
              m,
              ...items.filter((i) => keyOf(i) !== keyOf(m)),
            ]);
            choose(m);
          }}
        />
      )}
      <dialog
        className="mx mx-dialog mx-experiment"
        ref={dialog}
        onCancel={() => expand(false)}
        aria-label={controlsLabel}
      >
        <div className="mx-row mx-heading">
          <strong>{name}</strong>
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
                  · {num(progress.tickRate / 10)}× · {num(progress.tickRate)}{" "}
                  tick/s ·{" "}
                </>
              )}
              {t("가상", "Virtual")} {num((readout.ticks ?? 0) / 10)}s ·{" "}
              {t("경과", "Elapsed")} {num(readout.elapsedSeconds ?? 0)}s
            </span>
          )}
          {tab !== 0 && buttons}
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
                  "실험에 사용할 맵을 선택하거나 새로 만드세요.",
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
                {tab === 1 && (
                  <>
                    <div className="mx-row">
                      {fields(false)}
                      {fastOption}
                    </div>
                    {firstOrders}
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
                          .filter((r) => r.status === "COMPLETED")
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
                        onClick={() => check(checked.length === 11 ? [] : all)}
                      >
                        {checked.length === 11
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
                        onClick={() => launch("compare", all)}
                      >
                        {t("11종 전체 실행", "Run all 11")}
                      </button>
                    </div>
                    <div className="mx-methods">
                      {all.map((m) => (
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
                {(tab === 1 || tab === 2) && view && (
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
                          c.mode === "train"
                            ? t("학습", "Train")
                            : t("비교", "Compare"),
                          c.ticks / 10 + " s",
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
                                setRobots(c.robots);
                                setSeed(c.seed);
                                duration(c.ticks / 10);
                                inspect(r.runId);
                                show(2);
                                replay(undefined);
                              }}
                            >
                              {t("결과", "View")}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => {
                                setRobots(c.robots);
                                setSeed(c.seed);
                                duration(c.ticks / 10);
                                setGens(c.maxGenerations);
                                automatic(
                                  c.mode === "train" && !!c.methods.length,
                                );
                                turbo(c.fast);
                                check(c.methods);
                                replay(undefined);
                                inspect("");
                                pick(
                                  c.policyRun
                                    ? c.policyRun + "/" + c.generation
                                    : "",
                                );
                                show(c.mode === "train" ? 0 : 1);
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
