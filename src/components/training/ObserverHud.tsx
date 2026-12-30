import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import {
  AlertTriangle,
  Camera,
  Gauge,
  ScanLine,
  Boxes,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Eye,
  EyeOff,
  Focus,
  LocateFixed,
  Map,
  Navigation2,
  Package,
  Pause,
  Play,
  RotateCcw,
  Rows3,
  ScanEye,
  ShoppingCart,
  Target,
  Truck,
  X,
} from "lucide-react";
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { ObserverMinimap } from "./ObserverMinimap.tsx";
import {
  deliverySchedule,
  observerStats,
  replaySpeed,
  type ObserverRow,
} from "./observerStats.ts";
import "./observer.css";

const number = (value: number) => String(value).padStart(2, "0");
function clock(ticks: number) {
  const secs = Math.ceil(ticks / 10);
  return number(Math.floor(secs / 60)) + ":" + number(secs % 60);
}
const icons = [Truck, ShoppingCart, Rows3, Boxes, Package];
const names = ["", "Cart", "Rack", "Pallet", "Box"];
const phaseText = {
  active: ["운용", "Active"],
  empty: ["빈 차", "Empty"],
  engage: ["접촉", "Dock"],
  lift: ["승강", "Hoist"],
  carry: ["운반", "Transit"],
  pick: ["상차", "Pick"],
  place: ["하차", "Place"],
  held: ["지원 대기", "Held"],
};
function state(row: ObserverRow, ko: boolean) {
  if (row.phase === "carry" && row.kind)
    return ko
      ? ["", "대차", "랙", "팔레트", "상자"][row.kind]
      : names[row.kind];
  return phaseText[row.phase][ko ? 0 : 1];
}
type HudProps = {
  ko: boolean;
  surface: ReactNode;
  meter?: ReactNode;
  frame: TrainingFrame | null | undefined;
  clip?: Trajectory;
  slot: number;
  source: string;
  detail: string;
  context?: string;
  mode: "2D" | "3D";
  backend: string;
  cap: number;
  ids: boolean;
  toggleIds: () => void;
  low: boolean;
  toggleLow: () => void;
  clean: boolean;
  setClean: (value: boolean) => void;
  fps: number;
  stopped: boolean;
  follow: boolean;
  select: (i: number) => void;
  toggleFollow: () => void;
  jump: (i: number) => void;
  seek: (tick: number) => void;
  pause: () => void;
  fit: () => void;
  view: (mode: "2D" | "3D") => void;
  rate: () => void;
  close: () => void;
};

function Roster({
  rows,
  slot,
  ko,
  group,
  select,
}: {
  rows: ObserverRow[];
  slot: number;
  ko: boolean;
  group: string;
  select: (i: number) => void;
}) {
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [slot, rows.length]);
  return (
    <div
      className={"oh-roster oh-" + group}
      role="group"
      aria-label={"Fleet " + group}
    >
      <div className="oh-legend">
        <b>FLEET {group}</b>
        <span>{ko ? "상태" : "Status"}</span>
        <span>{ko ? "완료" : "Done"}</span>
      </div>
      <div className="oh-list">
        {rows.map((row) => {
          const chosen = row.slot === slot,
            held = row.phase === "held";
          const Icon = held ? AlertTriangle : icons[row.kind];
          const label = state(row, ko);
          return (
            <button
              type="button"
              key={row.slot}
              className="oh-row"
              ref={chosen ? active : null}
              aria-pressed={chosen}
              data-held={held}
              aria-label={
                "AMR " +
                number(row.slot + 1) +
                " · " +
                label +
                " · " +
                (ko ? "완료 " : "Done ") +
                row.jobs
              }
              onClick={() => select(row.slot)}
            >
              <strong>
                <i>
                  <Navigation2
                    size={12}
                    fill="currentColor"
                    style={{
                      transform:
                        "rotate(" + (90 - (row.yaw * 180) / Math.PI) + "deg)",
                    }}
                  />
                </i>
                {number(row.slot + 1)}
              </strong>
              <span
                className="oh-load"
                data-phase={row.phase}
                data-kind={row.kind}
              >
                <Icon size={14} />
                {label}
              </span>
              <b>{row.jobs}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ObserverHud(props: HudProps) {
  const { frame, clip, slot, ko, mode, follow, select, stopped } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const keyboard = useRef<HTMLDivElement>(null);
  const { clean, setClean } = props;
  const schedule = useMemo(
    () => (clip?.kind === "preview" ? deliverySchedule(clip) : undefined),
    [clip],
  );
  const rows = frame && !clean ? observerStats(frame, schedule) : [];
  const count = frame?.robots.length ?? 0;
  const split = Math.ceil(rows.length / 2),
    left = rows.slice(0, split),
    right = rows.slice(split);
  const sum = (group: ObserverRow[]) => group.reduce((a, r) => a + r.jobs, 0);
  const doneA = sum(left),
    doneB = sum(right);
  const row = rows[slot],
    robot = frame?.robots[slot],
    demo = !!schedule;
  const speed = clip && frame ? replaySpeed(clip, frame.tick, slot) : undefined;
  const showIds = ko ? "로봇 번호 표시" : "Vehicle IDs";
  const lowTitle = ko ? "현장 시점" : "Floor camera";
  const previous = () => select((slot + count - 1) % count);
  const next = () => select((slot + 1) % count);
  const target = ko ? "선택 로봇 추적" : "Follow robot",
    overview = ko ? "전체 지도" : "Overview";
  const close = ko ? "관전 종료" : "Exit HUD";
  const hide = ko ? "HUD 숨기기 (H)" : "Hide HUD (H)";
  const show = ko ? "HUD 표시 (H)" : "Show HUD (H)";
  const status =
    props.source + (stopped && clip ? (ko ? " · 일시정지" : " · PAUSED") : "");
  const paused = stopped
    ? ko
      ? "화면 재생"
      : "Resume view"
    : ko
      ? "화면 일시정지"
      : "Pause view";
  useLayoutEffect(() => {
    const el = dialog.current!;
    const prior = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.documentElement.style.overflow = prior;
    };
  }, []);
  // The control that hid the HUD disappears. Return keyboard focus to the
  // stable surface so arrows and the HUD toggle work in either view.
  useLayoutEffect(() => {
    keyboard.current?.focus({ preventScroll: true });
  }, [clean]);
  function score(group: string, done: number) {
    const fleet = group === "A" ? left : right;
    const planned =
      schedule && fleet.reduce((n, r) => n + schedule[r.slot].length, 0);
    return (
      <div className={"oh-score oh-" + group}>
        <div>
          <b>FLEET {group}</b>
          <span>
            {ko
              ? demo
                ? "운반 완료"
                : "주문 완료"
              : demo
                ? "Deliveries"
                : "Jobs"}
          </span>
        </div>
        <strong>
          {frame ? number(done) : "—"}
          {!!planned && <small> / {planned}</small>}
        </strong>
        {!!planned && (
          <i
            className="oh-score-progress"
            style={{ transform: "scaleX(" + done / planned + ")" }}
          />
        )}
      </div>
    );
  }
  const held = rows.filter((r) => r.phase === "held");
  const carrying = rows.filter((r) => r.phase === "carry").length;
  const docked = rows.filter((r) =>
    ["lift", "engage", "pick", "place"].includes(r.phase),
  ).length;
  return (
    <dialog
      ref={dialog}
      className="amr-hud"
      data-clean={clean}
      aria-label={ko ? "AMR 관전 HUD" : "AMR observer HUD"}
      onCancel={(e) => {
        e.preventDefault();
        props.close();
      }}
      onKeyDown={(e) => {
        if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
        if (e.nativeEvent.isComposing) return;
        if (e.code === "KeyH" || e.key.toLowerCase() === "h") {
          e.preventDefault();
          if (!e.repeat) setClean(!clean);
          return;
        }
        if (!frame || e.target instanceof HTMLInputElement) return;
        if (mode === "3D" && !e.repeat) {
          if (e.code === "KeyC") props.toggleLow();
          if (e.code === "KeyI" && !follow) props.toggleIds();
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          previous();
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          next();
        }
        if ((e.code === "KeyF" || e.key.toLowerCase() === "f") && !e.repeat)
          props.toggleFollow();
      }}
    >
      <div className="oh-layout" ref={keyboard} tabIndex={-1}>
        {!clean && (
          <>
            <div className="oh-top">
              <div className="oh-brand">
                <ScanEye size={27} />
                <div>
                  <b>
                    AMR <em>OBSERVER</em>
                  </b>
                  <span>{status}</span>
                </div>
              </div>
              <div className="oh-board">
                {score("A", doneA)}
                <div className="oh-timer">
                  <span>{ko ? "남은 시간" : "TIME LEFT"}</span>
                  <strong>{frame ? clock(frame.limit - frame.tick) : "—"}</strong>
                </div>
                {score("B", doneB)}
              </div>
              <div className="oh-actions">
                <div className="oh-switch">
                  {(["2D", "3D"] as const).map((m) => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => props.view(m)}
                      aria-pressed={mode === m}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  title={hide}
                  aria-label={hide}
                  onClick={() => setClean(true)}
                >
                  <EyeOff size={17} />
                </button>
                <button
                  type="button"
                  aria-label={close}
                  title={close + " (Esc)"}
                  onClick={props.close}
                >
                  <X size={19} />
                </button>
              </div>
            </div>
            <Roster rows={left} group="A" slot={slot} ko={ko} select={select} />
            <Roster rows={right} group="B" slot={slot} ko={ko} select={select} />
          </>
        )}
        <div className="oh-stage">
          {props.surface}
          {frame && !clean && (
            <>
              <div className={"oh-summary" + (demo ? " oh-demo" : "")}>
                <span>
                  <i />
                  {rows.length} AMR
                </span>
                {demo ? (
                  <>
                    <span>
                      {ko ? "운반" : "Haul"} <b>{carrying}</b>
                    </span>
                    <span>
                      {ko ? "하역·승강" : "Handling"} <b>{docked}</b>
                    </span>
                  </>
                ) : (
                  <span className={held.length ? "oh-danger" : ""}>
                    {ko ? "지원 대기" : "Held"} <b>{held.length}</b>
                  </span>
                )}
                <span>
                  {ko ? "총 완료" : "Done"} <b>{doneA + doneB}</b>
                </span>
              </div>
              {props.meter}
              <div className="oh-camera">
                {mode === "3D" && (
                  <>
                    {!follow && (
                      <button
                        type="button"
                        className="oh-id-button"
                        aria-label={showIds}
                        title={showIds + " (I)"}
                        aria-pressed={props.ids}
                        onClick={props.toggleIds}
                      >
                        ID
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={lowTitle}
                      title={lowTitle + " (C)"}
                      aria-pressed={props.low}
                      onClick={props.toggleLow}
                    >
                      <Camera size={16} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  title={(follow ? overview : target) + " (F)"}
                  aria-label={follow ? overview : target}
                  onClick={props.toggleFollow}
                >
                  {follow ? <Map size={14} /> : <Focus size={14} />}
                  <span>{follow ? overview : target}</span>
                </button>
                <button
                  type="button"
                  title={ko ? "시점 초기화" : "Reset view"}
                  aria-label={ko ? "시점 초기화" : "Reset view"}
                  onClick={props.fit}
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </>
          )}
          {clean && (
            <div className="oh-clean">
              <button
                type="button"
                aria-label={show}
                title={show}
                onClick={() => setClean(false)}
              >
                <Eye size={18} />
              </button>
              <button
                type="button"
                aria-label={close}
                title={close}
                onClick={props.close}
              >
                <X size={18} />
              </button>
            </div>
          )}
        </div>
        {!clean && (
          <>
            <div className="oh-bottom">
              {frame && row && robot ? (
                <>
                  <div className="oh-radar">
                    <ObserverMinimap
                      frame={frame}
                      slot={slot}
                      select={select}
                      ko={ko}
                    />
                    <small>N ↑</small>
                    <ScanLine className="oh-scan" size={14} />
                  </div>
                  <div className={"oh-focus oh-" + (slot < split ? "A" : "B")}>
                    <div className="oh-subject">
                      <button
                        type="button"
                        aria-label={ko ? "이전 로봇" : "Previous robot"}
                        title="←"
                        onClick={previous}
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <div>
                        <span>{follow ? "TRACKING" : "SELECTED"}</span>
                        <strong>AMR {number(slot + 1)}</strong>
                      </div>
                      <button
                        type="button"
                        aria-label={ko ? "다음 로봇" : "Next robot"}
                        title="→"
                        onClick={next}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                    <div className="oh-facts">
                      <b className={robot.held ? "oh-danger" : ""}>
                        {demo ? props.detail : state(row, ko)}
                      </b>
                      <span>
                        <Navigation2
                          size={12}
                          style={{
                            transform:
                              "rotate(" + (90 - (row.yaw * 180) / Math.PI) + "deg)",
                          }}
                        />
                        {["N", "E", "S", "W"][robot.heading]}
                      </span>
                      {speed !== undefined && (
                        <span
                          className="oh-speed"
                          title={
                            ko
                              ? "기록된 0.1초 구간의 이동 속도"
                              : "Speed over the recorded 0.1 s interval"
                          }
                        >
                          <Gauge size={14} />
                          <strong>{speed.toFixed(2)}</strong> m/s
                        </span>
                      )}
                      <span>
                        <LocateFixed size={13} />
                        {robot.x.toFixed(2)}, {robot.y.toFixed(2)} m
                      </span>
                      <span>
                        <Target size={13} />
                        {ko ? "목표" : "Goal"} {robot.goal.join(", ")}
                      </span>
                      <span>
                        {ko ? "완료" : "Done"} <strong>{row.jobs}</strong>
                      </span>
                    </div>
                  </div>
                  {demo ? (
                    <div className="oh-jumps">
                      {[1, 2, 3, 4].map((k) => {
                        const Icon = icons[k];
                        return (
                          <button
                            type="button"
                            data-kind={k}
                            key={k}
                            onClick={() => props.jump(k)}
                            title={
                              k === 4
                                ? ko
                                  ? "상자 픽앤플레이스"
                                  : "Carton pick & place"
                                : undefined
                            }
                          >
                            <Icon size={16} />
                            {ko
                              ? ["", "대차", "이동식 랙", "팔레트", "상자 이송"][k]
                              : ["", "Cart", "Rack", "Pallet", "Pick & place"][k]}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="oh-live">
                      <b>{props.context}</b>
                      <span>{frame.scene}</span>
                      {held.length > 0 && (
                        <button
                          className="oh-danger"
                          type="button"
                          onClick={() => select(held[0].slot)}
                        >
                          <AlertTriangle size={15} />
                          AMR {number(held[0].slot + 1)}
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="oh-idle">{props.context}</div>
              )}
            </div>
            <div className="oh-bar">
              <button
                type="button"
                aria-label={paused}
                title={paused}
                onClick={props.pause}
                disabled={!frame}
              >
                {stopped ? (
                  <Play size={16} fill="currentColor" />
                ) : (
                  <Pause size={16} fill="currentColor" />
                )}
              </button>
              <span>{frame ? (frame.tick / 10).toFixed(1) + " s" : "—"}</span>
              {clip && frame ? (
                <div className={"oh-timeline oh-" + (slot < split ? "A" : "B")}>
                  <div className="oh-track" aria-hidden="true">
                    <i
                      style={{ width: (100 * frame.tick) / clip.periodTicks + "%" }}
                    />
                    {schedule?.[slot]?.map((tick, j) => (
                      <span
                        key={j}
                        style={{ left: (100 * tick) / clip.periodTicks + "%" }}
                      />
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label={ko ? "재생 시점" : "Timeline"}
                    aria-valuetext={
                      (frame.tick / 10).toFixed(1) + (ko ? "초" : " seconds")
                    }
                    min={0}
                    step={0.1}
                    max={clip.periodTicks}
                    value={frame.tick}
                    onChange={(e) => props.seek(Number(e.target.value))}
                  />
                </div>
              ) : (
                <div className="oh-progress">
                  <i
                    style={{
                      width: frame ? (frame.tick / frame.limit) * 100 + "%" : "0%",
                    }}
                  />
                </div>
              )}
              <span>{frame ? frame.limit / 10 + " s" : "—"}</span>
              <span className="oh-gpu">
                <CircleDot size={12} />
                {props.backend}
                {clip && !stopped && props.fps > 0
                  ? " · " + props.fps + " fps"
                  : ""}
              </span>
              <button
                type="button"
                title={ko ? "목표 프레임 전환" : "Switch target frame rate"}
                onClick={props.rate}
              >
                {props.cap} FPS
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
