import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  connectivity,
  editEdges,
  nodeLinks,
  paintEdges,
  type Axis,
  type Edge,
  type Rule,
} from "./edges.ts";
import { floor, type Grid, type Point } from "../training/experimentMap.ts";
import { controlFloor } from "./controlMap.ts";
import { trainingBounds } from "./geometry.ts";
import { maxTrainingCells } from "../../contracts/adapters/localTraining.ts";

export function EdgeEditor({
  grid,
  zoom,
  ko,
  change,
}: {
  grid: Grid;
  zoom: number;
  ko: boolean;
  change: (edges: Edge[]) => void;
}) {
  const t = (a: string, b: string) => (ko ? a : b);
  const ref = useRef<HTMLCanvasElement>(null),
    drag = useRef<Point>();
  const [selected, select] = useState<Point>(),
    [axis, setAxis] = useState<Axis>("line"),
    [rule, setRule] = useState<Rule>(1);
  const [layers, setLayers] = useState({
    all: true,
    arrows: true,
    nodes: true,
    ids: false,
    warnings: true,
  });
  const { rows } = grid,
    h = rows.length,
    w = rows[0].length;
  const info = useMemo(() => connectivity(grid), [grid]);
  const size = Math.min(zoom, Math.floor(4096 / Math.max(w, h)));
  const background = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = size * w;
    c.height = size * h;
    const ctx = c.getContext("2d")!;
    ctx.scale(size, size);
    const free = floor({ name: "", rows, sourceMap: grid.sourceMap });
    controlFloor(
      ctx,
      trainingBounds(free),
      free,
      false,
      w * h > maxTrainingCells,
      size > 20,
    );
    return c;
  }, [rows, w, h, size, grid.sourceMap]);
  useEffect(() => {
    const c = ref.current!,
      ctx = c.getContext("2d")!;
    ctx.drawImage(background, 0, 0);
    paintEdges(ctx, grid, size, { ...layers, selected });
  }, [grid, background, layers, selected, size]);
  function coords(e: PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(w - 1, Math.floor(((e.clientX - r.left) * w) / r.width)),
      ),
      h -
        1 -
        Math.max(
          0,
          Math.min(h - 1, Math.floor(((e.clientY - r.top) * h) / r.height)),
        ),
    ];
  }
  function apply(a: Point, b: Point) {
    if (a[0] === b[0] && a[1] === b[1]) {
      select(a);
      return;
    }
    change(editEdges(grid, a, b, rule, axis));
    select(b);
  }
  const [x, y] = selected ?? [-1, -1];
  const links = selected ? nodeLinks(grid, selected) : [];
  return (
    <>
      <div className="mx-row">
        {([1, 2, 0, 3, "reverse"] as const).map((v, i) => (
          <button key={v} aria-pressed={rule === v} onClick={() => setRule(v)}>
            {
              (ko
                ? [
                    "→ 진행 방향",
                    "← 반대 방향",
                    "× 차단",
                    "↔ 양방향 복원",
                    "⇄ 반전",
                  ]
                : [
                    "→ Forward",
                    "← Backward",
                    "× Block",
                    "↔ Restore",
                    "⇄ Reverse",
                  ])[i]
            }
          </button>
        ))}
        <select
          aria-label="Edge region"
          value={axis}
          onChange={(e) => setAxis(e.target.value as Axis)}
        >
          {(["line", "horizontal", "vertical", "both"] as const).map((v, i) => (
            <option value={v} key={v}>
              {ko
                ? ["직선", "영역 · 가로", "영역 · 세로", "영역 · 전체"][i]
                : v}
            </option>
          ))}
        </select>
      </div>
      <div className="mx-row">
        {(Object.keys(layers) as (keyof typeof layers)[]).map((k, i) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={layers[k]}
              onChange={() => setLayers({ ...layers, [k]: !layers[k] })}
            />
            {ko ? ["양방향", "화살표", "노드", "ID", "단절 경고"][i] : k}
          </label>
        ))}
        {selected && (
          <>
            #{y * w + x} ({x},{y}){" "}
            {[
              [0, 1],
              [1, 0],
              [0, -1],
              [-1, 0],
            ].map(([dx, dy], i) => (
              <button
                key={i}
                disabled={links[i] === null}
                onClick={() =>
                  change(
                    editEdges(grid, selected, [x + dx, y + dy], rule, "line"),
                  )
                }
              >
                {"↑→↓←"[i]}{" "}
                {links[i] === null
                  ? "—"
                  : (ko
                      ? ["차단", "진출", "진입", "양방향"]
                      : ["Closed", "Out", "In", "Both"])[links[i]]}
              </button>
            ))}
          </>
        )}
      </div>
      <small>
        {t(
          "드래그 또는 인접한 두 칸 선택 · 변경",
          "Drag or select adjacent cells · Overrides",
        )}{" "}
        {grid.edges?.length ?? 0} · {t("기준 노드", "Root")} #{info.root} ·{" "}
        {t("왕복 불가", "No round trip")} {info.cells.length}{" "}
        {t("칸 · 출발/작업점", "cells · endpoints")} {info.marked.length}{" "}
        {info.cells.length > 0 && (
          <button
            onClick={() => {
              const i = info.cells[0];
              select([i % w, Math.floor(i / w)]);
              const box = ref.current!.parentElement!;
              box.scrollTo(
                ((i % w) + 0.5) * zoom - box.clientWidth / 2,
                (h - 0.5 - Math.floor(i / w)) * zoom - box.clientHeight / 2,
              );
            }}
          >
            {t("첫 경고 보기 · 실행 가능", "First warning · runnable")}
          </button>
        )}
      </small>
      <div className="mx-scroll">
        <canvas
          ref={ref}
          width={background.width}
          height={background.height}
          style={{ width: w * zoom, height: h * zoom, touchAction: "none" }}
          tabIndex={0}
          aria-label={t(
            "엣지 편집 · 방향키로 이동, Shift와 방향키로 적용",
            "Edge editor · Arrows to move, Shift+Arrow to apply",
          )}
          onKeyDown={(e) => {
            const d = [
              "ArrowUp",
              "ArrowRight",
              "ArrowDown",
              "ArrowLeft",
            ].indexOf(e.key);
            if (d < 0) return;
            e.preventDefault();
            const root = info.root ?? 0;
            const [u, v] = selected ?? [root % w, Math.floor(root / w)];
            const target: Point = [
              Math.max(0, Math.min(w - 1, u + [0, 1, 0, -1][d])),
              Math.max(0, Math.min(h - 1, v + [1, 0, -1, 0][d])),
            ];
            if (e.shiftKey) apply([u, v], target);
            else select(target);
            const box = e.currentTarget.parentElement!;
            box.scrollTo(
              (target[0] + 0.5) * zoom - box.clientWidth / 2,
              (h - target[1] - 0.5) * zoom - box.clientHeight / 2,
            );
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = coords(e);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const b = coords(e),
              ctx = e.currentTarget.getContext("2d")!;
            ctx.drawImage(background, 0, 0);
            paintEdges(
              ctx,
              { ...grid, edges: editEdges(grid, drag.current, b, rule, axis) },
              size,
              { ...layers, warnings: false, selected: b },
            );
          }}
          onPointerCancel={() => {
            drag.current = undefined;
            select(undefined);
            setLayers({ ...layers });
          }}
          onPointerUp={(e) => {
            const a = drag.current,
              b = coords(e);
            drag.current = undefined;
            if (a)
              apply(
                selected &&
                  a[0] === b[0] &&
                  a[1] === b[1] &&
                  Math.abs(x - b[0]) + Math.abs(y - b[1]) === 1
                  ? selected
                  : a,
                b,
              );
          }}
        />
      </div>
    </>
  );
}
