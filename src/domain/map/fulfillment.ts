// FC-100 design grid. One metre per cell, (0,0) in the south-west.
// Kept separate from live map IDs, station catalogs and robot commands.
export const W = 120,
  H = 100;
export const cell = (x: number, y: number) => y * W + x;
function check(ok: unknown, msg: string) {
  if (!ok) throw Error(msg);
}
export type Cell = { x: number; y: number };
export type Model = "P" | "M" | "G";
export type Robot = Cell & { id: string; type: Model; heading: string };
export type PortKind =
  | "inbound"
  | "outbound"
  | "drop"
  | "collect"
  | "pickup"
  | "amrWait"
  | "agvWait"
  | "emptyPallet"
  | "emptyRack"
  | "charge"
  | "chargeWait"
  | "parking";
export type Port = Cell & { name: string; type: Model | "PM"; kind: PortKind };
type Rack = Cell & { zone: string; type: "P" | "M" };
export type Slot = Rack & { accessX: number; accessY: number };
export type Desk = {
  id: string;
  zone: string;
  x: number;
  drop: string;
  collect: string;
  pickup: string;
  amrWait: string[];
  agvWait: string[];
};
export const blocks: (Cell & { w: number; h: number; kind: string })[] = [],
  slots: Slot[] = [],
  groups: (Rack & { w: number })[] = [],
  chargers: (Cell & {
    name: string;
    type: Model;
    dock: string;
    wait: string;
  })[] = [],
  desks: Desk[] = [],
  starts: Robot[] = [],
  ports: Record<string, Port> = {},
  portByCell = new Map<number, Port>();
export const free = Array.from({ length: H }, () =>
  Array<boolean>(W).fill(true),
);
function occupied(x: number, y: number, w: number, h: number, kind: string) {
  blocks.push({ x, y, w, h, kind });
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      check(free[j]?.[i], "설비 중복 " + kind);
      free[j][i] = false;
    }
}
function port(
  name: string,
  x: number,
  y: number,
  type: Port["type"],
  kind: PortKind,
) {
  const key = cell(x, y);
  check(!ports[name] && !portByCell.has(key), name + " 중복");
  ports[name] = { name, x, y, type, kind };
  portByCell.set(key, ports[name]);
  return name;
}
export const inbound = [15, 45, 75, 105];
export const docks = inbound.flatMap((x, i) => [
  { id: "IN" + (i + 1), x, y: 0 },
  { id: "OUT" + (i + 1), x, y: H - 1 },
]);
occupied(0, 0, W, 12, "receiving");
occupied(0, 82, W, 18, "shipping");
inbound.forEach((x, i) => {
  for (const d of [-1, 1]) {
    const suffix = i + 1 + (d < 0 ? "a" : "b");
    port("I" + suffix, x + d * 6, 12, "PM", "inbound");
    port("O" + suffix, x + d * 7, 81, "G", "outbound");
  }
});
for (const [row, y] of [18, 33].entries())
  for (const [col, x] of [6, 32, 66, 96].entries()) {
    const zone = "R" + (1 + row * 4 + col),
      type = col === 0 || col === 3 ? "P" : "M";
    const w = type === "P" ? 18 : 22;
    groups.push({ zone, x, y, w, type });
    if (type === "P") {
      occupied(x, y, w, 10, zone);
      // Fixed high-bay equipment serves the two ground level faces.
      for (let i = 0; i < w; i++)
        for (let j = 0; j < 10; j++) {
          slots.push({
            zone,
            type,
            x: x + i,
            y: y + j,
            accessX: x + i,
            accessY: y + (j < 5 ? -1 : 10),
          });
        }
    } else {
      for (let i = 0; i < w; i += 4) {
        occupied(x + i, y, 2, 10, zone);
        for (let j = 0; j < 10; j++)
          for (const side of [0, 1]) {
            slots.push({
              zone,
              type,
              x: x + i + side,
              y: y + j,
              accessX: x + i + (side ? 2 : -1),
              accessY: y + j,
            });
          }
      }
    }
  }
// Four staffed positions. Each has three local and three remote waiting
// bays per side. The old R9 and R12 work areas serve only as buffers.
export const operatorY = 57.2;
export const islands = [
  { zone: "R10", x: 31, end: 59 },
  { zone: "R11", x: 61, end: 89 },
];
export const buffers = [
  { zone: "R9", x: 10 },
  { zone: "R12", x: 99 },
];
for (const [i, x] of [38, 51, 68, 81].entries()) {
  const side = Math.floor(i / 2);
  const zone = islands[side].zone,
    id = zone + (i % 2 ? "b" : "a");
  const desk: Desk = {
    id,
    zone,
    x,
    drop: port(id + "-IN", x - 2, 50, "PM", "drop"),
    collect: port(id + "-OUT", x + 2, 50, "PM", "collect"),
    pickup: port(id + "-G", x, 58, "G", "pickup"),
    amrWait: [],
    agvWait: [],
  };
  const bay = buffers[side].x + (i % 2) * 6;
  for (const [j, u] of [x - 5, x - 4, x + 4, bay, bay + 2, bay + 4].entries()) {
    desk.amrWait.push(port(id + "-A" + (j + 1), u, 50, "PM", "amrWait"));
    desk.agvWait.push(port(id + "-G" + (j + 1), u, 58, "G", "agvWait"));
  }
  desks.push(desk);
}
for (const { zone, x } of buffers) {
  for (const y of [51, 57]) occupied(x, y, 11, 1, zone);
}
// The operator area is fenced off. Leave the side pocket at (61–62,54) open.
for (const { zone, x, end } of islands) {
  for (let y = 50; y <= 58; y++) {
    let start = x;
    for (let u = x; u <= end; u++) {
      const skip =
        portByCell.has(cell(u, y)) || (y === 54 && u >= 61 && u <= 62);
      if (skip || u === end) {
        if (start < u) occupied(start, y, u - start, 1, zone);
        start = u + 1;
      }
    }
  }
}
occupied(59, 50, 1, 9, "guard");
for (const [i, x] of [10, 37, 73, 100].entries()) {
  occupied(x, 45, 10, 1, "emptyStorage");
  for (let j = 0; j < 10; j++) {
    const type = j < 4 ? "P" : "M";
    port(
      "E" + type + (i + 1) + "-" + (j + 1),
      x + j,
      46,
      type,
      type === "P" ? "emptyPallet" : "emptyRack",
    );
  }
}
for (const edge of [0, 119]) {
  const x = edge === 0 ? 1 : 118;
  for (const [i, y] of [17, 19, 30, 32, 34, 68, 72, 76].entries()) {
    const name = "CH" + String(chargers.length + 1).padStart(2, "0"),
      type = i < 2 ? "P" : i < 5 ? "M" : "G";
    occupied(edge, y, 1, 2, name);
    chargers.push({
      name,
      x: edge,
      y,
      type,
      dock: port(name, x, y, type, "charge"),
      wait: port(name + "-Q", x, y + 1, type, "chargeWait"),
    });
  }
}
for (let i = 0; i < 10; i++) {
  port("PG" + i, 55 + i, 44, "G", "parking");
  port("PA" + i, 55 + i, 64, "PM", "parking");
}
for (const x of [14, 44, 74, 104, 29, 59, 89])
  occupied(x, x % 30 === 14 ? 68 : 73, 2, 4, "column");
export const bands = { P: [12, 65], M: [12, 65], G: [42, 81] };
export const closure = [60, 54];
export function allowed(x: number, y: number, type: Model, closed = false) {
  return (
    free[y]?.[x] === true &&
    y >= bands[type][0] &&
    y <= bands[type][1] &&
    !(closed && x === closure[0] && y === closure[1])
  );
}
const directions = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];
// Service nodes are endpoints only. A parked or waiting robot never occupies a through cell.
export function pathTo(
  start: Cell,
  end: Cell,
  type: Model,
  closed = false,
  avoid?: ReadonlySet<number>,
) {
  for (const p of [start, end]) {
    const service = portByCell.get(cell(p.x, p.y));
    check(
      allowed(p.x, p.y, type, closed) &&
        (!service || service.type.includes(type)),
      "접근 불가 " + type + " " + p.x + "," + p.y,
    );
  }
  const src = cell(start.x, start.y),
    dst = cell(end.x, end.y);
  const prev = new Int32Array(W * H).fill(-1);
  const queue = [src];
  prev[src] = src;
  for (let i = 0; i < queue.length && prev[dst] === -1; i++) {
    const k = queue[i],
      x = k % W,
      y = Math.floor(k / W);
    // Keep a fixed neighbour order for repeatable preview timings.
    for (const step of directions) {
      const u = x + step.x,
        v = y + step.y;
      const n = cell(u, v);
      if (prev[n] !== -1 || !allowed(u, v, type, closed)) continue;
      if (n !== dst && (portByCell.has(n) || avoid?.has(n))) continue;
      prev[n] = k;
      queue.push(n);
    }
  }
  check(prev[dst] >= 0, "경로 없음 " + type + " " + src + " → " + dst);
  const pts: [number, number][] = [];
  for (let k = dst; ; k = prev[k]) {
    pts.push([k % W, Math.floor(k / W)]);
    if (k === src) break;
  }
  return pts.reverse();
}
function add(type: Model, x: number, y: number, heading: string) {
  const id =
    type +
    String(starts.filter((r) => r.type === type).length + 1).padStart(3, "0");
  check(
    allowed(x, y, type) &&
      !portByCell.has(cell(x, y)) &&
      !starts.some((r) => r.x === x && r.y === y),
    id + " 출발점",
  );
  starts.push({ id, type, x, y, heading });
}
for (const x of [4, 26, 93, 115])
  for (const y of [15, 22, 30, 38, 44]) add("P", x, y, y % 2 ? "E" : "N");
for (const x of [30, 38, 46, 54, 65, 73, 81, 89])
  for (const y of [14, 20, 29, 35, 47]) add("M", x, y, y % 2 ? "W" : "N");
for (const [i, x] of [7, 19, 34, 41, 50, 69, 78, 85, 100, 112].entries())
  for (const y of [61, 66, 71, 78]) add("G", x, y + (i % 2), y % 2 ? "E" : "N");

export const access = (s: Slot) => ({ x: s.accessX, y: s.accessY });

// Identity distinguishes this local exhibit from untrusted Core samples.
// The free cells alone omit both fixed dock rows from the bounding box.
export const fulfillmentCells: [number, number][] = [];
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) if (free[y][x]) fulfillmentCells.push([x, y]);
export function isFulfillment(scene: { free: [number, number][] }) {
  return scene.free === fulfillmentCells;
}
export const fulfillmentBounds = {
  widthCells: W,
  heightCells: H,
  resolutionMeters: 1,
  origin: { xMeters: -0.5, yMeters: -0.5 },
};
export function equipment(x: number, y: number) {
  return blocks.find(
    (b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h,
  )?.kind;
}

// Dock conveyors, in grid centre coordinates. Each branch meets its own port.
export const belts = inbound.flatMap((x) =>
  [true, false].flatMap((receiving) => {
    const join = receiving ? 8 : 88;
    const span = receiving ? 6 : 7;
    const end = receiving ? 11 : 82;
    const vertical = (u: number, a: number, b: number) => ({
      x: u,
      y: Math.min(a, b),
      w: 1,
      h: Math.abs(b - a) + 1,
      receiving,
    });
    return [
      vertical(x, receiving ? 0 : H - 1, join),
      { x: x - span, y: join, w: span * 2 + 1, h: 1, receiving },
      vertical(x - span, join, end),
      vertical(x + span, join, end),
    ];
  }),
);

export function portSymbol(kind: PortKind) {
  switch (kind) {
    case "inbound":
    case "collect":
    case "pickup":
      return "pick";
    case "outbound":
    case "drop":
      return "place";
    case "charge":
      return "charger";
    default:
      return "buffer";
  }
}
