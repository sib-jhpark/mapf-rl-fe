import { useLayoutEffect, useRef, useState } from "react";
import {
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
import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import { replaySpeed, type ObserverRow } from "./observerStats.ts";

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
function modelName(row: ObserverRow, ko: boolean) {
  if (row.equipment?.model === "roller") return ko ? "컨베이어" : "Roller";
  if (row.equipment?.model === "stacker") return ko ? "고층 랙" : "High bay";
  return ko ? "저상형" : "Lift";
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
  slot,
  ko,
  select,
}: {
  rows: ObserverRow[];
  slot: number;
  ko: boolean;
  select: (i: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [onlyHeld, setOnlyHeld] = useState(false);
  const [model, setModel] = useState("all");
  const mixed = rows.some((row) => row.equipment);
  const filtered = rows.filter(
    (row) =>
      (!onlyHeld || row.phase === "held") &&
      (!mixed ||
        model === "all" ||
        (row.equipment?.model ?? "lift") === model) &&
      number(row.slot + 1).includes(query.trim()),
  );
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [slot, rows.length, query, onlyHeld, model]);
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
            inputMode="numeric"
            maxLength={3}
            aria-label={ko ? "로봇 번호 검색" : "Find robot by ID"}
            placeholder={ko ? "번호 검색" : "Find ID"}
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
      {mixed && (
        <select
          className="oh-model"
          aria-label={ko ? "로봇 종류" : "Robot type"}
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          {["all", "lift", "roller", "stacker"].map((value, i) => (
            <option key={value} value={value}>
              {
                (ko
                  ? ["전체 기종", "저상형 AMR", "컨베이어 AMR", "고층 랙 AMR"]
                  : ["All models", "Lift AMR", "Roller AMR", "High-bay AMR"])[i]
              }
              {" · "}
              {
                rows.filter(
                  (r) =>
                    value === "all" || (r.equipment?.model ?? "lift") === value,
                ).length
              }
            </option>
          ))}
        </select>
      )}
      <div className="oh-legend">
        <b>AMR</b>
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
          const label =
            (row.equipment && !held ? modelName(row, ko) + " · " : "") +
            robotState(row, ko);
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

function equipmentDetail(row: ObserverRow, ko: boolean) {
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
      " · " +
      unit.height.toFixed(2) +
      " m"
    );
  }
  return modelName(row, ko) + " · " + robotState(row, ko);
}

export function SelectedRobot({
  frame,
  clip,
  row,
  ko,
  previous,
  next,
}: {
  frame: TrainingFrame;
  clip?: Trajectory;
  row: ObserverRow;
  ko: boolean;
  previous: () => void;
  next: () => void;
}) {
  const { slot } = row;
  const robot = frame.robots[slot];
  const speed = clip && frame ? replaySpeed(clip, frame.tick, slot) : undefined;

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
        <strong>AMR {number(slot + 1)}</strong>
        <button
          aria-label={ko ? "다음 로봇" : "Next robot"}
          title="→"
          onClick={next}
        >
          <ChevronRight size={16} />
        </button>
        <b className={robot.held ? "oh-danger" : ""}>
          {frame.kind === "preview" && !robot.held
            ? row.equipment
              ? equipmentDetail(row, ko)
              : loadDetail(frame, slot, ko)
            : robotState(row, ko)}
        </b>
      </div>
      <div className="oh-facts">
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
        {speed !== undefined && (
          <span>
            <Gauge size={14} />
            {speed.toFixed(2)} m/s
          </span>
        )}
        <span className="oh-goal">
          <Target size={13} />
          {ko ? "목표" : "Goal"} ({robot.goal.join(", ")})
        </span>
        <span>
          {ko ? "완료" : "Done"} {row.jobs}
        </span>
      </div>
    </div>
  );
}
