// The map, fleet list and key share a 24-unit view box centred on the robot.
export const robotModels = ["lift", "roller", "stacker"] as const;
export const fulfillmentModels = ["P", "M", "G"] as const;
export type RobotModel =
  | (typeof robotModels)[number]
  | (typeof fulfillmentModels)[number];

const standard = {
  lift: {
    ko: "저상형",
    en: "Lift",
    path: "M10 0 A10 10 0 1 1 -10 0 A10 10 0 1 1 10 0 Z",
  },
  roller: {
    ko: "컨베이어",
    en: "Roller",
    path: "M-7 -10 H7 Q10 -10 10 -7 V7 Q10 10 7 10 H-7 Q-10 10 -10 7 V-7 Q-10 -10 -7 -10 Z",
  },
  stacker: {
    ko: "고층 랙",
    en: "High bay",
    path: "M0 -11 L10 -3.5 L6.5 9 H-6.5 L-10 -3.5 Z",
  },
};

export const robotSymbols = {
  ...standard,
  P: { ...standard.stacker, ko: "팔레트", en: "Pallet" },
  M: { ...standard.lift, ko: "이동랙", en: "Rack" },
  G: { ...standard.roller, ko: "분류 AGV", en: "Sort AGV" },
};
