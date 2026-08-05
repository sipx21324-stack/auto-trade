"use client";

import { memo, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import PanelChrome from "./PanelChrome";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";

function WidgetFrame({
  panelId,
  title,
  closable = true,
  collapsed = false,
  onClose,
  onToggleCollapse,
  onFloat,
  onMaximize,
  children,
  showHeader = true,
}: {
  panelId: string;
  title: string;
  closable?: boolean;
  collapsed?: boolean;
  onClose?: () => void;
  onToggleCollapse?: () => void;
  onFloat?: () => void;
  onMaximize?: () => void;
  children: ReactNode;
  showHeader?: boolean;
}) {
  const setFocusedPanel = useUserWorkspaceStore((s) => s.setFocusedPanelId);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `drag-${panelId}`,
    data: { panelId, type: "widget", title },
  });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0c0c0e]",
        isDragging && "opacity-60",
        collapsed && "min-h-0",
      )}
      data-panel-id={panelId}
      data-collapsed={collapsed ? "true" : "false"}
      onPointerDownCapture={() => setFocusedPanel(panelId)}
    >
      {showHeader ? (
        <PanelChrome
          title={title}
          collapsed={collapsed}
          closable={closable}
          dragHandleProps={{ ...listeners, ...attributes }}
          onToggleCollapse={onToggleCollapse}
          onToggleMaximize={onMaximize}
          onFloat={onFloat}
          onClose={onClose}
        />
      ) : (
        <div
          className="group/drag absolute start-0 top-0 z-10 flex h-6 w-full items-center justify-center bg-gradient-to-b from-black/50 to-transparent opacity-0 transition hover:opacity-100 focus-within:opacity-100 sm:opacity-40 sm:hover:opacity-100"
          {...listeners}
          {...attributes}
          aria-label={`Drag ${title}`}
          title="Drag to move panel"
        >
          <span className="inline-flex items-center gap-1 rounded-sm bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-300 shadow-sm">
            <GripVertical className="h-3 w-3 text-zinc-400" />
            Drag
          </span>
        </div>
      )}
      {!collapsed ? (
        <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
      ) : null}
    </div>
  );
}

export default memo(WidgetFrame);
