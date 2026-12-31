import { OperationsAlarms } from "../common/OperationsAlarms.tsx";
import { useRef, useState } from "react";
import { useOperations } from "../../app/providers/OperationsContext.tsx";
import { liveSource } from "./liveSource.ts";
import { createPortal } from "react-dom";
import { defaultApiClient as api } from "../../services/api/client.ts";
import { checkGrid, type Grid } from "../training/experimentMap.ts";
import { connectivity, edgeIndex, type Edge } from "./edges.ts";
import { EdgeEditor } from "./EdgeEditor.tsx";
import "../training/experiments.css";

import type { LocalEdgeSnapshot as Snapshot } from "../../contracts/local-map-control.generated.ts";
export function LiveEdges({
  ko,
  mapId,
  generation,
  onApproved,
}: {
  ko: boolean;
  mapId: string;
  generation: number;
  onApproved: () => void;
}) {
  const t = (a: string, b: string) => (ko ? a : b);
  const live = useOperations().snapshot?.map;
  const modal = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<Snapshot>(),
    [grid, setGrid] = useState<Grid>(),
    [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [zoom, setZoom] = useState(24);
  const [older, setOlder] = useState<Edge[]>();
  const [undo, remember] = useState<Edge[][]>([]),
    [redo, repeat] = useState<Edge[][]>([]);
  const key = "mapf:edges:" + mapId;
  async function snapshot() {
    const s = await api.liveEdges();
    if (s.mapId !== mapId || s.generation !== generation)
      throw Error(t("맵 상태를 다시 확인하세요", "Reload map state"));
    return s;
  }
  async function open() {
    modal.current?.showModal();
    setGrid(undefined);
    setState(undefined);
    setOlder(undefined);
    fail("");
    wait(true);
    try {
      const s = await snapshot();
      setState(s);
      const stored = sessionStorage.getItem(key);
      const draft = stored ? JSON.parse(stored) : null;
      if (
        draft &&
        draft.generation !== generation &&
        JSON.stringify(draft.edges) !==
          JSON.stringify(s.history.at(-1)?.edges ?? [])
      )
        setOlder(draft.edges);
      const edges =
        draft?.generation === generation
          ? draft.edges
          : (s.history.at(-1)?.edges ?? []);
      setGrid({
        ...checkGrid({ name: "Live", rows: s.rows, edges }),
        sourceMap:
          live?.mapId === mapId ? liveSource(live, generation) : undefined,
      });
      remember([]);
      repeat([]);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  function change(edges: Edge[], back = false) {
    if (!grid || pending) return;
    if (!back) {
      remember([...undo.slice(-49), grid.edges ?? []]);
      repeat([]);
    }
    setGrid({ ...grid, edges });
    try {
      sessionStorage.setItem(key, JSON.stringify({ generation, edges }));
    } catch {
      fail(
        t(
          "초안 저장 공간이 부족합니다. 닫기 전에 저장 공간을 확인하세요.",
          "The browser could not save this draft. Check storage before closing.",
        ),
      );
    }
  }
  async function apply() {
    if (!grid || pending) return;
    wait(true);
    fail("");
    try {
      const s = await snapshot();
      setState(s);
      if (s.busy.length)
        throw Error(
          t(
            "진행 중인 작업이 끝난 뒤 다시 적용하세요",
            "Wait for active orders to finish",
          ),
        );
      const before = edgeIndex(s.history.at(-1)?.edges),
        after = edgeIndex(grid.edges);
      const diff = [...new Set([...before.keys(), ...after.keys()])].filter(
        (k) => before.get(k)?.[4] !== after.get(k)?.[4],
      );
      if (!diff.length) {
        fail(t("적용할 변경이 없습니다.", "No changes to apply."));
        return;
      }
      const labels = ["×", "→", "←", "↔"];
      const changes = diff.slice(0, 10).map((k) => {
        const [x, y, u, v] = after.get(k) ?? before.get(k)!;
        return (
          "(" +
          x +
          "," +
          y +
          ") (" +
          u +
          "," +
          v +
          ")  " +
          labels[before.get(k)?.[4] ?? 3] +
          " ⇒ " +
          labels[after.get(k)?.[4] ?? 3]
        );
      });
      if (
        !window.confirm(
          [
            t(
              "운영 맵의 통행 규칙 변경을 승인할까요? 로봇 연결이 잠시 중지됩니다.",
              "Approve live routing changes? The fleet will briefly disconnect.",
            ),
            mapId + " · G" + generation,
            diff.length +
              t(
                "개 변경 · 진행 중 작업 0 · 왕복 불가 칸 ",
                " changes · 0 active jobs · no round trip ",
              ) +
              connectivity(grid).cells.length,
            ...changes,
          ].join("\n"),
        )
      )
        return;
      await api.applyLiveEdges(mapId, generation, grid.edges ?? []);
      // Keep the draft until the newly approved generation is visible.
      modal.current?.close();
      onApproved();
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={open}>
        {t("운영 엣지 편집", "Edit live edges")}
      </button>
      {createPortal(
        <dialog
          className="mx-dialog mx"
          aria-label={t("운영 엣지 편집", "Edit live edges")}
          ref={modal}
          onCancel={(e) => {
            if (pending) e.preventDefault();
          }}
        >
          <div className="mx-row">
            <OperationsAlarms compact />
            <strong>
              {t("운영 엣지 초안", "Live edge draft")} · G{generation}
            </strong>
            <input
              aria-label="Zoom"
              type="range"
              min={8}
              max={48}
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
            <button
              disabled={pending || !undo.length}
              onClick={() => {
                repeat([...redo, grid?.edges ?? []]);
                remember(undo.slice(0, -1));
                change(undo.at(-1)!, true);
              }}
            >
              ↶
            </button>
            <button
              disabled={pending || !redo.length}
              onClick={() => {
                remember([...undo, grid?.edges ?? []]);
                repeat(redo.slice(0, -1));
                change(redo.at(-1)!, true);
              }}
            >
              ↷
            </button>
            <select
              aria-label="Restore revision"
              value=""
              onChange={(e) =>
                change(
                  state?.history.find((v) => v.generation === +e.target.value)
                    ?.edges ?? [],
                )
              }
            >
              <option value="" disabled>
                {t("이전 규칙 불러오기", "Restore rules")}
              </option>
              <option value="0">{t("기본 양방향", "Bidirectional")}</option>
              {state?.history.map((v) => (
                <option key={v.generation} value={v.generation}>
                  G{v.generation} · {v.approvedAt}
                </option>
              ))}
            </select>
            <button
              className="primary"
              disabled={pending || !grid}
              onClick={apply}
            >
              {t("변경 검토 및 승인", "Review and approve")}
            </button>
            <button disabled={pending} onClick={() => modal.current?.close()}>
              {t("닫기", "Close")}
            </button>
          </div>
          {older && (
            <button
              disabled={pending}
              onClick={() => {
                try {
                  change(
                    checkGrid({ name: "Live", rows: grid!.rows, edges: older })
                      .edges ?? [],
                  );
                  setOlder(undefined);
                } catch (e) {
                  fail(String(e));
                }
              }}
            >
              {t("이전 초안 불러오기", "Load previous draft")}
            </button>
          )}
          {error && <div role="alert">{error}</div>}
          {!!state?.busy.length && (
            <small>
              {t("진행 중인 작업", "Active jobs")} · {state.busy.join(", ")}
            </small>
          )}
          {grid && (
            <EdgeEditor grid={grid} zoom={zoom} ko={ko} change={change} />
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
