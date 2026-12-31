import { MapSelection } from "../map/MapActions.tsx";
import { WorkspaceOverview } from "../map/WorkspaceOverview.tsx";
import { OperationsAlarms } from "../common/OperationsAlarms.tsx";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  AlertTriangle,
  Camera,
  Download,
  Boxes,
  Grid,
  Layers,
  Box,
  Eye,
  EyeOff,
  Focus,
  Map,
  Package,
  RotateCcw,
  Rows3,
  ShoppingCart,
  CircleCheck,
  MoveDown,
  Forklift,
  Truck,
  X,
  Settings2,
  Maximize,
  Minimize,
  Timer,
  List,
  Network,
  BatteryCharging,
  PackageCheck,
  Warehouse,
} from "lucide-react";
import { brief } from "./fulfillmentScenarios.ts";
import { isFulfillment } from "../../domain/map/fulfillment.ts";
import { isCenterFrame } from "./centerDemo.ts";
import type { Quality } from "./quality.ts";
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { ObserverMinimap } from "./ObserverMinimap.tsx";
import { deliverySchedule, observerStats } from "./observerStats.ts";
import { FleetRoster, ModelLegend, SelectedRobot } from "./FleetRoster.tsx";
import { TransportBar, clock, type Transport } from "./TransportBar.tsx";
import type { View } from "../map/MapViewport.tsx";
import {
  PlanToolbar,
  ControlMetrics,
  ControlRail,
  type PlanControls,
  type RailTab,
} from "./PlanControls.tsx";
import "./observer.css";
import "./plan.css";

const number = (value: number) => String(value).padStart(2, "0");
const chapters = [
  { id: 4, Icon: Package, ko: "컨베이어 입고", en: "Infeed" },
  { id: 7, Icon: PackageCheck, ko: "컨베이어 출고", en: "Outfeed" },
  { id: 5, Icon: Warehouse, ko: "고층 랙 적치", en: "Putaway" },
  { id: 8, Icon: Forklift, ko: "고층 랙 피킹", en: "Retrieval" },
  { id: 6, Icon: BatteryCharging, ko: "자동 충전", en: "Charge" },
  { id: 1, Icon: ShoppingCart, ko: "대차", en: "Cart" },
  { id: 2, Icon: Rows3, ko: "이동식 랙", en: "Rack" },
  { id: 3, Icon: Boxes, ko: "팔레트", en: "Pallet" },
];
function saveFulfillment() {
  const file = new Blob([JSON.stringify(brief)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "FC-100-grid-v5.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const fcChapters = [
  { id: 10, Icon: Package, ko: "R10 박스 인계", en: "R10 handoff" },
  { id: 11, Icon: Package, ko: "R11 박스 인계", en: "R11 handoff" },
  { id: 6, Icon: BatteryCharging, ko: "AGV 충전", en: "AGV charge" },
  { id: 7, Icon: Truck, ko: "AGV 출하", en: "AGV dispatch" },
  { id: 2, Icon: Rows3, ko: "이동랙 반입", en: "Rack delivery" },
  { id: 3, Icon: Boxes, ko: "팔레트 반입", en: "Pallet delivery" },
  { id: 9, Icon: Forklift, ko: "운반구 회수", en: "Carrier return" },
  { id: 4, Icon: Warehouse, ko: "입고장", en: "Receiving" },
];
const mapViews = [
  ["2D", Layers, "2D", "2D"],
  ["control", Grid, "2D 관제", "2D Ops"],
  ["3D", Box, "3D", "3D"],
  ["graph", Network, "그래프", "Graph"],
  ["list", List, "목록", "List"],
] as const;

type HudProps = {
  readings?: import("../map/robotMotion.ts").Reading[];
  operations?: {
    sidebar: import("./PlanControls.tsx").OperationalRail;
    slot: number;
    metrics: import("../map/mapSnapshot.ts").FleetMetrics;
    robot?: import("../../domain/robot/types.ts").Robot;
  };
  mapName?: string;
  ko: boolean;
  surface: ReactNode;
  notice: ReactNode;
  transport: Transport;
  frame: TrainingFrame | null | undefined;
  clip?: Trajectory;
  slot: number;
  source: string;
  context?: string;
  has3D: boolean;
  mode: View;
  plan: PlanControls;
  dismissNode?: () => void;
  backend: string;
  cap: number;
  reset: () => void;
  overlay: boolean;
  toggleOverlay: () => void;
  low: boolean;
  toggleLow: () => void;
  clean: boolean;
  setClean: (value: boolean) => void;
  follow: boolean;
  select: (i: number) => void;
  toggleFollow: () => void;
  jump: (i: number) => void;
  fit: () => void;
  view: (mode: View) => void;
  rate: () => void;
  sources: ReactNode;
  mapActions: ReactNode;
  training: ReactNode;
  trainingSettings: ReactNode;
  quality: Quality;
  setQuality: (q: Quality) => void;
};

export function ObserverHud(props: HudProps) {
  const { frame, clip, slot, ko, mode, follow, select } = props;
  const inspecting = mode === "graph" || mode === "list";
  const pickMap = useContext(MapSelection);
  const root = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [panel, setPanel] = useState<"fleet" | "settings" | null>(null);
  const [hudInput, setHudInput] = useState<"mouse" | "keyboard" | "touch">(
    () => (window.matchMedia("(hover: none)").matches ? "touch" : "mouse"),
  );
  // Focus can stay on a map control after the pointer leaves the map.
  function pointerInput(event: React.PointerEvent) {
    setHudInput(event.pointerType === "touch" ? "touch" : "mouse");
  }
  const [narrow, setNarrow] = useState(
    () => window.matchMedia("(max-width: 899px), (max-height: 600px)").matches,
  );
  const [railTab, setRailTab] = useState<RailTab>("fleet");
  const liveSidebar = props.operations?.sidebar;
  useEffect(() => {
    if (!liveSidebar) return;
    if (liveSidebar.orderOpen || liveSidebar.command) setRailTab("tasks");
    else if (props.operations?.slot !== -1 || liveSidebar.selectedNode != null)
      setRailTab("fleet");
  }, [
    liveSidebar?.orderOpen,
    liveSidebar?.command,
    liveSidebar?.selectedNode,
    props.operations?.slot,
  ]);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const rail = narrow ? mobileOpen : !collapsed;
  function setRail(open: boolean) {
    if (narrow) setMobileOpen(open);
    else setCollapsed(!open);
  }
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 899px), (max-height: 600px)");
    const resize = () => {
      setNarrow(mq.matches);
      setMobileOpen(false);
    };
    mq.addEventListener("change", resize);
    return () => mq.removeEventListener("change", resize);
  }, []);
  const [expanded, expand] = useState(false);
  const { clean, setClean } = props;
  const schedule = useMemo(
    () => (clip?.kind === "preview" ? deliverySchedule(clip) : undefined),
    [clip],
  );
  const rows = useMemo(() => {
    if (!frame || clean) return [];
    const stats = observerStats(frame, schedule);
    for (const row of stats) row.motion = props.readings?.[row.slot];
    return stats;
  }, [frame, clean, schedule, props.readings]);
  const count = frame?.robots.length ?? 0;
  const live = props.operations?.metrics;
  const done = live?.completed ?? rows.reduce((n, r) => n + r.jobs, 0);
  const row = rows[slot],
    robot = frame?.robots[slot],
    demo = !!schedule;
  const lowTitle = ko ? "현장 시점" : "Floor camera";
  const previous = () => select((slot + count - 1) % count);
  const next = () => select((slot + 1) % count);
  const target = ko ? "선택 로봇 추적" : "Follow robot",
    overview = ko ? "전체 지도" : "Overview";
  const hide = ko ? "HUD 숨기기 (H)" : "Hide HUD (H)";
  const show = ko ? "HUD 표시 (H)" : "Show HUD (H)";
  const hudAction = clean
    ? ko
      ? "지도만 보기 종료"
      : "Exit map-only view"
    : props.overlay
      ? hide
      : show;
  const fleet = ko ? "로봇 목록" : "Robot list",
    settings = ko ? "화면 설정" : "Display settings";
  const full = expanded
    ? ko
      ? "전체화면 종료"
      : "Exit fullscreen"
    : ko
      ? "전체화면"
      : "Fullscreen";
  const reset = ko ? "시점 초기화" : "Reset view";
  const held = rows.filter((r) => r.phase === "held");
  const nextHeld = held.find((r) => r.slot > slot) ?? held[0];
  const carrying = rows.filter((r) => r.phase === "carry").length;
  const charging = rows.filter((r) => r.phase === "charge");
  const center = frame && isCenterFrame(frame);
  const fc = !!frame && isFulfillment(frame);
  const fleetName = fc ? (ko ? "로봇" : "Robots") : "AMR";
  const handling = rows.filter((r) =>
    ["lift", "engage", "pick", "place"].includes(r.phase),
  ).length;
  function toggleHud() {
    setPanel(null);
    if (clean) setClean(false);
    else props.toggleOverlay();
  }
  useLayoutEffect(() => {
    if (!panel) return;
    const trigger = opener.current;
    drawer.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
    return () => trigger?.focus({ preventScroll: true });
  }, [panel]);
  useLayoutEffect(() => {
    if (expanded) root.current?.focus({ preventScroll: true });
  }, [expanded]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element && e.target.closest("dialog")) ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        e.repeat
      )
        return;
      if (expanded && e.key === "Tab") {
        const controls = root.current!.querySelectorAll<HTMLElement>(
          "button:enabled, select:enabled, input:enabled, summary, [tabindex='0']",
        );
        const first = controls[0],
          last = controls[controls.length - 1];
        if (e.shiftKey && (e.target === first || e.target === root.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && e.target === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === "Escape") {
        if (panel) setPanel(null);
        else if (mobileOpen) setMobileOpen(false);
        else if (props.dismissNode) props.dismissNode();
        else if (expanded) expand(false);
        else if (clean) setClean(false);
        return;
      }
      if (
        (e.target instanceof Element && e.target.closest(".rail-training")) ||
        (e.target instanceof HTMLInputElement &&
          (e.target.type !== "range" || e.key.startsWith("Arrow"))) ||
        e.target instanceof HTMLSelectElement ||
        root.current!.getBoundingClientRect().bottom < 100
      )
        return;
      if (inspecting) return;
      if (e.code === "KeyH") toggleHud();
      if (!frame || !count) return;
      if (
        !props.operations &&
        e.code === "Space" &&
        !(e.target instanceof HTMLButtonElement) &&
        (e.target === document.body || root.current!.contains(e.target as Node))
      ) {
        e.preventDefault();
        props.transport.pause();
      }
      if (e.code === "KeyF") props.toggleFollow();
      if (mode === "3D" && e.code === "KeyC") props.toggleLow();
      if (e.code === "KeyI") props.plan.toggle("labels");
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        if (e.key === "ArrowLeft") previous();
        else next();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function togglePanel(which: typeof panel, trigger: HTMLElement) {
    opener.current = trigger;
    setPanel(panel === which ? null : which);
  }
  const modes = (
    <div
      className={props.operations ? "oh-switch ops-views" : "oh-switch"}
      role="group"
      aria-label={ko ? "지도 보기" : "Map view"}
    >
      {mapViews.map(([m, Icon, korean, english]) => {
        if (!props.operations && (m === "graph" || m === "list")) return null;
        return (
          <button
            key={m}
            type="button"
            onClick={() => {
              setPanel(null);
              props.view(m);
            }}
            aria-pressed={mode === m}
          >
            {!narrow && <Icon size={14} />}
            {ko ? korean : english}
          </button>
        );
      })}
    </div>
  );
  const toolbar = !clean && (
    <PlanToolbar
      inspecting={inspecting}
      operating={!!props.operations}
      modes={narrow ? undefined : modes}
      ko={ko}
      plan={props.plan}
      spatial={mode === "3D"}
      follow={follow}
      fit={props.fit}
      track={props.toggleFollow}
      open={rail}
      toggle={() => setRail(!rail)}
    />
  );
  const detail =
    frame && row && !frame.noSelection ? (
      <SelectedRobot
        liveRobot={props.operations?.robot}
        frame={frame}
        row={row}
        ko={ko}
        previous={previous}
        next={next}
      />
    ) : null;
  const sidebar = !clean && rail && (
    <ControlRail
      operationalSidebar={props.operations?.sidebar}
      tab={railTab}
      onTab={setRailTab}
      trainingSettings={
        props.trainingSettings == null ? null : (
          <>
            {!props.operations && props.sources}
            {props.trainingSettings}
          </>
        )
      }
      frame={frame}
      ko={ko}
      rows={rows}
      slot={slot}
      detail={detail}
      select={(i) => {
        select(i);
        setMobileOpen(false);
      }}
      close={() => setRail(false)}
    />
  );
  const viewportTitle = props.operations
    ? ko
      ? "운영 관제"
      : "Operations"
    : props.trainingSettings == null
      ? ko
        ? "기록 재생"
        : "Replay"
      : ko
        ? "정책 실험"
        : "Experiment";
  return (
    <div
      className="amr-hud control-hud font-sans text-xs font-medium tabular-nums"
      ref={root}
      tabIndex={-1}
      data-view={mode}
      lang={ko ? "ko" : "en"}
      data-expanded={expanded}
      data-clean={clean}
      data-overlay={!clean && props.overlay}
      role="region"
      aria-label={viewportTitle}
    >
      {expanded && (
        <div className="absolute right-2 bottom-14 z-50 rounded-lg bg-white/95 dark:bg-black/90 px-2 py-1 pointer-events-none">
          <OperationsAlarms compact />
        </div>
      )}
      {!clean && (
        <WorkspaceOverview expanded={expanded}>
          <button
            type="button"
            className="control-map-card"
            disabled={!pickMap}
            aria-haspopup="dialog"
            onClick={pickMap}
            aria-label={
              (ko ? "맵 선택" : "Select map") +
              " · " +
              (props.mapName ?? frame?.scene ?? "—")
            }
            title={props.mapName ?? frame?.scene}
          >
            <Map size={14} />
            <strong>{props.mapName ?? frame?.scene ?? "—"}</strong>
            {pickMap && <ChevronDown size={14} />}
          </button>
          <ControlMetrics
            rows={rows}
            clip={clip}
            tick={frame?.tick ?? 0}
            ko={ko}
            live={props.operations?.metrics}
          />
          {props.mapActions}
        </WorkspaceOverview>
      )}
      <div className="oh-stage">
        <div className="oh-pane">
          <div
            className="oh-top control-header"
            role="group"
            aria-label={viewportTitle}
          >
            {!clean && (
              <span className="control-title text-xs font-bold tracking-tight">
                {ko ? "지도 관제" : "Map controls"}
              </span>
            )}

            <div className="oh-training">{props.training}</div>
            {!clean && narrow && modes}
            {toolbar}
            <div className="oh-actions">
              {!clean && !inspecting && (
                <button
                  title={settings}
                  aria-label={settings}
                  aria-expanded={panel === "settings"}
                  onClick={(e) => togglePanel("settings", e.currentTarget)}
                >
                  <Settings2 size={15} />
                </button>
              )}
              {!inspecting && (
                <button
                  title={hudAction}
                  aria-label={hudAction}
                  onClick={toggleHud}
                >
                  {clean || !props.overlay ? (
                    <Eye size={15} />
                  ) : (
                    <EyeOff size={15} />
                  )}
                </button>
              )}
              <button
                title={full}
                aria-label={full}
                onClick={() => expand(!expanded)}
              >
                {expanded ? <Minimize size={15} /> : <Maximize size={15} />}
              </button>
            </div>
          </div>
          <div
            className="oh-field"
            data-hud-input={hudInput}
            onPointerEnter={pointerInput}
            onPointerLeave={pointerInput}
            onPointerDownCapture={pointerInput}
            onFocusCapture={(event) => {
              if (event.target.matches(":focus-visible"))
                setHudInput("keyboard");
            }}
            onKeyDownCapture={() => setHudInput("keyboard")}
          >
            {props.surface}
            {!clean && !inspecting && frame && (
              <div className="control-readouts">
                {(center || fc) && mode === "control" && (
                  <ModelLegend ko={ko} fc={fc} />
                )}
                <div className="control-indicator">
                  {props.transport.fps > 0 &&
                    (live || (!props.transport.stopped && clip)) && (
                      <b>{props.transport.fps} FPS</b>
                    )}
                  <span className="control-count">
                    {fc
                      ? ko
                        ? count + "대"
                        : count + " robots"
                      : count + " AMR"}
                  </span>
                  {mode === "3D" ? (
                    <button
                      title={lowTitle + " (C)"}
                      aria-pressed={props.low}
                      onClick={props.toggleLow}
                    >
                      <Camera size={13} /> {lowTitle}
                    </button>
                  ) : (
                    <span>{props.plan.zoom}%</span>
                  )}
                  {!props.operations && !props.overlay && (!rail || narrow) && (
                    <button
                      className="control-detail"
                      onClick={() => {
                        setRailTab("fleet");
                        setRail(true);
                      }}
                    >
                      {row?.vehicle?.id ?? "AMR " + number(slot + 1)} ·{" "}
                      {ko ? "상세" : "Details"}
                    </button>
                  )}
                </div>
              </div>
            )}
            {!clean &&
              !inspecting &&
              props.overlay &&
              frame &&
              (live || (row && robot)) && (
                <div className="oh-overlay">
                  <div className="oh-summary">
                    <span>
                      <Truck size={16} /> {fleetName} <b>{count}</b>
                    </span>
                    {live ? (
                      <>
                        <span>
                          <Forklift size={16} />
                          {ko ? "작업 중" : "Working"} <b>{live.working}</b>
                        </span>
                        <span className="oh-charge">
                          <BatteryCharging size={16} />
                          {ko ? "충전" : "Charging"} <b>{live.charging}</b>
                        </span>
                      </>
                    ) : demo ? (
                      <>
                        <span>
                          <Forklift size={16} />
                          {ko ? "운반" : "Haul"} <b>{carrying}</b>
                        </span>
                        <span>
                          <MoveDown size={16} />
                          {ko ? "하역" : "Handling"} <b>{handling}</b>
                        </span>
                        {(center || fc) && (
                          <span className="oh-charge">
                            <BatteryCharging size={16} />
                            {ko ? "충전" : "Charging"} <b>{charging.length}</b>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="oh-scene">
                        {props.context} · {frame.scene}
                      </span>
                    )}
                    <span>
                      <CircleCheck size={16} />
                      {ko ? "완료" : "Done"} <b>{done}</b>
                    </span>
                    {nextHeld && (
                      <button
                        className="oh-danger"
                        title={
                          ko
                            ? "다음 지원 대기 로봇 추적"
                            : "Follow next held robot"
                        }
                        onClick={() => select(nextHeld.slot)}
                      >
                        <AlertTriangle size={15} />
                        {ko ? "지원 대기" : "Held"} {held.length}
                      </button>
                    )}
                  </div>
                  {!live && (
                    <div className="oh-time">
                      <Timer size={16} />
                      <span>{ko ? "남은 시간" : "Time left"}</span>
                      <b>{clock(frame.limit - frame.tick, true)}</b>
                    </div>
                  )}
                  {count > 0 && (
                    <div className="oh-radar">
                      <ObserverMinimap
                        frame={frame}
                        slot={slot}
                        select={select}
                        ko={ko}
                      />
                      <small>N ↑</small>
                    </div>
                  )}
                  {detail}
                  <div className="oh-camera">
                    <button
                      title={fleet}
                      aria-label={fleet}
                      aria-expanded={
                        live ? rail && railTab === "fleet" : panel === "fleet"
                      }
                      onClick={(e) => {
                        if (live) {
                          setRailTab("fleet");
                          setRail(true);
                        } else togglePanel("fleet", e.currentTarget);
                      }}
                    >
                      <List size={16} />
                      <span>{fleet}</span>
                    </button>
                    <button
                      title={overview}
                      aria-label={overview}
                      aria-pressed={!follow}
                      onClick={props.fit}
                    >
                      <Map size={16} />
                      <span>{overview}</span>
                    </button>
                    <button
                      title={target + " (F)"}
                      aria-label={target}
                      aria-pressed={follow}
                      onClick={props.toggleFollow}
                    >
                      <Focus size={16} />
                      <span>{ko ? "추적 시점" : "Follow"}</span>
                    </button>
                    <button
                      title={reset}
                      aria-label={reset}
                      onClick={mode === "3D" ? props.reset : props.fit}
                    >
                      <RotateCcw size={16} />
                      <span>{reset}</span>
                    </button>
                  </div>
                </div>
              )}
            {!clean && props.notice}
            {panel && (
              <aside
                className="oh-panel"
                ref={drawer}
                aria-label={panel === "fleet" ? fleet : settings}
              >
                <div className="oh-heading">
                  <strong>{panel === "fleet" ? fleet : settings}</strong>
                  <button
                    aria-label={ko ? "닫기" : "Close"}
                    onClick={() => setPanel(null)}
                  >
                    <X size={17} />
                  </button>
                </div>
                {panel === "fleet" ? (
                  <FleetRoster
                    rows={rows}
                    ko={ko}
                    slot={slot}
                    select={(i) => {
                      select(i);
                      setPanel(null);
                    }}
                  />
                ) : (
                  <div className="oh-options">
                    {props.has3D && (
                      <label>
                        {ko ? "3D 화질" : "3D quality"}
                        <select
                          value={props.quality}
                          onChange={(e) =>
                            props.setQuality(e.target.value as Quality)
                          }
                        >
                          {(
                            ["auto", "high", "balanced", "performance"] as const
                          ).map((q, i) => (
                            <option key={q} value={q}>
                              {
                                (ko
                                  ? ["자동", "높음", "균형", "성능"]
                                  : [
                                      "Auto",
                                      "High",
                                      "Balanced",
                                      "Performance",
                                    ])[i]
                              }
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button onClick={props.rate}>
                      {ko ? "목표 프레임" : "Frame limit"}{" "}
                      <b>{props.cap} FPS</b>
                    </button>
                    <button
                      aria-pressed={props.overlay}
                      onClick={props.toggleOverlay}
                    >
                      <Layers size={16} /> {ko ? "시연 HUD" : "Demo HUD"}
                    </button>
                    <button
                      onClick={() => {
                        setPanel(null);
                        setClean(true);
                      }}
                    >
                      <EyeOff size={16} /> {ko ? "지도만 보기" : "Map only"}
                    </button>
                    {mode === "3D" && (
                      <button
                        disabled={!frame}
                        aria-pressed={props.low}
                        onClick={props.toggleLow}
                      >
                        <Camera size={16} />
                        {lowTitle} (C)
                      </button>
                    )}
                    {demo && (
                      <>
                        <b>{ko ? "시연 장면 이동" : "Demo chapters"}</b>
                        <div className="oh-chapters">
                          {(fc ? fcChapters : chapters).map(
                            ({ id, Icon, ko: korean, en }) =>
                              (fc || center || id <= 4) && (
                                <button
                                  key={id}
                                  onClick={() => {
                                    props.jump(id);
                                    setPanel(null);
                                  }}
                                >
                                  <Icon size={15} />
                                  {ko ? korean : en}
                                </button>
                              ),
                          )}
                        </div>
                      </>
                    )}
                    {fc && (
                      <>
                        <button type="button" onClick={saveFulfillment}>
                          <Download size={16} />
                          {ko
                            ? "맵 및 시나리오 JSON 저장"
                            : "Save map and scenarios (JSON)"}
                        </button>
                        <span>
                          {ko
                            ? "FC-100 · R10·R11 작업자 각 2명 · AGV 충전기 6개"
                            : "FC-100 · 2 operators each at R10 and R11 · 6 AGV chargers"}
                        </span>
                      </>
                    )}
                    {robot && !props.operations && (
                      <span>
                        {row?.vehicle?.id ?? "AMR " + number(slot + 1)} ·{" "}
                        {robot.x.toFixed(2)}, {robot.y.toFixed(2)} m ·{" "}
                        {["N", "E", "S", "W"][robot.heading]}
                      </span>
                    )}
                    <span>
                      {props.backend} · {props.source}
                    </span>
                    <div className="oh-shortcuts">
                      <span>
                        {!props.operations && <kbd>Space</kbd>}{" "}
                        {!props.operations &&
                          (ko ? "재생·정지" : "Play / pause")}
                      </span>
                      <span>
                        <kbd>← →</kbd> {ko ? "로봇 선택" : "Select robot"}
                      </span>
                      <span>
                        <kbd>F</kbd> {ko ? "추적" : "Follow"}
                      </span>
                      <span>
                        <kbd>H</kbd> HUD
                      </span>
                    </div>
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
        {sidebar}
      </div>
      {!clean && !props.operations && (
        <TransportBar
          ko={ko}
          frame={frame}
          clip={clip}
          trainingOpen={
            props.trainingSettings == null
              ? undefined
              : rail && railTab === "training"
          }
          openTraining={() => {
            setPanel(null);
            setRailTab("training");
            setRail(true);
            requestAnimationFrame(() => {
              const settings =
                root.current?.querySelector<HTMLElement>(".rail-training");
              if (settings) {
                settings.scrollTop = 0;
                settings.focus({ preventScroll: true });
              }
            });
          }}
          deliveries={schedule?.[slot]}
          backend={props.backend}
          {...props.transport}
        />
      )}
    </div>
  );
}
