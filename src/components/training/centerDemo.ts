import type {
  TrainingFrame,
  Trajectory,
  PayloadPose,
} from "../../contracts/adapters/localTraining.ts";
import {
  centerFloor,
  centerName,
  centerZones,
  centerDepth,
  centerWidth,
  chargers,
  coreX,
  recordedY,
  lines,
  outside,
  tableY,
  rollerHeight,
  shelfHeight,
  type CenterZone,
} from "./centerLayout.ts";

// Scripted exhibit only. Each shuttle feeds two aisles every 91.4 s.
// Two stackers alternate on each aisle, swapping storage and retrieval
// faces on successive trips through the warehouse.
const cycle = 914,
  period = 2 * cycle;
const shipDelay = 210;
const shuttleOffset = (zone: CenterZone) =>
  zone.offset + (zone.incoming ? 0 : cycle - shipDelay);
type Dwell = { start: number; end: number };
const handoff = (start: number): Dwell => ({ start, end: start + 25 });
const during = (t: number, { start, end }: Dwell) => t >= start && t < end;
const pickup = [handoff(120), handoff(265)];
const fromTable = handoff(0);
const dropoff = handoff(730);
const receiving = [
  { source: handoff(0), sink: handoff(65) },
  { source: handoff(150), sink: handoff(195) },
];
const shipping = [
  { source: handoff(0), sink: handoff(65) },
  { source: handoff(170), sink: handoff(215) },
];
const liftCharge = { start: 1010, end: 1080 };
const rollerCharge = { start: 510, end: 560 };
const riseTime = 58,
  forkTime = 14,
  transfer = riseTime + forkTime,
  service = 2 * transfer;
const storeStart = 185,
  pickStart = 425,
  stored = storeStart + transfer,
  picked = pickStart + transfer;

type Waypoint = [tick: number, x: number, y: number];
type Sample = Trajectory["frames"][number][number];
type Parcel = { x: number; y: number; height: number };
export type Handling = {
  model: "roller" | "stacker";
  travelYaw: number;
  phase: "pick" | "place" | "lift" | "empty" | "carry" | "charge";
  loaded: boolean;
  battery: number;
  height: number;
  reach: number;
  level?: number;
  zone: number;
};
export type CenterFrame = TrainingFrame & {
  parcels: Parcel[];
  handling: (Handling | undefined)[];
  // Slot at each physical contact, or -1 for an available charger.
  dockSlots: number[];
};
export function isCenter(scene: Pick<TrainingFrame, "kind" | "scene">) {
  return scene.kind === "preview" && scene.scene === centerName;
}
export function isCenterFrame(frame: TrainingFrame): frame is CenterFrame {
  return (
    isCenter(frame) &&
    "handling" in frame &&
    "parcels" in frame &&
    "dockSlots" in frame
  );
}

function stop({ start, end }: Dwell, x: number, y: number): Waypoint[] {
  return [
    [start, x, y],
    [end, x, y],
  ];
}
function shuttleRoute(zone: CenterZone): Waypoint[] {
  const [a, b] = lines;
  const [first, second] = zone.incoming ? receiving : shipping;
  const start = zone.incoming ? a.row : tableY;
  const end = zone.incoming ? tableY : b.row;
  const charger = chargers.find(
    (c) => c.model === "roller" && zone.cell(c.x, c.dockY)[1] < centerDepth / 2,
  )!;
  const [dx, dy] = zone.cell(charger.x, charger.dockY);
  return [
    ...stop(first.source, a.shuttle, start),
    ...stop(first.sink, a.shuttle, zone.incoming ? tableY : a.row),
    [zone.incoming ? 110 : 115, a.shuttle, b.row],
    ...(!zone.incoming ? [[153, b.shuttle, b.row] as Waypoint] : []),
    ...stop(second.source, b.shuttle, zone.incoming ? b.row : tableY),
    ...stop(second.sink, b.shuttle, end),
    ...(!zone.incoming ? [[260, b.shuttle, tableY] as Waypoint] : []),
    [300, 15, tableY],
    [390, 15, dy],
    ...stop(rollerCharge, dx, dy),
    [680, 15, dy],
    [770, 15, 5],
    [805, b.shuttle, 5],
    [816, b.shuttle, b.row],
    [858, a.shuttle, b.row],
    [cycle, a.shuttle, start],
  ];
}
function stackerRoute(zone: CenterZone, i: number): Waypoint[] {
  const a = lines[i].aisle;
  const put = zone.cell(0, zone.bays[i].y)[1],
    pick = centerDepth - 1 - put;
  // Stackers always drive south to north. The two return lanes use
  // separate charger rows and their partners follow one cycle later.
  const charger = chargers.find(
    (c) =>
      c.model === "stacker" &&
      c.x < centerWidth / 2 &&
      (i === 0 ? c.y < centerDepth / 2 : c.y > centerDepth / 2),
  )!;
  const y = charger.dockY;
  return [
    ...stop(fromTable, a, tableY),
    [storeStart, a, put],
    [storeStart + service, a, put],
    [pickStart, a, pick],
    [pickStart + service, a, pick],
    ...stop(dropoff, a, centerDepth - 1 - tableY),
    [773, a, 29],
    [791, a + 2, 29],
    [877, a + 2, y],
    ...stop(liftCharge, charger.x, y),
    [1230, a + 2, y],
    [1430, a + 2, 8],
    [1460, a, 8],
    [1800, a, 8],
    [period, a, tableY],
  ];
}

const routes = centerZones.map((zone) => ({
  shuttle: shuttleRoute(zone),
  stackers: lines.map((_, i) => stackerRoute(zone, i)),
}));

// The deck and forks keep their alignment during sideways travel. A dwell
// retains the arrival direction, even after seeking across the loop seam.
function travelYaw(zone: CenterZone, route: Waypoint[], t: number) {
  let end = route.findIndex(([tick]) => tick > t);
  for (let i = 1; i < route.length; i++) {
    const [, x, y] = route[end - 1],
      [, u, v] = route[end];
    if (x !== u || y !== v)
      return Math.atan2((v - y) * zone.sy, (u - x) * zone.sx);
    end = end === 1 ? route.length - 1 : end - 1;
  }
  return 0;
}

function ease(t: number, from: number, to: number) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

// Trapezoidal velocity keeps long trips at cruise speed. All changes of
// direction and handling operations start and end at zero speed.
function travel(
  zone: CenterZone,
  route: Waypoint[],
  t: number,
  roller: boolean,
): Sample {
  const end = route.findIndex(([tick]) => tick > t);
  const [t0, x, y] = route[end - 1],
    [t1, u, v] = route[end];
  const s = (t - t0) / (t1 - t0);
  const ramp = Math.min(0.25, 6 / (t1 - t0));
  const k =
    (s < ramp
      ? (s * s) / (2 * ramp)
      : s > 1 - ramp
        ? 1 - ramp - (1 - s) ** 2 / (2 * ramp)
        : s - ramp / 2) /
    (1 - ramp);
  return [
    ...zone.cell(x + (u - x) * k, y + (v - y) * k),
    roller ? (zone.sx > 0 ? 0 : Math.PI) : (zone.sy * Math.PI) / 2,
    ...zone.cell(u, v),
  ];
}

// The source reorders identical loads at the loop seam. Match by their
// exact terminal sample before joining the two tours for interpolation.
function repeatCargo(source: PayloadPose[][]) {
  const order = source[cycle].map((last) =>
    source[0].findIndex((first) => first.every((v, i) => v === last[i])),
  );
  if (order.includes(-1) || new Set(order).size !== order.length)
    throw new Error("Ambiguous cargo seam");
  const rows = source.map((row) =>
    row.map(
      ([kind, x, y, ...rest]): PayloadPose => [
        kind,
        x + coreX,
        recordedY(y),
        ...rest,
      ],
    ),
  );
  return [...rows, ...rows.slice(1).map((row) => order.map((i) => row[i]))];
}
export function distributionPreview(clip: Trajectory): Trajectory {
  if (
    clip.kind !== "preview" ||
    clip.scene !== "warehouse-24" ||
    clip.periodTicks !== cycle ||
    !clip.cargoFrames
  )
    throw new Error("Incompatible warehouse recording");
  const free = centerFloor(clip.free);
  const frames = Array.from({ length: period }, (_, tick) => {
    const robots = clip.frames[tick % cycle].map(
      ([x, y, yaw, gx, gy]): Sample => [
        x + coreX,
        recordedY(y),
        yaw,
        gx + coreX,
        recordedY(gy),
      ],
    );
    for (const zone of centerZones) {
      const t = tick + zone.offset;
      const route = routes[zone.index];
      robots[zone.roller] = travel(
        zone,
        route.shuttle,
        (tick + shuttleOffset(zone)) % cycle,
        true,
      );
      zone.stackers.forEach((slot, i) => {
        robots[slot] = travel(
          centerZones[zone.index % 2],
          route.stackers[i],
          liftTime(zone, i, t),
          false,
        );
      });
    }
    return robots;
  });
  return {
    ...clip,
    scene: centerName,
    free,
    frames,
    periodTicks: period,
    transfers: undefined,
    cargoFrames: repeatCargo(clip.cargoFrames),
  };
}

function liftTime(zone: CenterZone, i: number, t: number) {
  return (t + period + (zone.incoming ? 0 : cycle) - pickup[i].start) % period;
}
export function centerDeliveries(ticks: number[][]) {
  for (const zone of centerZones) {
    const at = (time: number) => (time + period - zone.offset) % period;
    for (const { sink } of zone.incoming ? receiving : shipping) {
      const end = sink.end + (zone.incoming ? 0 : shipDelay);
      ticks[zone.roller].push(at(end), at(end + cycle));
    }
    zone.stackers.forEach((slot, i) => {
      const start = pickup[i].start + (zone.incoming ? 0 : cycle);
      ticks[slot].push(at(start + stored), at(start + dropoff.end));
    });
  }
}

export function centerChapter(kind: number) {
  const { roller, stackers, offset } = centerZones[0];
  const start = pickup[0].start - offset;
  switch (kind) {
    case 4:
      return { slot: roller, tick: cycle - offset - 15 };
    case 5:
      return { slot: stackers[0], tick: start + stored - 36 };
    case 6:
      return { slot: roller, tick: rollerCharge.start - 15 - offset };
    case 7:
      return {
        slot: centerZones[2].roller,
        tick: shipDelay + shipping[0].sink.start - 18 - centerZones[2].offset,
      };
    case 8:
      return { slot: stackers[0], tick: start + picked - 33 };
  }
}

// A demo gauge that remains continuous across the loop seam.
function battery(
  slot: number,
  t: number,
  duration: number,
  { start, end }: Dwell,
) {
  const base = 43 + ((slot * 13) % 44);
  const spent = (t - end + duration) % duration;
  return (
    base +
    (t >= start && t < end
      ? (t - start) / (end - start)
      : 1 - spent / (duration - end + start)) *
      0.35
  );
}

function shuttle(frame: CenterFrame, zone: CenterZone, t: number) {
  const slot = zone.roller,
    r = frame.robots[slot];
  let phase: Handling["phase"] = during(t, rollerCharge) ? "charge" : "empty";
  function parcel(x: number, y: number) {
    const [u, v] = zone.cell(x, y);
    frame.parcels.push({ x: u, y: v, height: rollerHeight });
  }
  for (const [i, { tip, door, row, table }] of lines.entries()) {
    const { source, sink } = (zone.incoming ? receiving : shipping)[i];
    // A case can enter or leave the simulation only beyond a perimeter
    // door. Follow the two legs of the line, including adjacent cycles.
    const run = door - tip;
    const length = run + row - outside;
    const ticksPerMetre = 56;
    const transit = length * ticksPerMetre;
    const age = zone.incoming
      ? (source.start - t + cycle) % cycle
      : (t - sink.end + cycle) % cycle;
    for (let elapsed = age; elapsed <= transit; elapsed += cycle) {
      if (zone.incoming && elapsed === 0) continue;
      const distance = elapsed / ticksPerMetre;
      parcel(tip + Math.min(distance, run), row - Math.max(0, distance - run));
    }
    if (during(t, source)) {
      phase = "pick";
      const k = ease(t, source.start, source.end);
      if (zone.incoming) parcel(tip - k, row);
      else parcel(table + k, tableY);
    } else if (t >= source.end && t < sink.start) {
      phase = "carry";
      frame.parcels.push({ x: r.x, y: r.y, height: rollerHeight });
    } else if (during(t, sink)) {
      phase = "place";
      const k = ease(t, sink.start, sink.end);
      if (zone.incoming) parcel(table + 1 - k, tableY);
      else parcel(tip - 1 + k, row);
    }
    if (zone.incoming) {
      if (t >= sink.end && t < pickup[i].start) parcel(table, tableY);
    } else {
      const ready = (pickup[i].start + dropoff.end - shipDelay) % cycle;
      if ((t - ready + cycle) % cycle < (source.start - ready + cycle) % cycle)
        parcel(table, tableY);
    }
  }
  frame.handling[slot] = {
    model: "roller",
    travelYaw: travelYaw(zone, routes[zone.index].shuttle, t),
    zone: zone.index,
    height: rollerHeight,
    reach: 0,
    loaded: phase === "carry",
    battery: battery(slot, t, cycle, rollerCharge),
    phase,
  };
}

function stacker(frame: CenterFrame, zone: CenterZone, i: number, t: number) {
  const slot = zone.stackers[i],
    r = frame.robots[slot];
  const put = zone.bays[i],
    pick = centerZones[zone.index ^ 2].bays[i];
  const storing = t < pickStart,
    bay = storing ? put : pick;
  const step = t - (storing ? storeStart : pickStart);
  const height =
    rollerHeight +
    (shelfHeight(bay.level) - rollerHeight) *
      (ease(step, 0, riseTime) - ease(step, transfer + forkTime, service));
  const reach =
    ease(step, riseTime, transfer) - ease(step, transfer, transfer + forkTime);
  const loaded =
    (t >= fromTable.end && t < stored) || (t >= picked && t < dropoff.start);
  const serving = step >= 0 && step < service;
  let phase: Handling["phase"] = loaded ? "carry" : "empty";
  if (during(t, fromTable)) phase = "pick";
  else if (during(t, dropoff)) phase = "place";
  else if (during(t, liftCharge)) phase = "charge";
  else if (serving) {
    if (step < riseTime || step >= transfer + forkTime) phase = "lift";
    else phase = storing ? "place" : "pick";
  }
  frame.handling[slot] = {
    model: "stacker",
    travelYaw: travelYaw(
      centerZones[zone.index % 2],
      routes[zone.index].stackers[i],
      t,
    ),
    zone: zone.index % 2,
    height,
    reach,
    loaded,
    level: serving ? bay.level : undefined,
    battery: battery(slot, t, period, liftCharge),
    phase,
  };
  let shift: number | undefined;
  if (during(t, fromTable)) shift = 1 - ease(t, fromTable.start, fromTable.end);
  else if (during(t, dropoff)) shift = ease(t, dropoff.start, dropoff.end);
  else if (loaded) shift = -reach;
  if (shift !== undefined)
    frame.parcels.push({ x: r.x + zone.sx * shift, y: r.y, height });
  if (t >= stored && t < picked + cycle) {
    const [x, y] = zone.cell(put.x, put.y);
    frame.parcels.push({ x, y, height: shelfHeight(put.level) });
  }
}

export function centerFrame(frame: TrainingFrame): CenterFrame {
  const view: CenterFrame = {
    ...frame,
    parcels: [],
    handling: [],
    dockSlots: [],
  };
  for (const zone of centerZones) {
    const t = frame.tick + zone.offset;
    shuttle(view, zone, (frame.tick + shuttleOffset(zone)) % cycle);
    zone.stackers.forEach((_, i) =>
      stacker(view, zone, i, liftTime(zone, i, t)),
    );
  }
  // Low-lift units use flush inductive pads while turning in place at an
  // empty corner of the recorded route. Never reroute the recording.
  view.dockSlots = chargers.map((c) =>
    view.robots.findIndex((r, slot) => {
      if (r.x !== c.x || r.y !== c.dockY) return false;
      const unit = view.handling[slot];
      return unit
        ? unit.model === c.model && unit.phase === "charge"
        : c.model === "low" && !view.cargo?.some((p) => p[5] === slot);
    }),
  );
  return view;
}
