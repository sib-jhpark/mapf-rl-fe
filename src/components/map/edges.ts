import type { Grid, Point } from "../training/experimentMap.ts";

// South-origin endpoints ordered west to east or south to north.
// 0 closes both directions; 1 permits a→b; 2 permits b→a. Absence permits both.
export type Edge =
  import("../../contracts/local-map-control.generated.ts").LocalEdgeApproval["edges"][number];
export type Rule = Edge[4] | 3 | "reverse";
export type Axis = "line" | "horizontal" | "vertical" | "both";
export const openCell = (rows: string[], x: number, y: number) => {
  const c = rows[rows.length - 1 - y]?.[x];
  return !!c && !"#RMH".includes(c);
};
const key = (x: number, y: number, u: number) =>
  2 * (256 * y + x) + Number(x === u);
export function validEdge(rows: string[], edge: Edge) {
  if (
    !Array.isArray(edge) ||
    edge.length !== 5 ||
    !edge.every(Number.isInteger)
  )
    return false;
  const [x, y, u, v, mode] = edge;
  return (
    mode >= 0 &&
    mode <= 2 &&
    ((u === x + 1 && y === v) || (v === y + 1 && x === u)) &&
    openCell(rows, x, y) &&
    openCell(rows, u, v)
  );
}
export function edgeIndex(edges: Edge[] = []) {
  return new Map(edges.map((e) => [key(e[0], e[1], e[2]), e]));
}
export function checkEdges(rows: string[], edges: Edge[]) {
  if (
    !Array.isArray(edges) ||
    edges.length > 130560 ||
    edges.some((e) => !validEdge(rows, e)) ||
    edgeIndex(edges).size !== edges.length
  )
    throw Error("Invalid or duplicate directed edge");
}
const flip = (v: 0 | 1 | 2 | 3) => (v === 1 ? 2 : v === 2 ? 1 : v);
export function editEdges(
  grid: Grid,
  a: Point,
  b: Point,
  rule: Rule,
  axis: Axis,
) {
  const map = edgeIndex(grid.edges);
  if (axis === "line") {
    if (Math.abs(a[0] - b[0]) >= Math.abs(a[1] - b[1])) b = [b[0], a[1]];
    else b = [a[0], b[1]];
  }
  const x0 = Math.min(a[0], b[0]),
    x1 = Math.max(a[0], b[0]),
    y0 = Math.min(a[1], b[1]),
    y1 = Math.max(a[1], b[1]);
  function set(x: number, y: number, u: number, v: number, reverse: boolean) {
    const k = key(x, y, u),
      old = map.get(k)?.[4] ?? 3;
    const mode = rule === "reverse" ? flip(old) : reverse ? flip(rule) : rule;
    if (mode === 3) map.delete(k);
    else {
      const e: Edge = [x, y, u, v, mode];
      if (validEdge(grid.rows, e)) map.set(k, e);
    }
  }
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++) {
      if (x < x1 && axis !== "vertical") set(x, y, x + 1, y, a[0] > b[0]);
      if (y < y1 && axis !== "horizontal") set(x, y, x, y + 1, a[1] > b[1]);
    }
  return [...map.values()];
}
export function nodeLinks(grid: Grid, [x, y]: Point) {
  const edges = edgeIndex(grid.edges);
  return [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ].map(([dx, dy]) => {
    const u = x + dx,
      v = y + dy;
    if (!openCell(grid.rows, x, y) || !openCell(grid.rows, u, v)) return null;
    const mode =
      edges.get(key(Math.min(x, u), Math.min(y, v), Math.max(x, u)))?.[4] ?? 3;
    return dx + dy > 0 ? mode : flip(mode);
  });
}
export function connectivity(grid: Grid) {
  const { rows } = grid,
    h = rows.length,
    w = rows[0].length,
    edges = edgeIndex(grid.edges);
  const cells: number[] = [],
    marked: number[] = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w,
      y = Math.floor(i / w);
    if (!openCell(rows, x, y)) continue;
    cells.push(i);
    if ("W^>v<".includes(rows[h - 1 - y][x])) marked.push(i);
  }
  function visit(back: boolean) {
    const seen = new Set<number>(),
      stack = [marked[0] ?? cells[0]];
    while (stack.length) {
      const i = stack.pop()!;
      if (i === undefined || seen.has(i)) continue;
      seen.add(i);
      const x = i % w,
        y = Math.floor(i / w);
      for (const [u, v] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        if (!openCell(rows, u, v)) continue;
        const mode = edges.get(
          key(Math.min(x, u), Math.min(y, v), Math.max(x, u)),
        )?.[4];
        if (mode === undefined || mode === (x + y < u + v !== back ? 1 : 2))
          stack.push(v * w + u);
      }
    }
    return seen;
  }
  const from = visit(false),
    to = visit(true);
  const isolated = (i: number) => !from.has(i) || !to.has(i);
  return {
    cells: cells.filter(isolated),
    marked: marked.filter(isolated),
    root: marked[0] ?? cells[0],
  };
}

export function paintEdges(
  ctx: CanvasRenderingContext2D,
  grid: Grid,
  size: number,
  options: {
    all?: boolean;
    arrows?: boolean;
    nodes?: boolean;
    ids?: boolean;
    warnings?: boolean;
    selected?: Point;
    dark?: boolean;
  } = {},
) {
  const { rows } = grid,
    h = rows.length,
    w = rows[0].length,
    edges = edgeIndex(grid.edges);
  ctx.save();
  ctx.scale(size, size);
  if (options.warnings) {
    ctx.fillStyle = "#f9731640";
    for (const i of connectivity(grid).cells)
      ctx.fillRect(i % w, h - 1 - Math.floor(i / w), 1, 1);
  }
  function draw(x: number, y: number, u: number, v: number, mode: number) {
    const a = options.selected?.[0] === x && options.selected[1] === y,
      b = options.selected?.[0] === u && options.selected[1] === v;
    ctx.save();
    ctx.translate((x + u + 1) / 2, h - (y + v + 1) / 2);
    if (x === u) ctx.rotate(-Math.PI / 2);
    if (mode === 2) ctx.rotate(Math.PI);
    ctx.strokeStyle =
      mode === 0
        ? "#ef4444"
        : mode === 3
          ? a || b
            ? "#6366f1"
            : "#94a3b888"
          : (mode === 1 ? b : a)
            ? "#16a34a"
            : options.dark
              ? "#60a5fa"
              : "#0369a1";
    ctx.lineWidth = mode === 3 ? 0.035 : 0.085;
    ctx.beginPath();
    if (!mode) {
      ctx.moveTo(-0.14, -0.14);
      ctx.lineTo(0.14, 0.14);
      ctx.moveTo(0.14, -0.14);
      ctx.lineTo(-0.14, 0.14);
    } else {
      const half = mode === 3 || options.all ? 0.39 : 0.19;
      ctx.moveTo(-half, 0);
      ctx.lineTo(half, 0);
      if (mode !== 3 && options.arrows !== false) {
        ctx.moveTo(-0.09, -0.17);
        ctx.lineTo(0.12, 0);
        ctx.lineTo(-0.09, 0.17);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
  if (options.all || options.ids || options.nodes) {
    ctx.font = "0.27px monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = options.dark ? "#fff" : "#334155";
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!openCell(rows, x, y)) continue;
        if (options.all)
          for (const [u, v] of [
            [x + 1, y],
            [x, y + 1],
          ])
            if (openCell(rows, u, v) && !edges.has(key(x, y, u)))
              draw(x, y, u, v, 3);
        if (options.nodes) ctx.fillRect(x + 0.44, h - y - 0.56, 0.12, 0.12);
        if (options.ids)
          ctx.fillText(String(y * w + x), x + 0.5, h - y - 0.18, 0.96);
      }
  }
  for (const e of edges.values()) draw(...e);
  if (options.selected) {
    const [x, y] = options.selected;
    ctx.lineWidth = 0.075;
    ctx.strokeStyle = "#f59e0b";
    ctx.strokeRect(x + 0.04, h - y - 0.96, 0.92, 0.92);
  }
  ctx.restore();
}
