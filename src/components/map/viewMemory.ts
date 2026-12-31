import type { PlanCamera } from "./planCamera.ts";
import { grids, type Point } from "../training/experimentMap.ts";
export type ViewState = {
  layers?: { labels: boolean; goals: boolean; trails: boolean; edges: boolean };
  control?: boolean;
  plan?: ReturnType<PlanCamera["snapshot"]>;
  node?: number;
  scene?: { position: number[]; target: number[] };
  spatial?: boolean;
};
const views = new Map<string, ViewState>();
const known = new WeakMap<Point[], ViewState>();
export function viewMemory(free: Point[]) {
  const hit = known.get(free);
  if (hit) return hit;
  const grid = grids.get(free);
  if (!grid) return;
  const source = grid.sourceMap;
  const key =
    (source ? source.mapId + "/" + source.revision : "") +
    "|" +
    grid.rows.join("/").replace(/[W^>v<]/g, ".");
  const value = views.get(key) ?? {};
  views.delete(key);
  views.set(key, value);
  if (views.size > 12) views.delete(views.keys().next().value!);
  known.set(free, value);
  return value;
}
