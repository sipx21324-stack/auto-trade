"use client";

import { memo } from "react";
import { getWidget } from "../registry/register";
import WidgetFrame from "../chrome/WidgetFrame";
import DropZone, { DOCK_EDGES, DOCK_EDGES_COMPACT } from "./DropZone";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";

function WidgetHost({
  panelId,
  widgetId,
  title,
  closable = true,
  showDropZones = false,
  showHeader,
  floating = false,
  compactDocks = false,
}: {
  panelId: string;
  widgetId: string;
  title?: string;
  closable?: boolean;
  showDropZones?: boolean;
  /** Override chrome; default shows chrome for all docked panels */
  showHeader?: boolean;
  floating?: boolean;
  compactDocks?: boolean;
}) {
  const closePanel = useUserWorkspaceStore((s) => s.closePanel);
  const toggleCollapse = useUserWorkspaceStore((s) => s.togglePanelCollapse);
  const floatPanel = useUserWorkspaceStore((s) => s.floatPanel);
  const maximizeDocked = useUserWorkspaceStore((s) => s.maximizeDockedPanel);
  const collapsedIds = useUserWorkspaceStore((s) => s.collapsedPanelIds);
  const def = getWidget(widgetId);
  const label = title ?? def?.title ?? widgetId;
  const Comp = def?.component;
  const collapsed = collapsedIds.includes(panelId);
  const edges = compactDocks ? DOCK_EDGES_COMPACT : DOCK_EDGES;

  // Floating windows own their chrome — hide nested header
  const hideChrome = floating || showHeader === false;

  return (
    <div
      className={`relative w-full overflow-hidden ${
        collapsed ? "h-8 shrink-0" : "h-full min-h-0"
      }`}
    >
      <WidgetFrame
        panelId={panelId}
        title={label}
        closable={closable}
        collapsed={collapsed}
        onClose={closable ? () => closePanel(panelId) : undefined}
        onToggleCollapse={
          floating ? undefined : () => toggleCollapse(panelId)
        }
        onFloat={floating ? undefined : () => floatPanel(panelId)}
        onMaximize={
          floating ? undefined : () => maximizeDocked(panelId)
        }
        showHeader={!hideChrome}
      >
        {Comp ? (
          <Comp />
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-zinc-600">
            Unknown widget: {widgetId}
          </div>
        )}
      </WidgetFrame>
      {showDropZones && !collapsed
        ? edges.map((edge) => (
            <DropZone
              key={edge}
              targetId={panelId}
              edge={edge}
              active={showDropZones}
              compact={compactDocks}
            />
          ))
        : null}
    </div>
  );
}

export default memo(WidgetHost);
