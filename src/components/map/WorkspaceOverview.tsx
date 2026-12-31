import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const OverviewHost = createContext<HTMLDivElement | null>(null);

export function WorkspaceOverview({
  expanded,
  children,
}: {
  expanded: boolean;
  children: ReactNode;
}) {
  const host = useContext(OverviewHost);
  const overview = <div className="control-overview">{children}</div>;
  return host && !expanded ? createPortal(overview, host) : overview;
}
