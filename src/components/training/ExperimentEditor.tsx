import { centerCount } from "./centerLayout.ts";
import type { DemoSource } from "../map/MapViewport.tsx";
import { useLiveMapControl } from "../../app/providers/LiveMapControl.tsx";
import { useOperations } from "../../app/providers/OperationsContext.tsx";
import { LiveEdges } from "../map/LiveEdges.tsx";
import { LiveMapPicker, isLiveVersion } from "../map/LiveMapPicker.tsx";
import { OperationsAlarms } from "../common/OperationsAlarms.tsx";
import { EdgeEditor } from "../map/EdgeEditor.tsx";
import { validEdge, type Edge } from "../map/edges.ts";
import { gridSymbol } from "../map/facilityLayout.ts";
import { controlFloor } from "../map/controlMap.ts";
import { trainingBounds } from "../map/geometry.ts";
import {
  maxExperimentSide,
  maxTrainingCells,
} from "../../contracts/adapters/localTraining.ts";
import type { Run } from "./experimentRun.ts";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { drawMapNode } from "../map/drawMapNode.ts";
import { defaultApiClient } from "../../services/api/client.ts";
import { generateUuidV4 } from "../../utils/ids/ids.ts";
import {
  editableVersions,
  cloneGrid,
  experimentViews,
  floor,
  checkGrid,
  exportGrid,
  importMap,
  keyOf,
  size,
  type Grid,
  type Saved,
  type Preview,
  type Point,
} from "./experimentMap.ts";

const tileColors: Record<string, string> = {
  ".": "#f8fafc",
  "#": "#364457",
  R: "#a5b4fc",
  M: "#d6b78d",
  H: "#60a5fa",
  W: "#e9ac41",
};

function paint(canvas: HTMLCanvasElement, rows: string[], cell: number) {
  const ctx = canvas.getContext("2d")!;
  canvas.width = cell * rows[0].length;
  canvas.height = cell * rows.length;
  ctx.fillStyle = "#dbe4ee";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const u = x * cell,
        v = y * cell;
      ctx.fillStyle = tileColors[c] ?? "#0071e3";
      ctx.fillRect(u, v, cell - (cell > 8 ? 1 : 0), cell - (cell > 8 ? 1 : 0));
      if (cell < 12) return;
      const symbol = gridSymbol(c);
      if (symbol) drawMapNode(ctx, symbol, u, v, cell, cell, false);
      if ("^>v<".includes(c)) {
        ctx.fillStyle = "white";
        ctx.font = "bold " + cell * 0.75 + "px sans-serif";
        ctx.fillText(
          "↑→↓←"["^>v<".indexOf(c)],
          u + 0.13 * cell,
          v + 0.75 * cell,
        );
      }
    }),
  );
}
function Mini({ grid }: { grid: Grid }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    // The catalog includes historical revisions. Only paint visible cards.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const free = floor(grid);
      const bounds = trainingBounds(free);
      const { widthCells: w, heightCells: h } = bounds;
      const scale = Math.min(18, Math.max(2, Math.floor(640 / Math.max(w, h))));
      el.width = w * scale;
      el.height = h * scale;
      const ctx = el.getContext("2d")!;
      ctx.scale(scale, scale);
      controlFloor(ctx, bounds, free, false, w * h > maxTrainingCells, false);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [grid]);
  return <canvas ref={canvas} aria-hidden />;
}
const draftKey = "mapf:experiment-draft";
const blank = () => ({
  name: "My map",
  rows: Array<string>(20).fill(".".repeat(32)),
});
export function ExperimentEditor({
  editing: initialEditing,
  saved,
  copyMap,
  onOperations,
  blocked,
  catalogError,
  demo,
  maps,
  ko,
  choose,
  close,
  history,
}: {
  editing: boolean;
  saved: (map: Saved) => void;
  copyMap: ReactNode;
  onOperations: () => void;
  blocked: boolean;
  catalogError: string;
  demo: (source: DemoSource) => void;
  maps: Saved[];
  ko: boolean;
  choose: (m: Saved) => void;
  close: () => void;
  history: Run[];
}) {
  const t = (k: string, e: string) => (ko ? k : e);
  const dialog = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [resume, setResume] = useState(() => sessionStorage.getItem(draftKey));
  const [editing, setEditing] = useState(initialEditing);
  const { state, available } = useLiveMapControl();
  const { transportMode } = useOperations();
  const live = transportMode === "LIVE_WEBSOCKET" ? state : null;
  const current = live?.maps.find((m) => m.mapId === live.activeMapId);
  const latest = useMemo(() => editableVersions(maps), [maps]);
  const activeMap = live && maps.find((map) => isLiveVersion(live, map));
  const catalog =
    editing && activeMap
      ? [activeMap, ...maps.filter((m) => m !== activeMap)]
      : maps;
  const [draft, setDraft] = useState<Grid>(),
    [base, setBase] = useState<Saved>(),
    [brush, setBrush] = useState("#"),
    [mode, setMode] = useState("pen");
  const [zoom, setZoom] = useState(24),
    [width, w] = useState(32),
    [height, h] = useState(20);
  const [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [notice, setNotice] = useState("");
  const [edgeMode, setEdgeMode] = useState(false);
  useEffect(() => {
    if (!draft) return;
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          name: draft.name,
          rows: draft.rows,
          edges: draft.edges,
          source: base && keyOf(base),
          edgeMode,
        }),
      );
    } catch {
      setError(
        t(
          "초안 보관 공간이 부족합니다. JSON으로 내보내세요.",
          "Draft storage full. Export JSON to keep edits.",
        ),
      );
    }
  }, [draft, base, edgeMode, ko]);
  const copiedEdges = useRef<Edge[]>([]);
  const [undo, setUndo] = useState<Grid[]>([]),
    [redo, setRedo] = useState<Grid[]>([]);
  const drag = useRef<Point>(),
    copy = useRef<string[]>(),
    [cursor, point] = useState<Point>([0, 0]);
  useEffect(() => {
    dialog.current!.showModal();
  }, []);
  useEffect(() => {
    if (draft && canvas.current) paint(canvas.current, draft.rows, zoom);
  }, [draft, zoom, edgeMode]);
  const start = (g: Grid, source?: Saved, edges = false, restoring = false) => {
    if (
      resume &&
      !restoring &&
      !window.confirm(
        t(
          "보관한 초안을 새 편집으로 교체할까요?",
          "Replace the saved draft with this edit?",
        ),
      )
    )
      return;
    dialog.current?.scrollTo(0, 0);
    setEdgeMode(edges);
    setDraft(g);
    drag.current = undefined;
    setBase(source);
    setUndo([]);
    setRedo([]);
    w(g.rows[0].length);
    h(g.rows.length);
    setNotice("");
    setError("");
    copy.current = undefined;
    point([0, 0]);
    setBrush("#");
    setMode("pen");
  };
  function update(rows: string[], edges = draft?.edges) {
    if (!draft || pending) return;
    point(([x, y]) => [
      Math.min(rows[0].length - 1, x),
      Math.min(rows.length - 1, y),
    ]);
    setUndo((prev) => [...prev.slice(-49), draft]);
    setRedo([]);
    setDraft({
      ...draft,
      rows,
      edges: edges?.filter((e) => validEdge(rows, e)),
    });
    setNotice("");
    setError("");
  }
  function historyStep(back: boolean) {
    if (!draft) return;
    const items = back ? undo : redo,
      next = items.at(-1);
    if (!next) return;
    (back ? setUndo : setRedo)(items.slice(0, -1));
    (back ? setRedo : setUndo)((prev) => [...prev, draft]);
    point([0, 0]);
    setDraft({ ...next, name: draft.name });
    w(next.rows[0].length);
    h(next.rows.length);
    setNotice("");
  }
  function coords(e: PointerEvent<HTMLCanvasElement>): Point {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(
          draft!.rows[0].length - 1,
          Math.floor((e.clientX - b.left) / zoom),
        ),
      ),
      Math.max(
        0,
        Math.min(
          draft!.rows.length - 1,
          Math.floor((e.clientY - b.top) / zoom),
        ),
      ),
    ];
  }
  function draw(from: Point, to: Point, preview = false) {
    const [x, y] = from,
      [a, b] = to;
    const rows = draft!.rows.map((r) => [...r]);
    const x0 = Math.min(x, a),
      y0 = Math.min(y, b);
    if (mode === "copy") {
      if (preview) return;
      copy.current = draft!.rows
        .slice(y0, Math.max(y, b) + 1)
        .map((r) => r.slice(x0, Math.max(x, a) + 1));
      const south = rows.length - 1 - Math.max(y, b);
      copiedEdges.current = (draft!.edges ?? [])
        .filter(
          ([x, y, u, v]) =>
            x >= x0 &&
            y >= south &&
            u < x0 + copy.current![0].length &&
            v < south + copy.current!.length,
        )
        .map(([x, y, u, v, m]) => [x - x0, y - south, u - x0, v - south, m]);
      setMode("paste");
      return;
    }
    if (mode === "paste")
      copy.current?.forEach((r, j) =>
        [...r].forEach((c, i) => {
          if (rows[b + j]?.[a + i]) rows[b + j][a + i] = c;
        }),
      );
    else if (mode === "rect") {
      for (let j = y0; j <= Math.max(y, b); j++)
        rows[j].fill(brush, x0, Math.max(x, a) + 1);
    } else {
      const count = Math.max(1, Math.abs(a - x), Math.abs(b - y));
      for (let i = 0; i <= count; i++)
        rows[Math.round(y + ((b - y) * i) / count)][
          Math.round(x + ((a - x) * i) / count)
        ] = brush;
    }
    const result = rows.map((r) => r.join(""));
    if (preview) paint(canvas.current!, result, zoom);
    else if (mode === "paste" && copy.current) {
      const south = rows.length - b - copy.current.length;
      const kept = (draft!.edges ?? []).filter(
        ([x, y, u, v]) =>
          x < a ||
          y < south ||
          u >= a + copy.current![0].length ||
          v >= south + copy.current!.length,
      );
      update(result, [
        ...kept,
        ...copiedEdges.current.map(
          ([x, y, u, v, m]): Edge => [x + a, y + south, u + a, v + south, m],
        ),
      ]);
    } else update(result);
  }
  async function submit(save: boolean) {
    if (!draft || pending) return;
    setError("");
    setPending(true);
    try {
      const input = { ...checkGrid(draft), requestId: generateUuidV4() };
      if (!save) {
        const v = await defaultApiClient.experiment<Preview>(
          "maps/validate",
          input,
        );
        setNotice(
          t(
            "검증 완료 · 최대 " + v.capacity + "대 · 고립 " + v.isolated + "칸",
            "Validated · max " +
              v.capacity +
              " robots · " +
              v.isolated +
              " isolated cells",
          ),
        );
      } else {
        const { map } = await defaultApiClient.experiment<{ map: Saved }>(
          base ? "maps/" + base.mapId + "/versions" : "maps",
          { ...input, previous: base?.revision ?? 0 },
        );
        checkGrid(map);
        sessionStorage.removeItem(draftKey);
        saved(map);
        setResume(null);
        setDraft(undefined);
        setEditing(false);
        setNotice(
          map.name +
            " · v" +
            map.revision +
            t(
              " 저장 완료 · 운영에는 반영되지 않았습니다.",
              " saved. Live map unchanged.",
            ),
        );
        dialog.current?.scrollTo(0, 0);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  const exit = () => {
    if (!pending) close();
  };
  function resumeDraft() {
    try {
      const saved = JSON.parse(resume!);
      const source = maps.find(
        (m) => keyOf(m) === saved.source && latest.get(m.mapId) === m.revision,
      );
      if (
        saved.source &&
        !source &&
        !window.confirm(
          t(
            "원본이 최신 버전이 아닙니다. 새 맵으로 이어서 편집할까요?",
            "The original is unavailable or outdated. Resume as a new map?",
          ),
        )
      )
        return;
      start(
        {
          ...checkGrid({ ...saved, name: saved.name?.trim() || "My map" }),
          sourceMap: source?.sourceMap,
        },
        source,
        !!saved.edgeMode,
        true,
      );
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <dialog
      className="mx-dialog mx"
      aria-label={
        editing ? t("맵 편집기", "Map editor") : t("맵 선택", "Select map")
      }
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
    >
      <div className="mx-row">
        <OperationsAlarms compact />
        <strong className="text-base">
          {editing ? t("맵 편집기", "Map editor") : t("맵 선택", "Select map")}
        </strong>
        {draft && (
          <span>
            {base ? base.name + " · v" + base.revision : t("새 맵", "New map")}
          </span>
        )}
        <span style={{ flex: 1 }} />
        {draft ? (
          <>
            <button
              disabled={pending}
              onClick={() => {
                setResume(sessionStorage.getItem(draftKey));
                setDraft(undefined);
                setNotice("");
                setError("");
              }}
            >
              {t("목록으로", "Back to maps")}
            </button>
            <button onClick={() => exportGrid(draft)}>JSON ↓</button>
            <button disabled={pending} onClick={() => submit(false)}>
              {t("검증", "Validate")}
            </button>
            <button
              className="primary"
              disabled={pending || blocked}
              onClick={() => submit(true)}
            >
              {base
                ? t("새 버전 저장", "Save revision")
                : t("새 맵 저장", "Save new map")}
            </button>
          </>
        ) : editing ? (
          <>
            <button className="primary" onClick={() => start(blank())}>
              ＋ {t("새 맵", "New map")}
            </button>
            {resume && (
              <>
                <button className="primary" onClick={resumeDraft}>
                  {t("초안 이어서 편집", "Resume draft")}
                </button>
                <button
                  onClick={() => {
                    sessionStorage.removeItem(draftKey);
                    setResume(null);
                  }}
                >
                  {t("초안 삭제", "Discard draft")}
                </button>
              </>
            )}
            <button onClick={() => file.current?.click()}>
              {t("가져오기", "Import")} JSON / .map
            </button>
            <input
              hidden
              ref={file}
              type="file"
              accept=".json,.map"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  if (f.size > 4 * 1024 * 1024) throw Error("4 MiB max");
                  start(importMap(f.name, await f.text()));
                } catch (e) {
                  setError(String(e));
                }
              }}
            />
            <button onClick={() => setEditing(false)}>
              {t("맵 선택", "Select map")}
            </button>
          </>
        ) : (
          <>
            <LiveMapPicker maps={maps} ko={ko} onOperations={onOperations} />
            <button disabled={blocked} onClick={() => demo("fulfillment")}>
              {t("FC-100 시연 · 100대", "FC-100 demo · 100 robots")}
            </button>
            <button disabled={blocked} onClick={() => demo("preview")}>
              {t(
                `물류센터 시연 · ${centerCount}대`,
                `Distribution Center demo · ${centerCount} robots`,
              )}
            </button>
            <button className="mx-map-action" onClick={() => setEditing(true)}>
              {t("맵 편집기", "Map editor")}
            </button>
          </>
        )}
        <button disabled={pending} onClick={exit}>
          {draft
            ? t("초안 유지하고 닫기", "Keep draft and close")
            : t("닫기", "Close")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!draft && notice && <p role="status">{notice}</p>}
      {!draft && catalogError && <p role="alert">{catalogError}</p>}
      {blocked && (
        <p role="status">
          {t(
            "진행 중인 실험이 끝나면 실험 맵을 변경할 수 있습니다.",
            "Wait for the current experiment to finish before changing its map.",
          )}
        </p>
      )}
      {!draft ? (
        <>
          {editing && live && current && (
            <div className="mx-row rounded-xl bg-[var(--apple-blue-light)] px-3 py-2">
              <strong>
                {t("운영 중", "Live")} ·{" "}
                {current.name ??
                  (current.mapType === "mega"
                    ? t("메가 맵", "Mega")
                    : t("표준 맵", "Standard"))}{" "}
                {current.revision && " · v" + current.revision}
              </strong>
              <small>
                {t(
                  "통행 규칙만 바꾸려면 운영 엣지를 편집한 뒤 승인하세요.",
                  "Edit and approve live edges to change routing only.",
                )}
              </small>
              {copyMap}
              {available ? (
                <LiveEdges
                  key={live.activeMapId + "/" + live.generation}
                  ko={ko}
                  mapId={live.activeMapId}
                  generation={live.generation}
                  onApproved={close}
                />
              ) : (
                <span>
                  {t("운영 연결 대기", "Waiting for live connection")}
                </span>
              )}
            </div>
          )}
          <div className="mx-cards">
            {catalog.map((m) => {
              const editable = latest.get(m.mapId) === m.revision;
              const active = m === activeMap;
              const editCopy = () => start(cloneGrid(m));
              const views = experimentViews(m);
              const runs = editing
                ? []
                : history.filter((r) => keyOf(r.config) === keyOf(m));
              return (
                <article key={keyOf(m)}>
                  <button
                    className="mx-pick"
                    disabled={!editing && blocked}
                    onClick={
                      editing
                        ? editable
                          ? () => start(m, m)
                          : editCopy
                        : () => choose(m)
                    }
                  >
                    <Mini grid={m} />
                    <span className="text-[var(--apple-blue)]">
                      {editing
                        ? editable
                          ? t("수정", "Edit")
                          : t("복제 후 수정", "Edit a copy")
                        : t("실험에서 열기", "Open in experiment")}
                    </span>
                    <strong>
                      {m.name} · v{m.revision}{" "}
                      {editing && active && t(" · 운영 중", " · Live")}
                    </strong>
                    {editing ? (
                      <small>
                        {size(m.rows)} ·{" "}
                        {m.builtin
                          ? t("기본 제공", "Built-in")
                          : editable
                            ? t("최신 버전", "Latest revision")
                            : t("이전 버전", "Past revision")}
                      </small>
                    ) : (
                      <>
                        <small>
                          {size(m.rows)} · {t("작업 지점", "Jobs")}{" "}
                          {m.rows.join("").split("W").length - 1} ·{" "}
                          {views.spatial
                            ? t("2D / 2D 관제 / 3D", "2D / 2D Ops / 3D")
                            : views.classic
                              ? t("2D / 2D 관제", "2D / 2D Ops")
                              : t("2D 관제 전용", "2D Ops only")}
                        </small>
                        <small>
                          {t("실행", "Runs")} {runs.length} · CAPA{" "}
                          {runs
                            .find((r) => r.latestCapa != null)
                            ?.latestCapa?.toFixed(1) ?? "—"}
                        </small>
                      </>
                    )}
                  </button>
                  <div className="mx-row">
                    {editing ? (
                      <>
                        {editable && (
                          <button onClick={editCopy}>
                            {t("복제", "Clone")}
                          </button>
                        )}
                        <button onClick={() => exportGrid(m)}>JSON ↓</button>
                      </>
                    ) : (
                      <LiveMapPicker
                        card={m}
                        maps={maps}
                        ko={ko}
                        onOperations={onOperations}
                      />
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="mx-row">
            <input
              disabled={pending}
              aria-label="Name"
              maxLength={80}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <input
              aria-label="Width"
              type="number"
              min={1}
              max={maxExperimentSide}
              value={width}
              onChange={(e) => w(+e.target.value)}
            />
            ×
            <input
              aria-label="Height"
              type="number"
              min={1}
              max={maxExperimentSide}
              value={height}
              onChange={(e) => h(+e.target.value)}
            />
            <button
              disabled={
                ![width, height].every(
                  (x) =>
                    Number.isInteger(x) && x >= 1 && x <= maxExperimentSide,
                )
              }
              onClick={() =>
                update(
                  Array.from({ length: height }, (_, i) =>
                    (draft.rows[draft.rows.length - height + i] ?? "")
                      .padEnd(width, ".")
                      .slice(0, width),
                  ),
                )
              }
            >
              {t("크기 적용", "Resize")}
            </button>
            <button
              disabled={pending || !undo.length}
              onClick={() => historyStep(true)}
            >
              ↶ {t("실행 취소", "Undo")}
            </button>
            <button
              disabled={pending || !redo.length}
              onClick={() => historyStep(false)}
            >
              ↷ {t("다시 실행", "Redo")}
            </button>
            <input
              type="range"
              min={6}
              max={48}
              aria-label="Zoom"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
            {size(draft.rows)} m
          </div>
          <div className="mx-row">
            <button aria-pressed={!edgeMode} onClick={() => setEdgeMode(false)}>
              {t("노드 편집", "Nodes")}
            </button>
            <button aria-pressed={edgeMode} onClick={() => setEdgeMode(true)}>
              {t("엣지 편집", "Edges")}
            </button>
          </div>
          {edgeMode ? (
            <EdgeEditor
              grid={draft}
              zoom={zoom}
              ko={ko}
              change={(edges) => update(draft.rows, edges)}
            />
          ) : (
            <>
              <div className="mx-row">
                {[...".#RMHW^>v<"].map((c, i) => (
                  <button
                    key={c}
                    aria-pressed={brush === c}
                    onClick={() => setBrush(c)}
                  >
                    {
                      (ko
                        ? [
                            "바닥 / 지우개",
                            "장애물",
                            "보관랙",
                            "이동랙",
                            "고층랙",
                            "작업 지점",
                            "시작 ↑",
                            "시작 →",
                            "시작 ↓",
                            "시작 ←",
                          ]
                        : [
                            "Floor / Erase",
                            "Wall",
                            "Storage rack",
                            "Mobile rack",
                            "High bay",
                            "Job",
                            "Start ↑",
                            "Start →",
                            "Start ↓",
                            "Start ←",
                          ])[i]
                    }
                  </button>
                ))}
                <select
                  aria-label="Tool"
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                >
                  {["pen", "rect", "copy", "paste"].map((v, i) => (
                    <option
                      disabled={v === "paste" && !copy.current}
                      value={v}
                      key={v}
                    >
                      {ko
                        ? ["선 그리기", "직사각형", "영역 복사", "붙여넣기"][i]
                        : v}
                    </option>
                  ))}
                </select>
                <small>
                  X {cursor[0]} · Y {draft.rows.length - 1 - cursor[1]} · 1
                  m/cell
                </small>
              </div>
              <div className="mx-scroll">
                <canvas
                  tabIndex={0}
                  aria-label="Map grid · arrows and Space"
                  ref={canvas}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = coords(e);
                    point(drag.current);
                  }}
                  onPointerMove={(e) => {
                    const pos = coords(e);
                    point(pos);
                    if (drag.current) draw(drag.current, pos, true);
                  }}
                  onPointerUp={(e) => {
                    if (drag.current) draw(drag.current, coords(e));
                    drag.current = undefined;
                  }}
                  onPointerCancel={() => {
                    drag.current = undefined;
                    paint(canvas.current!, draft.rows, zoom);
                  }}
                  onKeyDown={(e) => {
                    const i = [
                      "ArrowUp",
                      "ArrowRight",
                      "ArrowDown",
                      "ArrowLeft",
                      " ",
                    ].indexOf(e.key);
                    if (i < 0) return;
                    e.preventDefault();
                    if (i === 4 && draft.rows[cursor[1]]?.[cursor[0]])
                      draw(cursor, cursor);
                    else
                      point([
                        Math.min(
                          draft.rows[0].length - 1,
                          Math.max(0, cursor[0] + [0, 1, 0, -1][i]),
                        ),
                        Math.min(
                          draft.rows.length - 1,
                          Math.max(0, cursor[1] + [-1, 0, 1, 0][i]),
                        ),
                      ]);
                  }}
                />
              </div>
            </>
          )}
          <small role="status">
            {notice ||
              (!edgeMode &&
                t(
                  "드래그로 편집 · 방향키로 이동 · Space로 배치 · 북쪽이 위",
                  "Drag to draw · Arrows to navigate · Space to place · North up",
                ))}
          </small>
        </>
      )}
    </dialog>
  );
}
