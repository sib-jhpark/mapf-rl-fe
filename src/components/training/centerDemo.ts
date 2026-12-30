import type {
  TrainingFrame,
  Trajectory,
} from "../../contracts/adapters/localTraining.ts";
import {
  aisleX,
  beltEnd,
  beltStart,
  centerFloor,
  centerName,
  centerZones,
  coreX,
  coreY,
  inbound,
  outbound,
  rollerHeight,
  shelfHeight,
  type CenterZone,
} from "./centerLayout.ts";

// Scripted, seekable exhibit. No commands, telemetry or live policy inputs.
// One high-bay round trip takes the full recording. Its partner runs half
// a cycle later, so each buffer has one producer and consumer at a time.
const period = 914,
  shuttlePeriod = period / 2;
// A handoff occupies one stationary dwell. Drives, parcels, the HUD and
// completion counts all use the same inclusive start and exclusive end.
type Dwell = { start: number; end: number };
const handoff = (start: number): Dwell => ({ start, end: start + 25 });
const during = (t: number, { start, end }: Dwell) => t >= start && t < end;
const infeed = handoff(0),
  toBuffer = handoff(90),
  fromBuffer = handoff(173),
  outfeed = handoff(263),
  rollerCharge = { start: 325, end: 420 };
const toTable = handoff(0),
  liftCharge = { start: 53, end: 110 },
  fromTable = handoff(138);
const riseTime = 58,
  forkTime = 14,
  transfer = riseTime + forkTime,
  service = 2 * transfer;
const storeStart = 333,
  pickStart = 583,
  stored = storeStart + transfer,
  picked = pickStart + transfer;

type Waypoint = [tick: number, x: number, y: number];
type Sample = Trajectory["frames"][number][number];
type Parcel = { x: number; y: number; height: number };
export type Handling = {
  model: "roller" | "stacker";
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
};
export function isCenter(scene: Pick<TrainingFrame, "kind" | "scene">) {
  return scene.kind === "preview" && scene.scene === centerName;
}
export function isCenterFrame(frame: TrainingFrame): frame is CenterFrame {
  return isCenter(frame) && "handling" in frame && "parcels" in frame;
}

const shuttleRoute: Waypoint[] = [
  [infeed.start, 11, inbound],
  [infeed.end, 11, inbound],
  [toBuffer.start, 6, inbound],
  [toBuffer.end, 6, inbound],
  [fromBuffer.start, 6, outbound],
  [fromBuffer.end, 6, outbound],
  [outfeed.start, 11, outbound],
  [outfeed.end, 11, outbound],
  [rollerCharge.start, 11, 4],
  [rollerCharge.end, 11, 4],
  [shuttlePeriod, 11, inbound],
];

function stackerRoute(zone: CenterZone, index: number): Waypoint[] {
  const put = zone.bays[index],
    pick = zone.bays[1 - index];
  const a = aisleX[index],
    b = aisleX[1 - index];
  const route: Waypoint[] = [
    [toTable.start, 4, outbound],
    [toTable.end, 4, outbound],
    [liftCharge.start, 4, 4],
    [liftCharge.end, 4, 4],
    [fromTable.start, 4, inbound],
    [fromTable.end, 4, inbound],
    [213, 4, 7],
  ];
  if (a !== 4) route.push([269, a, 7]);
  route.push(
    [storeStart, a, put.y],
    [storeStart + service, a, put.y],
    [505, a, 16],
    [555, b, 16],
    [pickStart, b, pick.y],
    [pickStart + service, b, pick.y],
    // Step away from the pick face before returning. The partner
    // replenishes that same face via the other side of the aisle.
    [754, b + 2, pick.y],
    [820, b + 2, 7],
    [890, 4, 7],
    [period, 4, outbound],
  );
  return route;
}

function ease(t: number, from: number, to: number) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

// Omnidirectional platforms keep their transfer axis aligned to the line.
// Interpolate just the base here. The deck, forks and cases share the same
// interpolated base at display time, even at a fractional seek position.
function travel(
  zone: CenterZone,
  route: Waypoint[],
  t: number,
  roller: boolean,
): Sample {
  const end = route.findIndex(([tick]) => tick > t);
  const [t0, x, y] = route[end - 1],
    [t1, u, v] = route[end];
  const k = ease(t, t0, t1);
  const position = zone.cell(x + (u - x) * k, y + (v - y) * k);
  const goal = zone.cell(u, v);
  return [
    ...position,
    roller ? (zone.sx > 0 ? 0 : Math.PI) : (zone.sy * Math.PI) / 2,
    ...goal,
  ];
}

// Expand only the validated local recording. Retain its 24 lift chassis
// and payload identity across the seam, omitting the old vacuum transfers.
export function distributionPreview(clip: Trajectory): Trajectory {
  if (
    clip.kind !== "preview" ||
    clip.scene !== "warehouse-24" ||
    clip.periodTicks !== period ||
    !clip.cargoFrames
  )
    throw new Error("Incompatible warehouse recording");
  const free = centerFloor(clip.free);
  const routes = centerZones.map((zone) =>
    zone.stackers.map((_, i) => stackerRoute(zone, i)),
  );
  const frames = clip.frames.map((base, tick) => {
    const robots = base.map(
      ([x, y, yaw, gx, gy]): Sample => [
        x + coreX,
        y + coreY,
        yaw,
        gx + coreX,
        gy + coreY,
      ],
    );
    for (const zone of centerZones) {
      const t = tick + zone.offset;
      robots[zone.roller] = travel(zone, shuttleRoute, t % shuttlePeriod, true);
      zone.stackers.forEach((slot, i) => {
        robots[slot] = travel(
          zone,
          routes[zone.index][i],
          (t + i * shuttlePeriod) % period,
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
    transfers: undefined,
    cargoFrames: clip.cargoFrames.map((row) =>
      row.map(([kind, x, y, ...rest]) => [kind, x + coreX, y + coreY, ...rest]),
    ),
  };
}

export function centerDeliveries(ticks: number[][]) {
  for (const zone of centerZones) {
    zone.stackers.forEach((slot, i) => {
      const at = (t: number) =>
        (t + period - zone.offset + i * shuttlePeriod) % period;
      ticks[slot].push(at(toTable.end), at(stored));
      ticks[zone.roller].push(at(toBuffer.end), at(outfeed.end));
    });
  }
}

export function centerChapter(kind: number) {
  const { roller, stackers, offset } = centerZones[0];
  switch (kind) {
    case 4:
      return { slot: roller, tick: shuttlePeriod - offset - 15 };
    case 5:
      return { slot: stackers[0], tick: stored - 36 - offset };
    case 6:
      return { slot: roller, tick: rollerCharge.start - 15 - offset };
    case 7:
      return { slot: roller, tick: outfeed.start - 18 - offset };
    case 8:
      return { slot: stackers[0], tick: picked - 33 - offset };
  }
}

// Opportunity charging replaces only the small amount used during a tour.
// The value is a demo gauge, continuous across the recording boundary.
function battery(
  slot: number,
  t: number,
  cycle: number,
  { start, end }: Dwell,
) {
  const base = 43 + ((slot * 13) % 44);
  const spent = (t - end + cycle) % cycle;
  return (
    base +
    (t >= start && t < end
      ? (t - start) / (end - start)
      : 1 - spent / (cycle - end + start)) *
      0.35
  );
}

function shuttle(frame: CenterFrame, zone: CenterZone, t: number) {
  const slot = zone.roller;
  const r = frame.robots[slot];
  const loaded =
    (t >= infeed.end && t < toBuffer.start) ||
    (t >= fromBuffer.end && t < outfeed.start);
  let phase: Handling["phase"] = loaded ? "carry" : "empty";
  if (during(t, infeed) || during(t, fromBuffer)) phase = "pick";
  else if (during(t, toBuffer) || during(t, outfeed)) phase = "place";
  else if (during(t, rollerCharge)) phase = "charge";
  frame.handling[slot] = {
    model: "roller",
    zone: zone.index,
    height: rollerHeight,
    reach: 0,
    loaded,
    battery: battery(slot, t, shuttlePeriod, rollerCharge),
    phase,
  };
  function line(x: number, y: number) {
    const [u, v] = zone.cell(x, y);
    frame.parcels.push({ x: u, y: v, height: rollerHeight });
  }
  // Pitched cartons enter and leave under scanner hoods. Their positions
  // depend only on the sample time, including boxes from adjacent cycles.
  const transit = 760;
  for (let ahead = shuttlePeriod - t; ahead <= transit; ahead += shuttlePeriod)
    line(beltStart + ((beltEnd - beltStart) * ahead) / transit, inbound);
  for (
    let age = (t - outfeed.end + shuttlePeriod) % shuttlePeriod;
    age <= transit;
    age += shuttlePeriod
  )
    line(beltStart + ((beltEnd - beltStart) * age) / transit, outbound);
  if (loaded) frame.parcels.push({ x: r.x, y: r.y, height: rollerHeight });
  if (during(t, infeed))
    line(beltStart - ease(t, infeed.start, infeed.end), inbound);
  if (t >= toBuffer.start && t < fromTable.start)
    line(6 - ease(t, toBuffer.start, toBuffer.end), inbound);
  if (t >= toTable.end && t < fromBuffer.end)
    line(5 + ease(t, fromBuffer.start, fromBuffer.end), outbound);
  if (during(t, outfeed))
    line(11 + ease(t, outfeed.start, outfeed.end), outbound);
}

function stacker(frame: CenterFrame, zone: CenterZone, i: number, t: number) {
  const slot = zone.stackers[i],
    r = frame.robots[slot];
  const put = zone.bays[i],
    pick = zone.bays[1 - i];
  const storing = t < 505;
  const bay = storing ? put : pick;
  // Each lift has a 5.8 s rise and descent. Only extend after the
  // carriage has stopped at the target beam, never while travelling.
  const start = storing ? storeStart : pickStart;
  const step = t - start;
  const height =
    rollerHeight +
    (shelfHeight(bay.level) - rollerHeight) *
      (ease(step, 0, riseTime) - ease(step, transfer + forkTime, service));
  const reach =
    ease(step, riseTime, transfer) - ease(step, transfer, transfer + forkTime);
  const loaded = (t >= fromTable.end && t < stored) || t >= picked;
  const serving = step >= 0 && step < service;
  let phase: Handling["phase"] = loaded ? "carry" : "empty";
  if (during(t, toTable)) phase = "place";
  else if (during(t, liftCharge)) phase = "charge";
  else if (during(t, fromTable)) phase = "pick";
  else if (serving) {
    if (step < riseTime || step >= transfer + forkTime) phase = "lift";
    else phase = storing ? "place" : "pick";
  }
  frame.handling[slot] = {
    model: "stacker",
    zone: zone.index,
    height,
    reach,
    loaded,
    level: serving ? bay.level : undefined,
    battery: battery(slot, t, period, liftCharge),
    phase,
  };
  let shift: number | undefined;
  if (during(t, toTable)) shift = ease(t, toTable.start, toTable.end);
  else if (during(t, fromTable))
    shift = 1 - ease(t, fromTable.start, fromTable.end);
  else if (loaded) shift = -reach;
  if (shift !== undefined)
    frame.parcels.push({ x: r.x + zone.sx * shift, y: r.y, height });
  // At full extension the case changes support. The other stacker picks
  // it up half a cycle later, including on the far side of the time seam.
  if (t >= stored || t < picked - shuttlePeriod) {
    const [x, y] = zone.cell(put.x, put.y);
    frame.parcels.push({ x, y, height: shelfHeight(put.level) });
  }
}

export function centerFrame(frame: TrainingFrame): CenterFrame {
  const view: CenterFrame = { ...frame, parcels: [], handling: [] };
  for (const zone of centerZones) {
    const t = frame.tick + zone.offset;
    shuttle(view, zone, t % shuttlePeriod);
    zone.stackers.forEach((_, i) =>
      stacker(view, zone, i, (t + i * shuttlePeriod) % period),
    );
  }
  return view;
}
