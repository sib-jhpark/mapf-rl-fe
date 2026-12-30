import {
  W,
  H,
  cell,
  access,
  starts,
  slots,
  desks,
  free,
  blocks,
  chargers,
  ports,
  docks,
  bands,
  closure,
  operatorY,
} from "../../domain/map/fulfillment.ts";

export const probes = [
  { id: "M020", x: 60, y: 51, heading: "N", target: "PA5" },
  { id: "G021", x: 60, y: 57, heading: "S", target: "PG5" },
  { id: "P010", x: 60, y: 48, heading: "N", target: "PA3" },
];
const scenes = [
  [
    "균등 분류",
    "기준 부하",
    "6초마다 한 박스를 요청하고 네 출하 방면에 고르게 배정합니다. R10·R11에서 작업자 4명이 AGV 도착 후 바코드를 스캔하고 상자를 싣습니다.",
    "시간당 상차 수 · 주문 지연 p95",
  ],
  [
    "방면 쏠림",
    "OUT 3 집중",
    "30–40분에 요청한 100건 중 70건이 OUT 3으로 향합니다. 나머지 세 방면은 각 10건입니다.",
    "하차점 대기 · 다른 방면 지연",
  ],
  [
    "협로 대향",
    "중앙 통로 대치",
    "M020과 G021이 서로 반대편 주차점으로 이동합니다. P010의 후속 출발을 없애거나 0·8·16초로 바꿉니다.",
    "대치 시간 · 후퇴 · 180초 내 완료",
  ],
  [
    "입고 집중",
    "한꺼번에 입고",
    "30–32분에 도착할 박스 20개를 30분에 동시에 공급합니다. 출고 요청 시각은 유지합니다.",
    "적치 지연 · 입고점 대기",
  ],
  [
    "중앙 차단",
    "외곽 우회",
    "실험 시작 전 중앙 (60, 54)를 닫습니다. 양쪽 우회로로 주차점에 접근할 수 있습니다.",
    "우회 거리 · 외곽 통로 대기",
  ],
  [
    "동시 출발",
    "100대의 개별 목표",
    "AMR 60대는 랙 접근 칸, AGV 40대는 출하 대기 구역의 서로 다른 목표로 출발합니다. 도착 후 위치를 유지합니다.",
    "전원 완료 시간 · 600초 내 미도착 수",
  ],
];
export const scenarios = scenes.map(([name, title, condition, metric], i) => ({
  id: "S" + i,
  name,
  title,
  condition,
  metric,
}));
function workload() {
  const orders = [],
    byType: Record<"P" | "M", number[]> = { P: [], M: [] };
  slots.forEach((s, i) => byType[s.type].push(i));
  const nextPickup = new Map<string, number>();
  // Unique locations for the entire episode. The coprime stride spreads tasks across all four zones.
  for (let j = 0; j < 750; j++) {
    const t = j * 6,
      out = 1 + ((j + 2) % 4),
      side = Math.floor(j / 4) % 2 ? "b" : "a";
    const skew =
      t >= 1800 && t < 2400 ? [3, 3, 3, 1, 3, 3, 2, 3, 3, 4][j % 10] : out;
    const type = j % 2 ? "P" : "M",
      list = byType[type],
      k = Math.floor(j / 2);
    const store =
      list[
        ((k - 16) * 137 + (type === "M" ? 24 : 98) + 10 * list.length) %
          list.length
      ];
    const desk = desks[(j + Math.floor(j / desks.length) + 1) % desks.length];
    const index = nextPickup.get(desk.id) ?? 0;
    nextPickup.set(desk.id, 1 - index);
    orders.push({
      box: "B" + String(j + 1).padStart(3, "0"),
      arrival: t < 180 ? null : t - 180,
      S3arrival: t < 180 ? null : t >= 1980 && t < 2100 ? 1800 : t - 180,
      store,
      input: "I" + (1 + (Math.floor(j / 2) % 4)) + (j % 2 ? "b" : "a"),
      desk: desk.id,
      pickup: desk.pickups[index],
      release: t,
      output: "O" + out + side,
      S1output: "O" + skew + side,
    });
  }
  return { orders, serviceSeconds: 2.5, workerSeconds: 8, truckLoadSeconds: 8 };
}

function simultaneous() {
  const used = new Set(starts.map((r) => cell(r.x, r.y)));
  return starts.map((r, j) => {
    if (r.type === "G") {
      const n = ((j - 60) * 17 + 21) % 40;
      return {
        id: r.id,
        name: "출하 접근",
        x: 5 + Math.floor(n / 10) * 30 + 2 * (n % 10),
        y: 80,
      };
    }
    for (let k = 0; k < slots.length; k++) {
      const s = slots[((j + k) * 137 + 177) % slots.length],
        { x, y } = access(s);
      if (s.type !== r.type || used.has(cell(x, y))) continue;
      used.add(cell(x, y));
      return { id: r.id, name: s.zone, x, y };
    }
    throw Error("목표 부족");
  });
}
export const brief = {
  design: "FC-100 / 0.5",
  units: "m, s",
  origin: "SW cell [0,0]; x east, y north",
  width: W,
  height: H,
  cellSize: 1,
  blockedRectangles: blocks,
  docks,
  ports,
  slots,
  desks,
  workers: desks.map(({ id, zone, x }) => ({
    desk: id,
    zone,
    x,
    y: operatorY,
    bench: { x: x + 1, y: operatorY },
  })),
  chargers,
  starts,
  bands,
  portsAreEndpoints: true,
  vehicleTypes: { P: "팔레트 AMR", M: "이동랙 AMR", G: "분류 AGV" },
  freeCells: free.flat().filter(Boolean).length,
  observation: "local only",
  episode: { warmup: 900, measurement: 3600, drain: 900 },
  scenarios,
  continuous: workload(),
  S2: { probes, releaseSecondsP010: [null, 0, 8, 16], limit: 180 },
  S4: { closed: [closure] },
  S5: { goals: simultaneous(), limit: 600 },
};
