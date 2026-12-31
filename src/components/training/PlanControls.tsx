import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity,
  BatteryCharging,
  Bot,
  Box,
  CheckCheck,
  Focus,
  Navigation,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  Package,
  Route,
  Scan,
  SlidersHorizontal,
  Tags,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { MapCanvasHeader } from "../map/MapCanvasHeader.tsx";
import { chargers as fcChargers } from "../../domain/map/fulfillment.ts";
import { robotSymbols, fulfillmentModels } from "../map/robotSymbols.ts";
import { chargers, chargerCounts } from "./centerLayout.ts";
import { FleetRoster } from "./FleetRoster.tsx";
import { replaySpeed, type ObserverRow } from "./observerStats.ts";
import type { PlanLayers } from "../map/planCamera.ts";
import type {
  Trajectory,
  TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";

export type PlanControls = {
  layers: PlanLayers;
  zoom: number;
  adjust: (factor: number) => void;
  toggle: (key: keyof PlanLayers) => void;
};
export function PlanToolbar({
  inspecting,
  operating,
  modes,
  plan,
  ko,
  spatial,
  follow,
  fit,
  track,
  open,
  toggle,
}: {
  inspecting: boolean;
  operating?: boolean;
  modes?: ReactNode;
  plan: PlanControls;
  ko: boolean;
  spatial: boolean;
  follow: boolean;
  fit: () => void;
  track: () => void;
  open: boolean;
  toggle: () => void;
}) {
  const { t } = useAppConfig();
  const sidebar = operating
    ? ko
      ? "로봇·작업 패널"
      : "Fleet and orders panel"
    : ko
      ? "로봇·작업·학습 패널"
      : "Fleet, tasks and training panel";
  const focus = ko ? "선택 로봇 추적" : "Follow robot";
  const Panel = open ? PanelRightClose : PanelRightOpen;
  const panelButton = (
    <button
      aria-label={sidebar}
      title={sidebar}
      aria-expanded={open}
      onClick={toggle}
    >
      <Panel size={14} />
    </button>
  );
  if (inspecting)
    return (
      <div className={modes ? "control-map-tools" : "plan-tools"}>
        <div className="flex items-center justify-between">
          {modes}
          <div className="control-actions">{panelButton}</div>
        </div>
      </div>
    );
  const layers = [
    ["labels", Tags, t("mapLayerLabels")],
    ["goals", Target, t("mapLayerGoals")],
    ["edges", Navigation, t("mapLayerEdges")],
    ["trails", Route, t("mapLayerTrails")],
  ] as const;
  const layerButtons = layers.map(([key, Icon, label]) => (
    <button
      key={key}
      title={label}
      aria-label={label}
      aria-pressed={plan.layers[key]}
      onClick={() => plan.toggle(key)}
    >
      <Icon size={15} />
      <span>{label}</span>
    </button>
  ));
  if (modes) {
    return (
      <div className="control-map-tools">
        <MapCanvasHeader
          headerLeft={modes}
          onZoomIn={() => plan.adjust(1.25)}
          onZoomOut={() => plan.adjust(0.8)}
          onResetView={fit}
          headerRight={
            <div className="control-actions">
              {panelButton}
              <button
                title={focus}
                aria-label={focus}
                aria-pressed={follow}
                onClick={track}
              >
                <Focus size={14} />
                <span>{ko ? "로봇 추적" : "Follow"}</span>
              </button>
            </div>
          }
        >
          <div className="plan-layers">{layerButtons}</div>
        </MapCanvasHeader>
      </div>
    );
  }
  return (
    <div className="plan-tools">
      <div>
        <button
          title={t("mapZoomOut")}
          aria-label={t("mapZoomOut")}
          disabled={!spatial && plan.zoom <= 50}
          onClick={() => plan.adjust(0.8)}
        >
          <ZoomOut size={16} />
        </button>
        <span className="plan-percent">{spatial ? "3D" : plan.zoom + "%"}</span>
        <button
          title={t("mapZoomIn")}
          aria-label={t("mapZoomIn")}
          disabled={!spatial && plan.zoom >= 3200}
          onClick={() => plan.adjust(1.25)}
        >
          <ZoomIn size={16} />
        </button>
        <button
          title={t("mapResetView")}
          aria-label={t("mapResetView")}
          onClick={fit}
        >
          <Scan size={16} />
        </button>
        <button
          title={focus}
          aria-label={focus}
          aria-pressed={follow}
          onClick={track}
        >
          <Focus size={16} />
        </button>
      </div>
      <div>
        {layerButtons}
        <button
          title={sidebar}
          aria-label={sidebar}
          aria-expanded={open}
          onClick={toggle}
        >
          <PanelRight size={16} />
        </button>
      </div>
    </div>
  );
}
export function ControlMetrics({
  live,
  rows,
  ko,
  clip,
  tick,
}: {
  live?: import("../map/mapSnapshot.ts").FleetMetrics;
  rows: ObserverRow[];
  ko: boolean;
  clip?: Trajectory;
  tick: number;
}) {
  const total = live?.total ?? rows.length;
  const busy = rows.filter(
    (r) => !["empty", "active", "charge", "held"].includes(r.phase),
  ).length;
  const held = live?.held ?? rows.filter((r) => r.phase === "held").length;
  const moving = live
    ? live.moving
    : clip
      ? rows.filter((r) => (replaySpeed(clip, tick, r.slot) ?? 0) > 0.01).length
      : undefined;
  const fc = !!rows[0]?.vehicle;
  const charging = live
    ? live.charging
    : fc || rows.some((r) => r.equipment)
      ? rows.filter((r) => r.phase === "charge").length
      : undefined;
  const capacity = fc
    ? fulfillmentModels
        .map(
          (t) =>
            robotSymbols[t][ko ? "ko" : "en"] +
            " " +
            fcChargers.filter((c) => c.type === t).length,
        )
        .join(" · ")
    : chargerCounts
        .map(({ model, count }) => {
          const label = ko
            ? { low: "저상형", roller: "컨베이어", stacker: "고층 랙" }
            : { low: "Lift", roller: "Roller", stacker: "High bay" };
          return label[model] + " " + count;
        })
        .join(" · ");
  const metrics = [
    [Bot, ko ? "전체 로봇" : "Fleet", total, "#0071e3"],
    [
      Box,
      ko ? "작업 중" : "Working",
      live ? live.working : clip?.kind === "preview" ? busy : undefined,
      "#0ca86a",
    ],
    [Navigation, ko ? "이동 중" : "Moving", moving, "#6464da"],
    held
      ? ([Activity, ko ? "지원 대기" : "Held", held, "#d43434"] as const)
      : ([
          BatteryCharging,
          ko ? "충전 중" : "Charging",
          charging,
          "#e89007",
        ] as const),
    [
      CheckCheck,
      ko ? "작업 완료" : "Completed",
      live?.completed ?? rows.reduce((n, r) => n + r.jobs, 0),
      "#009bac",
    ],
  ] as const;
  return (
    <div className="control-metrics">
      {metrics.map(([Icon, label, count, color]) => (
        <div
          key={label}
          style={{ color }}
          title={
            !live && Icon === BatteryCharging && charging !== undefined
              ? capacity
              : undefined
          }
        >
          <i>
            <Icon size={14} />
          </i>
          <span>{label}</span>
          <b>
            {count ?? "—"}
            {!live && Icon === BatteryCharging && charging !== undefined && (
              <small> / {fc ? fcChargers.length : chargers.length}</small>
            )}
          </b>
          {!live && Icon === BatteryCharging && charging !== undefined && (
            <small className="control-capacity">{capacity}</small>
          )}
          {Icon === Bot && <small>{ko ? "대" : "units"}</small>}
          {Icon === CheckCheck && <small>{ko ? "건" : "jobs"}</small>}
          {(Icon === Box || Icon === Navigation) &&
            typeof count === "number" &&
            !!total && <small>{Math.round((count * 100) / total)}%</small>}
        </div>
      ))}
    </div>
  );
}
export type RailTab = "fleet" | "tasks" | "training";

export type OperationalRail = {
  fleet: ReactNode;
  tasks: ReactNode;
  count: number;
  command?: unknown;
  selectedNode: number | null;
  orderOpen: boolean;
};
export function ControlRail({
  operationalSidebar,
  tab,
  onTab,
  trainingSettings,
  ko,
  frame,
  rows,
  slot,
  select,
  detail,
  close,
}: {
  ko: boolean;
  operationalSidebar?: OperationalRail;
  rows: ObserverRow[];
  slot: number;
  select: (i: number) => void;
  detail: ReactNode;
  frame?: TrainingFrame | null;
  tab: RailTab;
  onTab: (tab: RailTab) => void;
  trainingSettings: ReactNode;
  close: () => void;
}) {
  const rail = useRef<HTMLElement>(null);
  const grabOffset = useRef(0);
  const [preferredWidth, setWidth] = useState(() =>
    Math.max(300, Math.min(425, Math.round(window.innerWidth * 0.264))),
  );
  const [maxWidth, setMaxWidth] = useState(preferredWidth);
  useLayoutEffect(() => {
    const stage = rail.current!.parentElement!;
    // Leave room for the compact map toolbar even when the window shrinks.
    const measure = () => {
      const available = stage.clientWidth;
      setMaxWidth(
        Math.max(280, Math.floor(Math.min(available * 0.6, available - 480))),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const width = Math.min(preferredWidth, maxWidth);
  const tasks = tab === "tasks";
  const active = rows.filter(
    (r) =>
      r.kind ||
      r.phase === "charge" ||
      r.phase === "held" ||
      r.phase === "active",
  );
  const resize = (n: number) =>
    setWidth(Math.min(maxWidth, Math.max(280, Math.round(n))));
  const fleet = ko ? "로봇 함대" : "Robot Fleet";
  const taskTitle =
    operationalSidebar || frame?.kind === "preview"
      ? ko
        ? "작업 현황"
        : "Tasks"
      : ko
        ? "목표 목록"
        : "Goals";
  return (
    <aside
      ref={rail}
      className="control-rail"
      aria-label={
        operationalSidebar
          ? ko
            ? "운영 사이드바"
            : "Operations sidebar"
          : ko
            ? "정책 사이드바"
            : "Policy sidebar"
      }
      style={{ width }}
    >
      <div
        role="separator"
        aria-label={ko ? "패널 너비" : "Panel width"}
        aria-orientation="vertical"
        tabIndex={0}
        aria-valuenow={width}
        aria-valuemin={280}
        aria-valuemax={maxWidth}
        className="control-grip"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          grabOffset.current =
            e.clientX - rail.current!.getBoundingClientRect().left;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId))
            resize(
              rail.current!.getBoundingClientRect().right -
                e.clientX +
                grabOffset.current,
            );
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            resize(width + (e.key === "ArrowLeft" ? 16 : -16));
          }
        }}
      />
      <div className="control-tabs">
        <button aria-pressed={tab === "fleet"} onClick={() => onTab("fleet")}>
          <Bot size={15} />
          {fleet} {frame && <span>{frame.robots.length}</span>}
        </button>
        <button aria-pressed={tasks} onClick={() => onTab("tasks")}>
          <Package size={15} />
          {taskTitle}{" "}
          {frame && <span>{operationalSidebar?.count ?? active.length}</span>}
        </button>
        {trainingSettings != null && (
          <button
            aria-pressed={tab === "training"}
            onClick={() => onTab("training")}
          >
            <SlidersHorizontal size={15} />
            {operationalSidebar
              ? ko
                ? "관제 설정"
                : "Operations"
              : ko
                ? "학습 설정"
                : "Training"}
          </button>
        )}
        <button onClick={close} aria-label={ko ? "닫기" : "Close"}>
          <X size={15} />
        </button>
      </div>
      {tab === "training" ? (
        <div
          className="rail-training"
          tabIndex={0}
          role="region"
          aria-label={
            operationalSidebar
              ? ko
                ? "관제 설정"
                : "Operations"
              : ko
                ? "학습 설정"
                : "Training"
          }
        >
          {trainingSettings}
        </div>
      ) : operationalSidebar ? (
        <div className="min-h-0 flex-1 pt-3 overflow-auto">
          {tasks ? operationalSidebar.tasks : operationalSidebar.fleet}
        </div>
      ) : frame ? (
        <FleetRoster
          key={tab + "-" + frame.scene}
          ko={ko}
          taskFrame={tasks ? frame : undefined}
          controlFrame={frame}
          detail={detail}
          rows={tasks ? active : rows}
          slot={slot}
          select={select}
        />
      ) : (
        <p className="p-4 text-center text-[var(--muted)]">
          {ko
            ? "표시할 로봇 위치가 없습니다."
            : "No robot positions available."}
        </p>
      )}
    </aside>
  );
}
