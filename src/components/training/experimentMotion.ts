import { allRobotModels, type RobotModel } from "../../domain/robot/types.ts";

export type Profile = {
  speed: number;
  acceleration: number;
  deceleration: number;
  jerk: number;
};
export type Motion = Partial<Record<RobotModel, Profile>>;
export const dynamics = ["acceleration", "deceleration", "jerk"] as const;

// Preserve the baseline ramp times where the warehouse controller's limits allow it.
export function automaticProfile(
  reference: number,
  speed = reference,
): Profile {
  const scale = (value: number, cap: number) =>
    Math.max(
      0.1,
      Math.min(cap, Math.round((value * speed * 10) / reference) / 10),
    );
  return {
    speed,
    acceleration: scale(2, 3),
    deceleration: scale(3, 3),
    jerk: scale(30, 30),
  };
}

export function matchesProfile(a: Profile, b: Profile) {
  return a.speed === b.speed && dynamics.every((k) => a[k] === b[k]);
}

export function validMotion(motion?: Motion) {
  if (!motion) return true;
  return Object.values(motion).every((profile) =>
    (["speed", ...dynamics] as const).every((k) => {
      const value = profile[k];
      return (
        value >= 0.1 &&
        value <= (k === "jerk" ? 30 : 3) &&
        Number.isInteger(value * 10)
      );
    }),
  );
}

// API responses may reorder model and profile keys.
export function motionKey(motion?: Motion) {
  if (!motion) return;
  return JSON.stringify(
    Object.fromEntries(
      allRobotModels.flatMap((model) => {
        const p = motion[model];
        if (!p) return [];
        const { speed, acceleration, deceleration, jerk } = p;
        return [[model, { speed, acceleration, deceleration, jerk }]];
      }),
    ),
  );
}

export function experimentError(message: string, ko: boolean) {
  switch (message) {
    case "PlanningTimeout":
    case "BUDGET":
      return ko ? "탐색 한도 초과" : "Search limit reached";
    case "WALL_BUDGET_EXCEEDED":
      return ko ? "계산 시간 초과" : "Compute time exceeded";
    case "PRIORITIES_FAILED":
    case "NoSolution":
    case "EXHAUSTED":
      return ko ? "경로 탐색 실패" : "No route found";
  }
  if (
    !message.includes("unsafe warehouse unit profile") &&
    !message.includes("warehouse unit motion failed to arrive")
  )
    return message;
  return ko
    ? "시뮬레이터가 주행 조건을 거부해 실행을 중단했습니다. 상세 주행 설정에서 수동 조정을 해제하거나 속도를 변경하세요."
    : "The simulator rejected these motion limits. Disable manual adjustment or change the speed and retry.";
}
