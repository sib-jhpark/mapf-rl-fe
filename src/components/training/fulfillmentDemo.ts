import { rollerHeight } from "./centerLayout.ts";
import type {
  Trajectory,
  TrainingFrame,
  PayloadPose,
} from "../../contracts/adapters/localTraining.ts";
import {
  cell,
  desks,
  fulfillmentCells,
  starts,
  pathTo,
  ports,
  operatorY,
  type Robot,
} from "../../domain/map/fulfillment.ts";

// Fixed choreography for the policy viewer only. Times are 100 ms ticks.
// A drop at each desk precedes the AGV pickup and the carrier return.
type Stop = string | [number, number];
type Action = "pick" | "place" | "charge" | "wait";
type Leg = [to: Stop, action: Action];
type Visit = { name: string; action: Action; start: number; end: number };
type Pose = Trajectory["frames"][number][number];
type Handoff = { drop: Visit; pickup: Visit; collect: Visit; kind: 2 | 3 };
type Clip = Trajectory & { visits: Visit[][]; handoffs: Handoff[] };
type Carton = { x: number; y: number; height: number };
const work: Record<string, Leg[]> = {
  P010: [
    [[23, 43], "pick"],
    ["R10a-IN", "place"],
  ],
  M020: [
    [[54, 41], "pick"],
    ["R10b-IN", "place"],
  ],
  M025: [
    [[65, 41], "pick"],
    ["R11a-IN", "place"],
  ],
  P015: [
    [[96, 43], "pick"],
    ["R11b-IN", "place"],
  ],
  G009: [
    ["R10a-G", "pick"],
    ["O1b", "place"],
  ],
  G017: [
    ["R10b-G", "pick"],
    ["O2b", "place"],
  ],
  G021: [
    ["R11a-G", "pick"],
    ["O3a", "place"],
  ],
  G029: [
    ["R11b-G", "pick"],
    ["O4a", "place"],
  ],
  P005: [
    ["R10a-OUT", "pick"],
    ["EP2-1", "place"],
  ],
  M010: [
    ["R10b-OUT", "pick"],
    ["EM2-10", "place"],
  ],
  M035: [
    ["R11a-OUT", "pick"],
    ["EM3-5", "place"],
  ],
  P020: [
    ["R11b-OUT", "pick"],
    ["EP3-4", "place"],
  ],
  P001: [
    ["I1a", "pick"],
    [[9, 17], "place"],
  ],
  P006: [
    ["I1b", "pick"],
    [[21, 17], "place"],
  ],
  P011: [
    ["I4a", "pick"],
    [[99, 17], "place"],
  ],
  P016: [
    ["I4b", "pick"],
    [[111, 17], "place"],
  ],
  M006: [
    ["I2a", "pick"],
    [[39, 23], "place"],
  ],
  M016: [
    ["I2b", "pick"],
    [[54, 24], "place"],
  ],
  M021: [
    ["I3a", "pick"],
    [[65, 24], "place"],
  ],
  M031: [
    ["I3b", "pick"],
    [[80, 23], "place"],
  ],
  P002: [["CH02", "charge"]],
  P017: [["CH10", "charge"]],
  M003: [["CH03", "charge"]],
  M038: [["CH11", "charge"]],
  G002: [["CH06", "charge"]],
  G003: [["CH07", "charge"]],
  G004: [["CH08", "charge"]],
  G038: [["CH14", "charge"]],
  G039: [["CH15", "charge"]],
  G040: [["CH16", "charge"]],
  M015: [["PA3", "wait"]],
  G025: [["PG5", "wait"]],
};

const offsets: Record<string, number> = {
  P010: 0,
  M020: 10,
  M025: 20,
  P015: 0,
  G009: 340,
  G017: 316,
  G021: 310,
  G029: 380,
  P005: 180,
  M010: 320,
  M035: 377,
  P020: 258,
  M015: 720,
  G025: 100,
  G011: 119,
  G012: 64,
  G016: 196,
  G022: 274,
  G032: 350,
};
const period = 1400;
const homes = new Set(starts.map((r) => cell(r.x, r.y)));

// The other robots cycle between staging positions and local aisles.
function localTrip({ type, x, y }: Robot): Leg[] {
  if (type === "G") {
    const u = x < 30 ? 15 : x < 60 ? 45 : x < 90 ? 75 : 105;
    return [[[u + (x < u ? -7 : 7), y >= 76 ? 80 : y + 4], "wait"]];
  }
  if (type === "P") {
    const v = y < 30 ? 28 : y === 30 ? 32 : 43;
    return [[[x < 15 ? 6 : x < 60 ? 22 : x < 105 ? 97 : 113, v], "wait"]];
  }
  if (y > 40) return [[[x, 42], "wait"]];
  if (y < 17) return [[[x, 18], "wait"]];
  return [[[x, y + 5], "wait"]];
}
function tour(r: Robot, slot: number) {
  const legs = work[r.id] ?? localTrip(r);
  const time = offsets[r.id] ?? (slot * 83) % 360;
  const visits: Visit[] = [];
  const frames: Pose[] = [];
  let { x, y } = r;
  let yaw = r.heading === "N" ? Math.PI / 2 : r.heading === "E" ? 0 : Math.PI;
  const initial = yaw;
  function wait(n: number, gx = x, gy = y) {
    const stop: Pose = [x, y, yaw, gx, gy];
    for (let i = 0; i < n; i++) frames.push(stop);
  }
  function turn(to: number, gx = x, gy = y) {
    const delta = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
    const ticks = Math.round(Math.abs(delta) * 4);
    for (let i = 0; i < ticks; i++)
      frames.push([x, y, yaw + (delta * i) / ticks, gx, gy]);
    yaw = to;
  }
  function drive(route: [number, number][]) {
    const [gx, gy] = route[route.length - 1];
    for (let i = 1; i < route.length; ) {
      const dx = route[i][0] - x,
        dy = route[i][1] - y;
      turn(Math.atan2(dy, dx), gx, gy);
      let end = i;
      while (
        end + 1 < route.length &&
        route[end + 1][0] - route[end][0] === dx &&
        route[end + 1][1] - route[end][1] === dy
      )
        end++;
      // One acceleration and braking ramp per straight section.
      const length = end - i + 1,
        ticks = length * 7 + 5;
      for (let t = 0; t < ticks; t++) {
        const u = Math.min(t, ticks - t);
        const d = (u < 5 ? (u * u) / 10 : u - 2.5) / 7;
        const progress = t < ticks / 2 ? d : length - d;
        frames.push([x + dx * progress, y + dy * progress, yaw, gx, gy]);
      }
      [x, y] = route[end];
      i = end + 1;
    }
  }
  wait(time);
  const repeats = work[r.id] ? 1 : 3;
  let from = { x: r.x, y: r.y };
  const stops = legs.map(([to, action]) => {
    const dest = typeof to === "string" ? ports[to] : { x: to[0], y: to[1] };
    const route = pathTo(from, dest, r.type, false, homes);
    from = dest;
    return { route, action, name: typeof to === "string" ? to : "" };
  });
  const home = pathTo(from, r, r.type, false, homes);
  for (let i = 0; i < repeats; i++) {
    const begin = frames.length;
    for (const { name, action, route } of stops) {
      drive(route);
      const start = frames.length;
      wait(action === "charge" ? 150 : action === "wait" ? 40 : 25);
      visits.push({ name, action, start, end: frames.length });
    }
    drive(home);
    turn(initial);
    if (i < repeats - 1) wait(380 - (frames.length - begin));
  }
  if (frames.length > period)
    throw new Error(
      "FC-100 preview exceeds period: " + r.id + " " + frames.length,
    );
  wait(period - frames.length);
  return { frames, visits };
}

export function fulfillmentPreview(): Clip {
  const tours = starts.map(tour);
  const visits = tours.map((t) => t.visits);
  const scheduled = new Map<string, { visit: Visit; slot: number }>();
  visits.forEach((stops, slot) => {
    for (const visit of stops)
      if (visit.name) scheduled.set(visit.name, { visit, slot });
  });
  const handoffs = desks.map((d): Handoff => {
    const from = scheduled.get(d.drop)!;
    return {
      drop: from.visit,
      pickup: scheduled.get(d.pickup)!.visit,
      collect: scheduled.get(d.collect)!.visit,
      kind: starts[from.slot].type === "P" ? 3 : 2,
    };
  });
  return {
    kind: "preview",
    contractVersion: "1.0.0",
    scene: "FC-100",
    tickMs: 100,
    periodTicks: period,
    free: fulfillmentCells,
    frames: Array.from({ length: period }, (_, t) =>
      tours.map((tour) => tour.frames[t]),
    ),
    visits,
    handoffs,
  };
}
export function isFulfillmentClip(c: Trajectory): c is Clip {
  return c.free === fulfillmentCells && "visits" in c;
}

function progress(t: number, start: number, end: number) {
  const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

// The same position drives the worker's hands, the plan and the 3D carton.
export function handPose(reach: number) {
  return {
    y: operatorY + 0.49 + (58 - operatorY - 0.49) * reach,
    height: 0.98 + (rollerHeight - 0.98) * reach,
  };
}

export function fulfillmentFrame(c: Clip, frame: TrainingFrame) {
  const cargo: PayloadPose[] = [];
  frame.cargo = cargo;
  frame.cartons = [];
  const services: (Visit | undefined)[] = [];
  const t = frame.tick;
  const parcels: Carton[] = [];
  const emptyCarriers = new Set<number>();
  const reaches = c.handoffs.map(({ drop, pickup, collect, kind }, i) => {
    const { x } = desks[i];
    // An unowned empty carrier stays visible on the recessed return lane.
    if (t >= drop.end && t < collect.start) {
      const start = drop.end + 20,
        end = collect.start - 20;
      const across = progress(t, start + 15, end - 15);
      const inset = progress(t, start, start + 15) - progress(t, end - 15, end);
      cargo.push([kind, x - 2 + 4 * across, 50 + inset, Math.PI / 2, 0, -1, 0]);
    }
    const lowered = progress(t, pickup.start + 2, pickup.start + 17);
    const reach = lowered - progress(t, pickup.start + 17, pickup.end);
    if (t >= drop.end && t < pickup.end) {
      // A sealed carton travels from the AMR side to the operator's table.
      const hands = handPose(lowered);
      const towards = progress(t, drop.end, drop.end + 51);
      const across = progress(t, drop.end + 51, pickup.start);
      parcels.push({
        x: x - 2 + 2 * across,
        y: 52 + (operatorY - 52) * towards + (hands.y - operatorY) * across,
        height: hands.height,
      });
    }
    return reach;
  });
  for (const [i, visits] of c.visits.entries()) {
    services.push(visits.find((v) => t >= v.start && t < v.end));
    const [pick, place] = visits;
    if (pick.action !== "pick" || t < pick.start || t >= place.end) continue;
    const robot = frame.robots[i],
      model = starts[i].type;
    if (model === "G") {
      if (t >= pick.end) {
        const unloading = progress(t, place.start, place.end);
        frame.cartons.push(i);
        parcels.push({
          x: robot.x,
          y: robot.y + unloading,
          height: rollerHeight,
        });
      }
    } else {
      if (ports[pick.name]?.kind === "collect") emptyCarriers.add(i);
      const lift = Math.min(1, (t - pick.start) / 25, (place.end - t) / 25);
      cargo.push([
        model === "P" ? 3 : 2,
        robot.x,
        robot.y,
        robot.yawRadians!,
        lift,
        i,
        lift,
      ]);
    }
  }
  return Object.assign(frame, { services, parcels, reaches, emptyCarriers });
}
export function isFulfillmentFrame(
  f: TrainingFrame,
): f is ReturnType<typeof fulfillmentFrame> {
  return f.free === fulfillmentCells && "services" in f;
}
export function fulfillmentChapter(c: Clip, id: number) {
  const names: Record<number, string> = {
    2: "R10b-IN",
    3: "R11b-IN",
    4: "I1a",
    6: "CH06",
    7: "O3a",
    9: "R10a-OUT",
    10: "R10b-G",
    11: "R11a-G",
  };
  for (const [slot, visits] of c.visits.entries()) {
    const stop = visits.find((v) => v.name === names[id]);
    if (stop)
      return {
        slot,
        tick: Math.max(0, stop.start - (id === 2 || id === 3 ? 70 : 15)),
      };
  }
}
