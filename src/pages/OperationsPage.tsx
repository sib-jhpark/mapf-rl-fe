import { MapSelection } from "../components/map/MapActions.tsx";
import type { ReactNode } from "react";
import { useAppConfig } from "../app/providers/ThemeLanguageContext.tsx";
import { useOperations } from "../app/providers/OperationsContext.tsx";
import { BentoStatusRail } from "../components/common/BentoStatusRail.tsx";
import { LiveViewport } from "../components/map/LiveViewport.tsx";
import {
  LoadingSkeleton,
  EmptyStateView,
  ErrorStateView,
} from "../components/common/StateViews.tsx";
import { OrderActionDialog } from "../components/orders/OrderActionDialog.tsx";
import { IncidentCenter } from "../components/incidents/IncidentCenter.tsx";
export function OperationsPage({
  copyMap,
  openMaps,
  mapActions,
}: {
  openMaps: () => void;
  copyMap: ReactNode;
  mapActions: ReactNode;
}) {
  const { language } = useAppConfig();
  const { snapshot, loading, error, refreshSnapshot, setUseFixture } =
    useOperations();

  const ko = language === "ko";
  if (loading && !snapshot) {
    return (
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-in">
        <LoadingSkeleton />
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-in">
        <ErrorStateView
          problem={error}
          onRetry={refreshSnapshot}
          onUseFixture={() => setUseFixture(true)}
        />
      </div>
    );
  }

  if (!snapshot?.map) {
    return (
      <div className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-6 space-y-6 animate-fade-in">
        <EmptyStateView />
      </div>
    );
  }

  return (
    <div className="mx-page relative">
      <MapSelection.Provider value={openMaps}>
        <LiveViewport
          key={snapshot.map.mapId + "/" + snapshot.map.revision}
          header={mapActions}
          sidebar={
            <section className="ops-controls">
              <h3 className="text-sm font-semibold">
                {ko ? "맵 · 플릿 설정" : "Map · Fleet settings"}
              </h3>
              <BentoStatusRail />
              <div className="ops-actions">{copyMap}</div>
            </section>
          }
        />
      </MapSelection.Provider>
      <OrderActionDialog />
      <IncidentCenter />
    </div>
  );
}
