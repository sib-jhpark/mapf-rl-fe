import { useFleetMotion } from "./useFleetMotion.ts";
import { useMemo, type ReactNode } from "react";
import { useOperations } from "../../app/providers/OperationsContext.tsx";
import { useLiveMapControl } from "../../app/providers/LiveMapControl.tsx";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";
import {
  maxTrainingCells,
  maxTrainingRobots,
} from "../../contracts/adapters/localTraining.ts";
import { floor } from "../training/experimentMap.ts";
import { MapViewport } from "./MapViewport.tsx";
import { GraphMapCanvas } from "./GraphMapCanvas.tsx";
import { AccessibleMapList } from "./AccessibleMapList.tsx";
import { liveGrid, liveFrame, liveMetrics } from "./mapSnapshot.ts";
import { RobotList } from "../robots/RobotList.tsx";
import { OrderList } from "../orders/OrderList.tsx";
import { NodeMoveConfirmation } from "./NodeMoveConfirmation.tsx";

export function LiveViewport({
  header,
  sidebar,
}: {
  header: ReactNode;
  sidebar: ReactNode;
}) {
  const ops = useOperations();
  const { state } = useLiveMapControl();
  const { language } = useAppConfig();
  const { map, robots, orders } = ops.snapshot!;
  const generation = state?.generation ?? 0;
  const free = useMemo(
    () => floor(liveGrid(map, generation, ops.edgeRules, ops.catalogRows)),
    [
      map.mapId,
      map.revision,
      map.contentDigestSha256,
      map.stationCatalogDigestSha256,
      map.bufferCatalogDigestSha256,
      generation,
      ops.edgeRules,
      ops.catalogRows,
    ],
  );
  const slot = robots.findIndex((r) => r.id === ops.selectedRobotId);
  const frame = useMemo(
    () => liveFrame(map, free, robots, orders, slot),
    [map, free, robots, orders, slot],
  );
  const current = ops.connectionState === "Current";
  const motion = useFleetMotion(
    robots,
    current,
    ops.transportMode === "LIVE_WEBSOCKET",
    JSON.stringify([ops.transportMode, map.mapId, map.revision, generation]),
  );
  const metrics = useMemo(
    () => liveMetrics(map, robots, orders, motion.byId),
    [map, robots, orders, motion.byId],
  );
  const activeMap = state?.maps.find(
    (m) =>
      m.mapId === map.mapId && (!m.revision || m.revision === map.revision),
  );
  const type = activeMap?.mapType;

  const status = !current
    ? ops.connectionState
    : ops.transportMode === "FIXTURE_STREAM"
      ? language === "ko"
        ? "시연 중"
        : "Demo"
      : language === "ko"
        ? "실시간 운영"
        : "Live operations";
  const label =
    type === "standard"
      ? language === "ko"
        ? "표준 맵"
        : "Standard"
      : type === "mega"
        ? language === "ko"
          ? "메가 맵"
          : "Mega"
        : activeMap?.name
          ? activeMap.name + " · v" + activeMap.revision
          : map.mapId;
  return (
    <MapViewport
      operations={{
        graph: <GraphMapCanvas />,
        list: <AccessibleMapList />,
        frame,
        slot,
        metrics,
        readings: motion.readings,
        robot: robots[slot],
        sidebar: {
          fleet: <RobotList embedded motion={motion.byId} />,
          tasks: <OrderList embedded />,
          count: orders.length,
          selectedNode: ops.selectedNodeId,
          command: ops.nodeCommand,
          orderOpen: ops.isOrderModalOpen,
        },
        select(i) {
          const id = frame.robotIds?.[i];
          if (id)
            ops.setSelectedRobotId(id === ops.selectedRobotId ? null : id);
        },
        inspect(id) {
          if (id != null) void ops.clickNode(id);
          else {
            ops.dismissNodeConfirmation();
            ops.setSelectedNodeId(null);
          }
        },
        confirmation: ops.nodeConfirmation && (
          <div className="absolute bottom-3 left-3 z-20 rounded-xl bg-white p-3 shadow-lg dark:bg-zinc-900">
            <NodeMoveConfirmation nodeId={ops.nodeConfirmation.nodeId} />
          </div>
        ),
      }}
      experiment={{
        name: label + " · " + map.widthCells + " × " + map.heightCells,
        status,
        views: {
          classic: true,
          spatial:
            !!robots.length &&
            robots.length <= maxTrainingRobots &&
            map.widthCells * map.heightCells <= maxTrainingCells,
        },
      }}
      active={false}
      live
      empty=""
      replayGeneration={null}
      mapActions={header}
      training={
        <span className="oh-status" data-active={current} role="status">
          {status}
        </span>
      }
    >
      {sidebar}
    </MapViewport>
  );
}
