export const profiles = {
  performance: { shadow: 1024, pixels: 850000, detail: Infinity },
  balanced: { shadow: 2048, pixels: 1800000, detail: 60 },
  high: { shadow: 4096, pixels: 4200000, detail: 0 },
};
export type Profile = keyof typeof profiles;
export type Quality = "auto" | Profile;

// A moving camera cannot reuse the static overview. In performance mode
// spend fewer pixels on motion, then restore detail for paused inspection.
export function pixelBudget(profile: Profile, tracking: boolean) {
  return profile === "performance" && tracking
    ? 360000
    : profiles[profile].pixels;
}

// Measure sustained playback only. Ignore idle gaps, require more evidence to
// increase resolution, and leave headroom for a missed vsync.
export function adaptiveQuality() {
  let level: Profile = "balanced",
    frames = 0,
    total = 0,
    last: number | undefined;
  return (quality: Quality, now: number, cap: number, moving = true) => {
    const dt = last === undefined ? 0 : now - last;
    last = moving ? now : undefined;
    if (quality !== "auto" || !moving || dt <= 0) {
      frames = total = 0;
      return quality === "auto" ? level : quality;
    }
    frames++;
    total += dt;
    if (total >= 1500 && frames >= 3 && total / frames > 1250 / cap) {
      level = level === "high" ? "balanced" : "performance";
      frames = total = 0;
    } else if (total >= 5500 && frames >= 3) {
      if (total / frames < 1050 / cap)
        level = level === "performance" ? "balanced" : "high";
      frames = total = 0;
    }
    return level;
  };
}
