import { useState } from "react";
import {
  ArrowRightLeft,
  BatteryCharging,
  Check,
  Copy,
  Layers,
  Package,
  PackageCheck,
  Route,
  Warehouse,
  X,
} from "lucide-react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { formatCoordinates } from "../../utils/coordinates/coordinates.ts";
import { getNodeTypeUiMeta } from "../../utils/map/topology.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { chargers } from "./centerLayout.ts";
import type { PlanNode } from "./planNode.ts";

const icons = {
  waypoint: Route,
  rack: Warehouse,
  buffer: Layers,
  pick: Package,
  place: PackageCheck,
  charger: BatteryCharging,
  conveyor: ArrowRightLeft,
};

export function PlanNodeInspector({
  node,
  frame,
  ko,
  close,
}: {
  node: PlanNode;
  frame: TrainingFrame;
  ko: boolean;
  close: () => void;
}) {
  const [copy, setCopy] = useState<"done" | "failed">();
  const { type, chargerIndex } = node;
  const Icon = icons[type];
  const meta = getNodeTypeUiMeta(
    type === "conveyor" ? (node.incoming ? "pick" : "place") : type,
  );
  const text = (k: string, e: string) => (ko ? k : e);
  let name = text(meta.labelKo, meta.labelEn);
  let detail = node.traversable
    ? text("통행 가능", "Traversable")
    : text("고정 설비", "Fixed equipment");
  if (type === "conveyor") {
    name = text("컨베이어", "Conveyor");
    detail = node.incoming
      ? text("입고 · IN", "Infeed · IN")
      : text("출고 · OUT", "Outfeed · OUT");
  } else if (type === "rack") {
    name = text("보관 랙", "Storage rack");
    if (node.level) detail = text("고층 랙", "High bay") + " · L" + node.level;
  } else if (chargerIndex !== undefined && isCenterFrame(frame)) {
    const { model, id } = chargers[chargerIndex];
    const slot = frame.dockSlots[chargerIndex];
    const label = ko
      ? { low: "저상형", roller: "컨베이어", stacker: "고층 랙" }
      : { low: "Lift", roller: "Roller", stacker: "High bay" };
    name += " " + id;
    detail =
      label[model] +
      " · " +
      (slot >= 0
        ? "robot-" +
          String(slot + 1).padStart(2, "0") +
          text(" 충전 중", " charging")
        : text("비어 있음", "Available"));
  }
  async function copyId() {
    try {
      await navigator.clipboard.writeText(String(node.id));
      setCopy("done");
    } catch {
      setCopy("failed");
    }
  }
  const copyLabel = text("노드 ID 복사", "Copy node ID");
  return (
    <div className="plan-selection">
      <div
        className="plan-marker"
        aria-hidden="true"
        style={{
          borderColor: meta.strokeColor,
          background: meta.fillColor,
          boxShadow: "0 0 0 3px " + meta.glowColor,
        }}
      />
      <section
        className="plan-node"
        data-node-id={node.id}
        aria-label={text("노드 정보", "Node details")}
        aria-live="polite"
      >
        <div className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-xl ${meta.badgeBg} ${meta.badgeText}`}
          >
            <Icon size={15} />
          </span>
          <strong className="flex-1 text-xs">{name}</strong>
          <button
            type="button"
            aria-label={text("노드 정보 닫기", "Close node details")}
            onClick={close}
          >
            <X size={14} />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {node.zone && (
            <span
              className={`rounded-full border px-2 font-mono font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
            >
              {node.zone}
            </span>
          )}
          <span>{detail}</span>
        </div>
        <div className="font-mono">
          Col {node.column}, Row {node.row} {formatCoordinates(node.x, node.y)}
        </div>
        <div className="plan-node-id">
          <span>Node ID</span>
          <b className="font-mono">#{node.id}</b>
          <span role="status">
            {copy === "done"
              ? text("복사됨", "Copied")
              : copy === "failed"
                ? text("복사 실패", "Copy failed")
                : ""}
          </span>
          <button
            type="button"
            onClick={copyId}
            title={copyLabel}
            aria-label={copyLabel}
          >
            {copy === "done" ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      </section>
    </div>
  );
}
