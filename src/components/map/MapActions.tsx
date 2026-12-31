import { createContext } from "react";
import { ChartColumn, Map as MapIcon } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";

export type MapCommand = "create" | "runs";
export const MapSelection = createContext<(() => void) | undefined>(undefined);

export function MapActions({
  open,
  blocked,
  warning,
}: {
  open: (cmd: MapCommand) => void;
  blocked?: boolean;
  warning?: boolean;
}) {
  const ko = useAppConfig().language === "ko";
  return (
    <div className="mx-actions">
      <button
        aria-label={ko ? "맵 제작" : "Create map"}
        className="mx-map-action"
        disabled={blocked}
        aria-haspopup="dialog"
        onClick={() => open("create")}
      >
        <MapIcon size={16} />
        <span>{ko ? "맵 제작" : "Create map"}</span>
      </button>
      <button
        aria-label={ko ? "학습 · 비교 · 이력" : "Train · Compare · History"}
        aria-haspopup="dialog"
        onClick={() => open("runs")}
      >
        <ChartColumn size={16} />
        <span>{ko ? "학습 · 비교 · 이력" : "Train · Compare · History"}</span>
        {warning && (
          <b className="oh-warning" role="status">
            !
          </b>
        )}
      </button>
    </div>
  );
}
