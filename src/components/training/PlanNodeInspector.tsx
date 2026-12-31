import { facilityLayout } from "../map/facilityLayout.ts";
import { starts } from "../../domain/map/fulfillment.ts";
import { isFulfillmentFrame } from "./fulfillmentDemo.ts";
import { robotSymbols } from "../map/robotSymbols.ts";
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
  Truck,
  X,
} from "lucide-react";
import type { TrainingFrame } from "../../contracts/adapters/localTraining.ts";
import { formatCoordinates } from "../../utils/coordinates/coordinates.ts";
import { getNodeTypeUiMeta } from "../../utils/map/topology.ts";
import { isCenterFrame } from "./centerDemo.ts";
import { chargers } from "./centerLayout.ts";
import type { PlanNode } from "../map/planNode.ts";

const icons = {
  waypoint: Route,
  rack: Warehouse,
  buffer: Layers,
  pick: Package,
  place: PackageCheck,
  charger: BatteryCharging,
  conveyor: ArrowRightLeft,
  pillar: Layers,
  workstation: Package,
  dock: Truck,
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
    type === "conveyor" || type === "dock"
      ? node.incoming
        ? "pick"
        : "place"
      : type,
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
    name =
      node.rack === "mobileRack"
        ? text("이동랙", "Mobile rack")
        : node.rack === "highBay"
          ? text("고층랙", "High bay")
          : text("보관랙", "Storage rack");
    detail = text("통행 불가", "Blocked");
    if (node.level) detail += " · L" + node.level;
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
  if (facilityLayout(frame.free)?.profile === "fulfillment") {
    if (type === "dock") {
      name = node.incoming
        ? text("입고장", "Receiving dock")
        : text("출하장", "Shipping dock");
      detail = text(
        "차량 접안 · 로봇 진입 금지",
        "Truck dock · No robot access",
      );
    } else if (node.service) {
      name = {
        inbound: text("입고점", "Receiving"),
        outbound: text("출하점", "Dispatch"),
        drop: text("팔레트·박스 반입", "Carrier drop"),
        collect: text("운반구 회수", "Carrier return"),
        pickup: text("AGV 인수", "AGV pickup"),
        amrWait: text("AMR 대기", "AMR queue"),
        agvWait: text("AGV 대기", "AGV queue"),
        chargeWait: text("충전 대기", "Charge queue"),
        charge: text("충전기", "Charger"),
        parking: text("유휴 주차", "Parking"),
        emptyPallet: text("빈 팔레트", "Empty pallet"),
        emptyRack: text("빈 이동랙", "Empty rack"),
      }[node.service];
      detail =
        (node.model === "PM"
          ? "AMR"
          : node.model
            ? robotSymbols[node.model][ko ? "ko" : "en"]
            : "") +
        " · " +
        (isFulfillmentFrame(frame)
          ? text("통과 금지", "Endpoint only")
          : detail);
    } else if (type === "workstation") {
      name = text("바코드 스캔 · 상차", "Scan and load");
      detail = text(
        "작업자당 인수점 2개 · 진입 금지",
        "2 bays per operator · Restricted",
      );
    } else if (type === "charger" && node.model && node.model !== "PM") {
      name =
        robotSymbols[node.model][ko ? "ko" : "en"] +
        text(" 충전기", " charger");
      if (isFulfillmentFrame(frame)) {
        const slot = frame.services.findIndex((s) => s?.name === node.zone);
        detail =
          slot >= 0
            ? starts[slot].id + text(" 충전 중", " charging")
            : text("비어 있음", "Available");
      }
    } else if (type === "buffer")
      name = node.zone
        ? text("대기 구역", "Staging area")
        : text("빈 운반구 보관", "Empty carriers");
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
