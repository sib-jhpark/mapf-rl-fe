import { createContext } from "react";
import { ChartColumn, Map as MapIcon } from "lucide-react";
import { useAppConfig } from "../../app/providers/ThemeLanguageContext.tsx";

export type MapDialog = "select" | "edit";
export const MapSelection = createContext<(() => void) | undefined>(undefined);

export function MapActions({
  edit,
  runs,
  blocked,
  warning,
}: {
  edit: () => void;
  runs?: () => void;
  blocked?: boolean;
  warning?: boolean;
}) {
  const ko = useAppConfig().language === "ko";
  return (
    <div className="mx-actions">
      <button
        aria-label={ko ? "맵 편집기" : "Map editor"}
        className="mx-map-action"
        disabled={blocked}
        aria-haspopup="dialog"
        onClick={edit}
      >
        <MapIcon size={16} />
        <span>{ko ? "맵 편집기" : "Map editor"}</span>
      </button>
      {runs && (
        <button
          aria-label={ko ? "학습 · 비교 · 이력" : "Train · Compare · History"}
          aria-haspopup="dialog"
          onClick={runs}
        >
          <ChartColumn size={16} />
          <span>{ko ? "학습 · 비교 · 이력" : "Train · Compare · History"}</span>
          {warning && (
            <b className="oh-warning" role="status">
              !
            </b>
          )}
        </button>
      )}
    </div>
  );
}
