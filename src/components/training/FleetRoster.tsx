import { isFulfillment } from "../../domain/map/fulfillment.ts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Bot,
  MapPin,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Target,
  AlertTriangle,
  Boxes,
  Navigation2,
  Package,
  Rows3,
  Search,
  ShoppingCart,
  Truck,
  BatteryCharging,
  BatteryMedium,
  Forklift,
  BriefcaseConveyorBelt,
} from "lucide-react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import {
  yawToDegrees,
  yawToScreenRotationDegrees,
} from "../../utils/coordinates/coordinates.ts";
import {
  fulfillmentModels,
  robotModels,
  robotSymbols,
  type RobotModel,
} from "../map/robotSymbols.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { speedLabel, accelerationLabel } from "../map/robotMotion.ts";
import { type ObserverRow } from "./observerStats.ts";

const number = (value: number) => String(value).padStart(2, "0");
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
  charge: ["충전 중", "Charging"],
};
function rowModel(row: ObserverRow) {
  return row.robotModel ?? row.vehicle?.type ?? row.equipment?.model ?? "lift";
}
function modelName(row: ObserverRow, ko: boolean) {
  return robotSymbols[rowModel(row)][ko ? "ko" : "en"];
}

function Heading({ yaw }: { yaw: number }) {
  return (
    <svg width="14" height="14" viewBox="-10 -10 20 20" aria-hidden="true">
      <circle
        r="9"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".46"
        strokeWidth="1.5"
      />
      <path
        d="M7 0 L-5 -4 L-3 0 L-5 4 Z"
        fill="currentColor"
        transform={`rotate(${yawToScreenRotationDegrees(yaw)})`}
      />
    </svg>
  );
}

function ModelSymbol({ model }: { model: RobotModel }) {
  return (
    <svg viewBox="-12 -12 24 24" width="14" height="14" aria-hidden="true">
      <path
        d={robotSymbols[model].path}
        fill="currentColor"
        fillOpacity=".1"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ModelLegend({ ko, fc = false }: { ko: boolean; fc?: boolean }) {
  return (
    <div
      className="control-model-key"
      role="group"
      aria-label={ko ? "로봇 기종 범례" : "Robot type legend"}
    >
      {(fc ? fulfillmentModels : robotModels).map((model) => (
        <span key={model}>
          <ModelSymbol model={model} />
          {robotSymbols[model][ko ? "ko" : "en"]}
        </span>
      ))}
    </div>
  );
}

function robotState(row: ObserverRow, ko: boolean) {
  if (row.phase === "carry" && row.kind)
    return ko
      ? ["", "대차", "랙", "팔레트", "상자"][row.kind]
      : names[row.kind];
  return phaseText[row.phase][ko ? 0 : 1];
}
export function FleetRoster({
  rows,
  taskFrame,
  controlFrame,
  detail,
  slot,
  ko,
  select,
}: {
  rows: ObserverRow[];
  taskFrame?: TrainingFrame;
  controlFrame?: TrainingFrame;
  detail?: ReactNode;
  slot: number;
  ko: boolean;
  select: (i: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [onlyHeld, setOnlyHeld] = useState(false);
  const [model, setModel] = useState("all");
  const [collapsed, collapse] = useState<number>();
  const control = !!controlFrame;
  useLayoutEffect(() => collapse(undefined), [slot]);
  const fc = controlFrame ? isFulfillment(controlFrame) : !!rows[0]?.vehicle;
  const assigned = controlFrame?.robots.flatMap((r) =>
    r.robotModel ? [r.robotModel] : [],
  );
  const models = assigned?.length
    ? [...new Set(assigned)]
    : fc
      ? fulfillmentModels
      : robotModels;
  const mixed =
    !!assigned?.length ||
    fc ||
    (controlFrame
      ? isCenterFrame(controlFrame)
      : rows.some((row) => row.equipment));
  const filtered = rows.filter(
    (row) =>
      (!onlyHeld || row.phase === "held") &&
      (!mixed || model === "all" || rowModel(row) === model) &&
      (row.vehicle?.id ?? number(row.slot + 1)).includes(
        query.trim().toUpperCase(),
      ),
  );
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = active.current;
    const list = button?.closest<HTMLElement>(".oh-list");
    if (!button || !list) return;
    const rect = (
        button.closest(".control-entry") ?? button
      ).getBoundingClientRect(),
      box = list.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom)
      list.scrollTop +=
        rect.top - box.top - (control ? 0 : (box.height - rect.height) / 2);
  }, [slot, rows.length, query, onlyHeld, model, control, collapsed]);
  return (
    <div
      className="oh-roster"
      role="group"
      aria-label={ko ? "로봇 목록" : "Robot list"}
    >
      <div className="oh-find">
        <label>
          <Search size={15} />
          <input
            type="search"
            inputMode={fc ? "text" : "numeric"}
            maxLength={fc ? 4 : 3}
            aria-label={ko ? "로봇 번호 검색" : "Find robot by ID"}
            placeholder={ko ? "로봇 ID 검색" : "Search robot ID"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key !== "Enter" ||
                e.nativeEvent.isComposing ||
                filtered.length !== 1
              )
                return;
              // Closing the drawer returns focus to its button. Do not let
              // the same Enter key activate that button a second time.
              e.preventDefault();
              select(filtered[0].slot);
            }}
          />
        </label>
        <button
          type="button"
          aria-pressed={onlyHeld}
          onClick={() => setOnlyHeld(!onlyHeld)}
        >
          <AlertTriangle size={14} />
          {ko ? "지원 대기" : "Held"}{" "}
          {rows.filter((r) => r.phase === "held").length}
        </button>
      </div>
      {mixed && controlFrame ? (
        <div
          className="control-models"
          role="group"
          aria-label={ko ? "로봇 종류" : "Robot type"}
        >
          {(["all", ...models] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={model === value}
              onClick={() => setModel(value)}
            >
              {value === "all" ? (
                ko ? (
                  "전체 로봇"
                ) : (
                  "All robots"
                )
              ) : (
                <>
                  <ModelSymbol model={value} />
                  {robotSymbols[value][ko ? "ko" : "en"]}{" "}
                  {assigned?.length
                    ? assigned.filter((m) => m === value).length
                    : null}
                </>
              )}
            </button>
          ))}
        </div>
      ) : (
        mixed && (
          <select
            className="oh-model"
            aria-label={ko ? "로봇 종류" : "Robot type"}
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {(["all", ...models] as const).map((value, i) => (
              <option key={value} value={value}>
                {fc && value !== "all"
                  ? robotSymbols[value][ko ? "ko" : "en"]
                  : (ko
                      ? [
                          "전체 기종",
                          "저상형 AMR",
                          "컨베이어 AMR",
                          "고층 랙 AMR",
                        ]
                      : [
                          "All models",
                          "Lift AMR",
                          "Roller AMR",
                          "High-bay AMR",
                        ])[i]}
                {" · "}
                {
                  rows.filter(
                    (r) =>
                      value === "all" ||
                      (r.vehicle?.type ?? r.equipment?.model ?? "lift") ===
                        value,
                  ).length
                }
              </option>
            ))}
          </select>
        )
      )}
      <div className="oh-legend">
        <b>{fc ? "ID" : "AMR"}</b>
        <span>{ko ? "상태" : "Status"}</span>
        <span>{ko ? "완료" : "Done"}</span>
      </div>
      <div className="oh-list">
        {!filtered.length && (
          <p role="status">
            {!rows.length
              ? ko
                ? "표시할 로봇 위치가 없습니다."
                : "No robot positions available."
              : ko
                ? "조건에 맞는 로봇이 없습니다."
                : "No matching robots."}
          </p>
        )}
        {filtered.map((row) => {
          const chosen = row.slot === slot,
            held = row.phase === "held";
          const Icon = held
            ? AlertTriangle
            : row.phase === "charge"
              ? BatteryCharging
              : row.equipment?.model === "roller"
                ? BriefcaseConveyorBelt
                : row.equipment
                  ? Forklift
                  : icons[row.kind];
          const task = taskFrame?.robots[row.slot];
          const direction = row.equipment?.travelYaw ?? row.yaw;
          const label =
            row.equipment && !held
              ? equipmentDetail(row, ko, false)
              : robotState(row, ko);
          if (controlFrame) {
            const r = controlFrame.robots[row.slot];
            const open = chosen && collapsed !== slot;
            const Arrow = open ? ChevronUp : ChevronDown;
            return (
              <div
                className="control-entry"
                key={row.slot}
                data-selected={chosen}
              >
                <button
                  type="button"
                  className="oh-row"
                  ref={chosen ? active : null}
                  aria-pressed={chosen}
                  aria-expanded={open}
                  data-held={held}
                  onClick={() => {
                    if (chosen) collapse(open ? slot : undefined);
                    else select(row.slot);
                  }}
                >
                  <strong>
                    <i>
                      {mixed ? (
                        <>
                          <ModelSymbol model={rowModel(row)} />
                          <span className="sr-only">{modelName(row, ko)}</span>
                        </>
                      ) : (
                        <Bot size={14} />
                      )}
                    </i>
                    {row.vehicle?.id ?? "robot-" + number(row.slot + 1)}
                  </strong>
                  <span className="oh-load" data-phase={row.phase}>
                    <Icon size={12} />
                    {label}
                  </span>
                  <Arrow size={14} />
                  <span className="control-position">
                    <span>
                      <MapPin size={12} />
                      {r.x.toFixed(2)}, {r.y.toFixed(2)} m
                    </span>
                    <span>
                      <Gauge size={12} /> {speedLabel(row.motion)}
                    </span>
                    <span>
                      <Heading yaw={direction} />
                      {Math.round(yawToDegrees(direction)) % 360}°
                    </span>
                  </span>
                  {!open && (
                    <small className="control-task">
                      {task || controlFrame.kind !== "preview" ? (
                        <>
                          <Target size={12} />
                          {ko ? "목표" : "Goal"} ({r.goal.join(", ")})
                        </>
                      ) : (
                        modelName(row, ko) +
                        (row.vehicle?.type === "G" ? "" : " AMR")
                      )}
                      <span>
                        {ko ? "완료" : "Done"} {row.jobs}
                      </span>
                    </small>
                  )}
                </button>
                {open && detail}
              </div>
            );
          }
          return (
            <button
              type="button"
              key={row.slot}
              className="oh-row"
              ref={chosen ? active : null}
              aria-pressed={chosen}
              data-held={held}
              aria-label={
                (row.vehicle?.id ?? "AMR " + number(row.slot + 1)) +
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
                        "rotate(" +
                        (90 + yawToScreenRotationDegrees(direction)) +
                        "deg)",
                    }}
                  />
                </i>
                {row.vehicle?.id ?? number(row.slot + 1)}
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
      {controlFrame && !filtered.some((r) => r.slot === slot) && detail}
    </div>
  );
}

function loadDetail(frame: TrainingFrame, slot: number, ko: boolean) {
  const loads = ko
    ? ["빈 차", "대차", "이동식 랙", "팔레트", "상자"]
    : ["Empty", "Cart", "Mobile rack", "Pallet", "Carton"];
  const cargo = frame.cargo?.find((p) => p[5] === slot);
  const carrying = frame.cartons?.includes(slot) ? 4 : (cargo?.[0] ?? 0);
  const transfer = frame.conveyors?.find((s) => s.slot === slot);
  let status = loads[carrying];
  if (transfer) {
    const t = transfer.elapsed!;
    const phase =
      t < 0
        ? 0
        : t < 5
          ? 1
          : t < 9
            ? 2
            : t < 15
              ? 3
              : t < 19
                ? 4
                : t < 24
                  ? 5
                  : 6;
    const steps = ko
      ? [
          "상자 진입",
          "집게 하강",
          "흡착 · 상승",
          "이송",
          "하강",
          "흡착 해제",
          "상자 출하",
        ]
      : [
          "Infeed",
          "Reach",
          "Grip & lift",
          "Transfer",
          "Lower",
          "Release",
          "Outfeed",
        ];
    status =
      (transfer.pick ? (ko ? "상차" : "Pick") : ko ? "하차" : "Place") +
      " · " +
      steps[phase];
  }

  return (
    status +
    (cargo?.[4] === 1 ? (ko ? " 운반" : " in transit") : "") +
    (cargo ? " · " + Math.round(cargo[4] * 110) + " mm" : "")
  );
}

function equipmentDetail(row: ObserverRow, ko: boolean, showHeight = true) {
  const unit = row.equipment!;
  if (unit.level) {
    const action =
      row.phase === "pick"
        ? ko
          ? "피킹"
          : "Pick"
        : row.phase === "place"
          ? ko
            ? "적치"
            : "Store"
          : phaseText.lift[ko ? 0 : 1];
    return (
      (ko ? unit.level + "단 " : "L" + unit.level + " ") +
      action +
      (showHeight ? " · " + unit.height.toFixed(2) + " m" : "")
    );
  }
  return modelName(row, ko) + " · " + robotState(row, ko);
}

export function SelectedRobot({
  liveRobot,
  frame,
  row,
  ko,
  previous,
  next,
}: {
  liveRobot?: import("../../domain/robot/types.ts").Robot;
  frame: TrainingFrame;
  row: ObserverRow;
  ko: boolean;
  previous: () => void;
  next: () => void;
}) {
  const { slot } = row;
  const robot = frame.robots[slot];

  return (
    <div
      className="oh-focus"
      data-held={robot.held}
      data-equipped={!!row.equipment}
    >
      <div className="oh-subject">
        <button
          aria-label={ko ? "이전 로봇" : "Previous robot"}
          title="←"
          onClick={previous}
        >
          <ChevronLeft size={16} />
        </button>
        <strong>
          {liveRobot?.id ?? row.vehicle?.id ?? "AMR " + number(slot + 1)}
        </strong>
        <button
          aria-label={ko ? "다음 로봇" : "Next robot"}
          title="→"
          onClick={next}
        >
          <ChevronRight size={16} />
        </button>
        <b className={robot.held ? "oh-danger" : ""}>
          {liveRobot
            ? [
                liveRobot.operationalState,
                liveRobot.connectivity !== "CONNECTED" &&
                  liveRobot.connectivity,
                liveRobot.freshness !== "CURRENT" && liveRobot.freshness,
                liveRobot.safety !== "NORMAL" && liveRobot.safety,
              ]
                .filter(Boolean)
                .join(" · ")
            : row.charger && !robot.held
              ? (ko ? "충전기 " : "Charger ") +
                row.charger +
                (ko ? " · 충전 중" : " · Charging")
              : frame.kind === "preview" && !robot.held
                ? row.vehicle
                  ? modelName(row, ko) + " · " + robotState(row, ko)
                  : row.equipment
                    ? equipmentDetail(row, ko)
                    : row.phase === "charge"
                      ? robotState(row, ko)
                      : loadDetail(frame, slot, ko)
                : (row.robotModel ? modelName(row, ko) + " · " : "") +
                  robotState(row, ko)}
        </b>
      </div>
      <div className="oh-facts">
        {liveRobot?.batteryPercent != null && (
          <span className="oh-battery">
            <BatteryMedium size={14} />
            {liveRobot.batteryPercent.toFixed(1)}%
          </span>
        )}
        {row.equipment && (
          <span className="oh-battery" data-charging={row.phase === "charge"}>
            {row.phase === "charge" ? (
              <BatteryCharging size={14} />
            ) : (
              <BatteryMedium size={14} />
            )}
            {row.equipment.battery.toFixed(1)}%
          </span>
        )}
        <span
          title={
            ko
              ? "구간 속도 / 적용 최대 속도"
              : "Interval speed / applied maximum"
          }
        >
          <Gauge size={14} />
          {speedLabel(row.motion, true)}
        </span>
        <span title={ko ? "구간 가속도" : "Interval acceleration"}>
          {accelerationLabel(row.motion)}
        </span>
        {(!liveRobot || liveRobot.currentOrderId) && (
          <span className="oh-goal">
            <Target size={13} />
            {ko ? "목표" : "Goal"} ({robot.goal.join(", ")})
          </span>
        )}
        {liveRobot ? (
          <span>
            ({liveRobot.pose.xMeters.toFixed(2)},{" "}
            {liveRobot.pose.yMeters.toFixed(2)}) m
          </span>
        ) : (
          <span>
            {ko ? "완료" : "Done"} {row.jobs}
          </span>
        )}
      </div>
    </div>
  );
}
