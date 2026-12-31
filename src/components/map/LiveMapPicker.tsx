import {
  useOperations,
  type FleetScale,
} from "../../app/providers/OperationsContext.tsx";
import { useLiveMapControl } from "../../app/providers/LiveMapControl.tsx";
import type { LocalMapState } from "../../contracts/local-map-control.generated.ts";
import type { Saved } from "../training/experimentMap.ts";

export function isLiveVersion(state: LocalMapState, card: Saved) {
  const current = state.maps.find((m) => m.mapId === state.activeMapId);
  return current?.mapType === "catalog"
    ? current.catalogId === card.mapId && state.activeRevision === card.revision
    : current?.mapId === card.mapId;
}

// Live activation takes a server-owned ID. A matching name, clone or sourceMap
// never gives an editable revision permission to replace the operational map.
export function LiveMapPicker({
  ko,
  maps,
  onOperations,
  card,
}: {
  ko: boolean;
  maps: Saved[];
  onOperations: () => void;
  card?: Saved;
}) {
  const { state, available, activate } = useLiveMapControl();
  const { transportMode, fleetScale, setFleetScale } = useOperations();
  const fixture = transportMode === "FIXTURE_STREAM";
  const names = {
    standard: ko ? "표준 맵" : "Standard",
    mega: ko ? "메가 맵" : "Mega",
  };
  if (fixture)
    return card ? null : (
      <>
        {([4, 100] as FleetScale[]).map((n) => (
          <button
            key={n}
            aria-pressed={fleetScale === n}
            onClick={() => {
              setFleetScale(n);
              onOperations();
            }}
          >
            {n === 4 ? names.standard : names.mega} · {n} AMR
          </button>
        ))}
      </>
    );
  if (!state)
    return card ? null : (
      <small>{ko ? "운영 연결 대기" : "Waiting for live connection"}</small>
    );
  if (card) {
    const preset = state.maps.some(
      (m) => m.mapId === card.mapId && m.mapType !== "catalog",
    );
    const active = isLiveVersion(state, card);
    return (
      <button
        disabled={!available}
        className="mx-live-choice"
        aria-pressed={active}
        onClick={() => {
          onOperations();
          if (!active)
            void activate(
              card.mapId,
              preset
                ? undefined
                : {
                    name: card.name,
                    revision: card.revision,
                    digest: card.digest,
                    hasReturnBerths: !!card.sourceMap?.buffers.length,
                  },
            );
        }}
      >
        {active
          ? ko
            ? "현재 운영 맵"
            : "Current live map"
          : preset
            ? ko
              ? "운영 맵 변경"
              : "Activate live"
            : ko
              ? "운영 반영"
              : "Apply to live"}
      </button>
    );
  }
  return (
    <>
      {state.maps.map(
        (m) =>
          m.mapType !== "catalog" &&
          !maps.some((item) => item.mapId === m.mapId) && (
            <button
              key={m.mapId}
              disabled={!available}
              aria-pressed={m.mapId === state.activeMapId}
              onClick={() => {
                onOperations();
                void activate(m.mapId);
              }}
            >
              {names[m.mapType]}
            </button>
          ),
      )}
    </>
  );
}
