import { facilityLayout, type RackSymbol } from "./facilityLayout.ts";
import {
  cell as gridIndex,
  portSymbol,
  portByCell,
  belts,
  docks,
  equipment,
  chargers as fcChargers,
  groups,
  type PortKind,
  type Model,
} from "../../domain/map/fulfillment.ts";
import {
  maxTrainingCells,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import {
  cellToNodeId,
  cellToWorld,
  type GridCell,
  type MapDimensions,
  type Point2D,
} from "../../utils/coordinates/coordinates.ts";
import {
  centerZones,
  chargers,
  equipmentAt,
  lines,
  tableY,
} from "../training/centerLayout.ts";

export type PlanNode = GridCell &
  Point2D & {
    id: number;
    type:
      | "waypoint"
      | "rack"
      | "pick"
      | "place"
      | "buffer"
      | "charger"
      | "conveyor"
      | "workstation"
      | "pillar"
      | "dock";
    rack?: RackSymbol;
    service?: PortKind;
    model?: Model | "PM";
    traversable: boolean;
    zone?: string;
    incoming?: boolean;
    level?: number;
    chargerIndex?: number;
  };

// The plan is north-up, while grid rows and map-local IDs start at the south edge.
export function planNodeAt(
  bounds: MapDimensions,
  free: TrainingFrame["free"],
  center: boolean,
  point: Point2D,
): PlanNode | undefined {
  const { widthCells, heightCells } = bounds;
  const column = Math.floor(point.x);
  const row = heightCells - 1 - Math.floor(point.y);
  if (!(column >= 0 && column < widthCells && row >= 0 && row < heightCells))
    return;
  const cell = { column, row };
  const world = cellToWorld(cell, bounds.resolutionMeters, bounds.origin);
  const traversable = free.some(([x, y]) => x === world.x && y === world.y);
  const layout = facilityLayout(free);
  const symbol = layout?.symbols.get(
    (heightCells - 1 - row) * widthCells + column,
  );
  const rack =
    symbol === "rack" || symbol === "mobileRack" || symbol === "highBay"
      ? symbol
      : undefined;
  // Sparse maps expose only painted cells, including explicitly marked racks.
  if (
    !traversable &&
    !symbol &&
    layout?.profile !== "fulfillment" &&
    widthCells * heightCells > maxTrainingCells
  )
    return;
  const node: PlanNode = {
    ...cell,
    ...world,
    id: cellToNodeId(cell, widthCells),
    traversable,
    type: traversable ? "waypoint" : "rack",
    ...(rack && { rack }),
  };
  if (layout?.profile === "grid") {
    if (
      symbol === "place" ||
      symbol === "pick" ||
      symbol === "charger" ||
      symbol === "buffer"
    )
      node.type = symbol;
    if (!traversable && !rack) node.type = "pillar";
    return node;
  }
  if (layout?.profile === "fulfillment") {
    const { x, y } = world;
    const port = portByCell.get(gridIndex(x, y));
    const key = equipment(x, y);
    const chargerIndex = fcChargers.findIndex(
      (c) => c.name === key || c.name === port?.name,
    );
    if (chargerIndex >= 0) {
      const c = fcChargers[chargerIndex];
      return {
        ...node,
        type: "charger",
        chargerIndex,
        zone: c.name,
        model: c.type,
      };
    }
    if (port)
      return {
        ...node,
        type: portSymbol(port.kind),
        service: port.kind,
        model: port.type,
        zone: port.name,
      };
    if (!key) return node;
    if (key === "shipping" || key === "receiving") {
      const dock = docks.find((d) => d.y === y && Math.abs(d.x - x) < 2);
      const belt = belts.some(
        (b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h,
      );
      return {
        ...node,
        type: dock || !belt ? "dock" : "conveyor",
        zone: dock?.id,
        incoming: key === "receiving",
      };
    }
    if (key === "R10" || key === "R11")
      return { ...node, type: "workstation", zone: key };
    if (key === "R9" || key === "R12" || key === "emptyStorage")
      return {
        ...node,
        type: "buffer",
        zone: key === "emptyStorage" ? undefined : key,
      };
    const rack = groups.find((g) => g.zone === key);
    return rack
      ? { ...node, type: "rack", zone: key, model: rack.type }
      : { ...node, type: "pillar" };
  }
  if (!center && layout?.profile !== "center") return node;

  const zone =
    centerZones[
      (row >= heightCells / 2 ? 2 : 0) + (column >= widthCells / 2 ? 1 : 0)
    ];
  const [u, v] = zone.cell(column, row);
  node.zone = zone.id;
  switch (equipmentAt(column, row)) {
    case "charger":
      node.type = "charger";
      node.chargerIndex = chargers.findIndex(
        (c) => c.x === column && c.y === row,
      );
      break;
    case "bay":
      node.level = zone.bays.find((b) => b.x === u && b.y === v)?.level;
      break;
    case "belt":
      node.type = "conveyor";
      node.incoming = zone.incoming;
      break;
    case "table":
      node.type = zone.incoming ? "pick" : "place";
      break;
    default:
      if (v === tableY && lines.some((line) => line.shuttle === u))
        node.type = "buffer";
  }
  return node;
}

// Keep neighbours in the same charging bank or transfer line clickable.
// Beside a rack, leave the vertical aisle clear instead.
export function nodeCardPosition(
  type: PlanNode["type"],
  { x, y }: Point2D,
  scale: number,
  w: number,
  h: number,
) {
  const width = Math.min(258, w - 16);
  const height = Math.min(134, h - 16);
  const gap = scale / 2 + 12;
  const above = y >= gap + height + 8;
  const below = h - y >= gap + height + 8;
  // A portrait overview usually has free space above the whole floor.
  if (w < 570 && (above || below))
    return {
      width,
      height,
      left: (w - width) / 2,
      top: above ? 8 : h - height - 8,
    };
  const station = type !== "rack" && type !== "waypoint";
  const vertical =
    (above || below) && (station || Math.max(x, w - x) < width + gap + 8);
  const down =
    below && (!above || (type === "charger" ? y > h / 2 : y < h / 2));
  const left = vertical ? x - width / 2 : x > w / 2 ? x - gap - width : x + gap;
  const top = vertical ? (down ? y + gap : y - gap - height) : y - 34;
  return {
    width,
    height,
    left: Math.max(8, Math.min(w - width - 8, left)),
    top: Math.max(8, Math.min(h - height - 8, top)),
  };
}
