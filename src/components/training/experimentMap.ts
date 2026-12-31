import type { RobotModel } from "../../domain/robot/types.ts";
import {
  maxTrainingCells,
  maxExperimentSide,
  type TrainingFrame,
} from "../../contracts/adapters/localTraining.ts";
import { checkEdges, type Edge } from "../map/edges.ts";
export type SourceMap = {
  mapId: string;
  revision: number;
  generation?: number;
  stations: {
    column: number;
    row: number;
    type: "pick" | "place" | "charger";
  }[];
  buffers: { column: number; row: number }[];
};
export type Grid = {
  name: string;
  rows: string[];
  edges?: Edge[];
  sourceMap?: SourceMap;
};
export type Saved = Grid & {
  fleetOptions?: { model: RobotModel; count: number; speed: number }[];
  mapId: string;
  revision: number;
  builtin: boolean;
  digest: string;
};
// Only the latest user revision can be the base of a new version.
export function editableVersions(maps: Saved[]) {
  const latest = new Map<string, number>();
  for (const map of maps) {
    if (!map.builtin && map.revision > (latest.get(map.mapId) ?? -1))
      latest.set(map.mapId, map.revision);
  }
  return latest;
}

export function cloneGrid(map: Saved): Grid {
  return {
    name: map.name.slice(0, 75) + " copy",
    rows: map.rows,
    edges: map.edges,
  };
}

export function experimentViews({
  builtin,
  sourceMap,
  rows,
}: Pick<Saved, "builtin" | "rows" | "sourceMap">) {
  // The classic plan can draw sparse grids. The 3D warehouse allocates the full rectangle.
  return {
    classic: builtin || !!sourceMap,
    spatial:
      (builtin || !!sourceMap || rows.some((row) => /[RMH]/.test(row))) &&
      rows.length * rows[0].length <= maxTrainingCells,
  };
}
export type Point = [number, number];
export interface Preview {
  robotModels?: RobotModel[];
  starts: Point[];
  goals: Point[];
  headings: (0 | 1 | 2 | 3)[];
  addedStarts: number;
  addedGoals: number;
  capacity: number;
  isolated: number;
  unreachable?: number[];
  noReturn?: number[];
}
export const keyOf = (m: { mapId: string; revision: number }) =>
  m.mapId + "/" + m.revision;
export const size = (rows: string[]) => rows[0].length + " × " + rows.length;
export function checkGrid(grid: Grid) {
  if (
    !grid ||
    typeof grid.name !== "string" ||
    !grid.name.trim() ||
    grid.name.length > 80 ||
    !Array.isArray(grid.rows) ||
    !grid.rows.length ||
    grid.rows.length > maxExperimentSide ||
    grid.rows.some(
      (r) =>
        typeof r !== "string" ||
        r.length !== grid.rows[0].length ||
        r.length > maxExperimentSide ||
        !/^[.#RMHW^>v<]+$/.test(r),
    )
  )
    throw Error(`Invalid grid (1–${maxExperimentSide})`);
  if (grid.edges !== undefined) checkEdges(grid.rows, grid.edges);
  return {
    name: grid.name,
    rows: grid.rows,
    ...(grid.edges?.length ? { edges: grid.edges } : {}),
  };
}
export function importMap(file: string, text: string): Grid {
  const name = file.replace(/\.[^.]+$/, "");
  if (file.toLowerCase().endsWith(".map")) {
    const [type, h, w, tag, ...lines] = text.trim().split(/\r?\n/);
    if (
      !/^type (octile|grid)$/.test(type) ||
      tag !== "map" ||
      h !== "height " + lines.length ||
      w !== "width " + lines[0]?.length ||
      lines.some((r) => /[^.G@OTSW]/.test(r))
    )
      throw Error("Invalid Moving AI map");
    return checkGrid({
      name,
      rows: lines.map((r) => r.replace(/[G]/g, ".").replace(/[@OTSW]/g, "#")),
    });
  }
  const data = JSON.parse(text);
  if (data.contractVersion !== "1.0.0" || data.resolutionMeters !== 1)
    throw Error("Expected 1.0.0 / 1 m");
  if (data.rows) return checkGrid(data);
  const { widthCells: w, heightCells: h, cells } = data;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > maxExperimentSide ||
    h > maxExperimentSide ||
    !Array.isArray(cells) ||
    cells.length !== w * h ||
    cells.some((c: unknown) => c !== 0 && c !== 1)
  )
    throw Error("Invalid raster");
  return checkGrid({
    name,
    rows: Array.from({ length: h }, (_, i) =>
      cells
        .slice(i * w, i * w + w)
        .map((v: number) => (v ? "#" : "."))
        .join(""),
    ).reverse(),
  });
}
export function download(file: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], {
      type: file.endsWith(".csv") ? "text/csv" : "application/json",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function exportGrid(grid: Grid) {
  download(
    grid.name + ".json",
    JSON.stringify({
      contractVersion: "1.0.0",
      resolutionMeters: 1,
      ...checkGrid(grid),
    }),
  );
}
// Keep the exact raster bounds, even when the outer rows are all walls.
export const grids = new WeakMap<Point[], Grid>();
export function floor(grid: Grid) {
  const free: TrainingFrame["free"] = [];
  grid.rows.forEach((r, j) =>
    [...r].forEach((c, i) => {
      if (!"#RMH".includes(c)) free.push([i, grid.rows.length - 1 - j]);
    }),
  );
  grids.set(free, grid);
  return free;
}
