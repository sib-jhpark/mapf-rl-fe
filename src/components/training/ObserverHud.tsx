import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  Camera,
  Boxes,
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
  BatteryCharging,
  PackageCheck,
  Warehouse,
} from "lucide-react";
import { isCenterFrame } from "./centerDemo.ts";
import type { Quality } from "./quality.ts";
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { ObserverMinimap } from "./ObserverMinimap.tsx";
import { deliverySchedule, observerStats } from "./observerStats.ts";
import { FleetRoster, SelectedRobot } from "./FleetRoster.tsx";
import { TransportBar, clock, type Transport } from "./TransportBar.tsx";
import "./observer.css";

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
type HudProps = {
  ko: boolean;
  surface: ReactNode;
  notice: ReactNode;
  transport: Transport;
  frame: TrainingFrame | null | undefined;
  clip?: Trajectory;
  slot: number;
  source: string;
  context?: string;
  mode: "2D" | "3D";
  backend: string;
  cap: number;
  reset: () => void;
  ids: boolean;
  toggleIds: () => void;
  low: boolean;
  toggleLow: () => void;
  clean: boolean;
  setClean: (value: boolean) => void;
  follow: boolean;
  select: (i: number) => void;
  toggleFollow: () => void;
  jump: (i: number) => void;
  fit: () => void;
  view: (mode: "2D" | "3D") => void;
  rate: () => void;
  sources: ReactNode;
  training: ReactNode;
  quality: Quality;
  setQuality: (q: Quality) => void;
};

export function ObserverHud(props: HudProps) {
  const { frame, clip, slot, ko, mode, follow, select } = props;
  const root = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [panel, setPanel] = useState<"fleet" | "settings" | null>(null);
  const [expanded, expand] = useState(false);
  const { clean, setClean } = props;
  const schedule = useMemo(
    () => (clip?.kind === "preview" ? deliverySchedule(clip) : undefined),
    [clip],
  );
  const rows = useMemo(
    () => (frame && !clean ? observerStats(frame, schedule) : []),
    [frame, clean, schedule],
  );
  const count = frame?.robots.length ?? 0;
  const done = rows.reduce((n, r) => n + r.jobs, 0);
  const row = rows[slot],
    robot = frame?.robots[slot],
    demo = !!schedule;
  const showIds = ko ? "로봇 번호 표시" : "Vehicle IDs";
  const lowTitle = ko ? "현장 시점" : "Floor camera";
  const previous = () => select((slot + count - 1) % count);
  const next = () => select((slot + 1) % count);
  const target = ko ? "선택 로봇 추적" : "Follow robot",
    overview = ko ? "전체 지도" : "Overview";
  const hide = ko ? "HUD 숨기기 (H)" : "Hide HUD (H)";
  const show = ko ? "HUD 표시 (H)" : "Show HUD (H)";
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
  const handling = rows.filter((r) =>
    ["lift", "engage", "pick", "place"].includes(r.phase),
  ).length;
  function toggleHud() {
    setPanel(null);
    setClean(!clean);
    root.current?.focus({ preventScroll: true });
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
    if (!expanded) return;
    const doc = document.documentElement,
      prior = doc.style.overflow;
    doc.style.overflow = "hidden";
    root.current?.focus({ preventScroll: true });
    return () => {
      doc.style.overflow = prior;
    };
  }, [expanded]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        e.repeat
      )
        return;
      if (expanded && e.key === "Tab") {
        const controls = root.current!.querySelectorAll<HTMLElement>(
          "button:enabled, select, input, [tabindex='0']",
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
        else if (expanded) expand(false);
        else if (clean) setClean(false);
        return;
      }
      if (
        (e.target instanceof HTMLInputElement &&
          (e.target.type !== "range" || e.key.startsWith("Arrow"))) ||
        e.target instanceof HTMLSelectElement ||
        root.current!.getBoundingClientRect().bottom < 100
      )
        return;
      if (e.code === "KeyH") toggleHud();
      if (!frame) return;
      if (
        e.code === "Space" &&
        !(e.target instanceof HTMLButtonElement) &&
        (e.target === document.body || root.current!.contains(e.target as Node))
      ) {
        e.preventDefault();
        props.transport.pause();
      }
      if (e.code === "KeyF") props.toggleFollow();
      if (mode === "3D" && e.code === "KeyC") props.toggleLow();
      if (mode === "3D" && e.code === "KeyI") props.toggleIds();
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
  return (
    <div
      className="amr-hud"
      ref={root}
      tabIndex={-1}
      data-expanded={expanded}
      data-clean={clean}
      role="region"
      aria-label={ko ? "정책 모니터" : "Policy monitor"}
    >
      <div className="oh-top">
        {!clean && props.sources}
        <div className="oh-training">{props.training}</div>
        <div className="oh-actions">
          {!clean && (
            <>
              <div className="oh-switch">
                {(["2D", "3D"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => props.view(m)}
                    aria-pressed={mode === m}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                title={settings}
                aria-label={settings}
                aria-expanded={panel === "settings"}
                onClick={(e) => togglePanel("settings", e.currentTarget)}
              >
                <Settings2 size={17} />
              </button>
            </>
          )}
          <button
            title={clean ? show : hide}
            aria-label={clean ? show : hide}
            onClick={toggleHud}
          >
            {clean ? <Eye size={17} /> : <EyeOff size={17} />}
          </button>
          <button
            title={full}
            aria-label={full}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
      </div>
      {!clean && props.notice}
      <div className="oh-stage">
        {props.surface}
        {!clean && frame && row && robot && (
          <>
            <div className="oh-summary">
              <span>
                <Truck size={16} /> AMR <b>{count}</b>
              </span>
              {demo ? (
                <>
                  <span>
                    <Forklift size={16} />
                    {ko ? "운반" : "Haul"} <b>{carrying}</b>
                  </span>
                  <span>
                    <MoveDown size={16} />
                    {ko ? "하역" : "Handling"} <b>{handling}</b>
                  </span>
                  {center && (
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
                    ko ? "다음 지원 대기 로봇 추적" : "Follow next held robot"
                  }
                  onClick={() => select(nextHeld.slot)}
                >
                  <AlertTriangle size={15} />
                  {ko ? "지원 대기" : "Held"} {held.length}
                </button>
              )}
            </div>
            <div className="oh-time">
              <Timer size={16} />
              <span>{ko ? "남은 시간" : "Time left"}</span>
              <b>{clock(frame.limit - frame.tick, true)}</b>
            </div>
            <div className="oh-radar">
              <ObserverMinimap
                frame={frame}
                slot={slot}
                select={select}
                ko={ko}
              />
              <small>N ↑</small>
            </div>
            <SelectedRobot
              frame={frame}
              clip={clip}
              row={row}
              ko={ko}
              previous={previous}
              next={next}
            />
            <div className="oh-camera">
              <button
                title={fleet}
                aria-label={fleet}
                aria-expanded={panel === "fleet"}
                onClick={(e) => togglePanel("fleet", e.currentTarget)}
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
          </>
        )}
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
                <label>
                  {ko ? "3D 화질" : "3D quality"}
                  <select
                    value={props.quality}
                    onChange={(e) =>
                      props.setQuality(e.target.value as Quality)
                    }
                  >
                    {(["auto", "high", "balanced", "performance"] as const).map(
                      (q, i) => (
                        <option key={q} value={q}>
                          {
                            (ko
                              ? ["자동", "높음", "균형", "성능"]
                              : ["Auto", "High", "Balanced", "Performance"])[i]
                          }
                        </option>
                      ),
                    )}
                  </select>
                </label>
                <button onClick={props.rate}>
                  {ko ? "목표 프레임" : "Frame limit"} <b>{props.cap} FPS</b>
                </button>
                {mode === "3D" && (
                  <>
                    <button
                      disabled={!frame}
                      aria-pressed={props.low}
                      onClick={props.toggleLow}
                    >
                      <Camera size={16} />
                      {lowTitle} (C)
                    </button>
                    <button aria-pressed={props.ids} onClick={props.toggleIds}>
                      {showIds} (I)
                    </button>
                  </>
                )}
                {demo && (
                  <>
                    <b>{ko ? "시연 장면 이동" : "Demo chapters"}</b>
                    <div className="oh-chapters">
                      {chapters.map(
                        ({ id, Icon, ko: korean, en }) =>
                          (center || id <= 4) && (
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
                {robot && (
                  <span>
                    AMR {number(slot + 1)} · {robot.x.toFixed(2)},{" "}
                    {robot.y.toFixed(2)} m ·{" "}
                    {["N", "E", "S", "W"][robot.heading]}
                  </span>
                )}
                <span>
                  {props.backend} · {props.source}
                </span>
                <div className="oh-shortcuts">
                  <span>
                    <kbd>Space</kbd> {ko ? "재생·정지" : "Play / pause"}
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
      {!clean && (
        <TransportBar
          ko={ko}
          frame={frame}
          clip={clip}
          expanded={expanded}
          deliveries={schedule?.[slot]}
          backend={props.backend}
          {...props.transport}
        />
      )}
    </div>
  );
}
