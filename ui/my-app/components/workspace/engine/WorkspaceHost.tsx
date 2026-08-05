"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import type { DockEdge } from "../registry/types";
import { ensureDefaultWidgetsRegistered } from "../registry/defaultWidgets";
import WorkspaceToolbar from "../chrome/WorkspaceToolbar";
import MarketGateway from "../desk/MarketGateway";
import LayoutEngine from "./LayoutEngine";
import FloatingLayer from "./FloatingLayer";
import { dockCollisionDetection } from "./dock-collision";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";
import { getWidget } from "../registry/register";

ensureDefaultWidgetsRegistered();

const AUTOSAVE_MS = 1400;

function findTabsIdForPanel(
  layout: ReturnType<typeof useUserWorkspaceStore.getState>["layout"],
  panelId: string,
): string | null {
  if (layout.type === "tabs") {
    if (layout.panels.some((p) => p.id === panelId)) return layout.id;
    return null;
  }
  if (layout.type === "split") {
    for (const c of layout.children) {
      const hit = findTabsIdForPanel(c, panelId);
      if (hit) return hit;
    }
  }
  return null;
}

function findFirstPanelId(
  layout: ReturnType<typeof useUserWorkspaceStore.getState>["layout"],
): string | null {
  if (layout.type === "panel") return layout.id;
  if (layout.type === "tabs") return layout.activeId || layout.panels[0]?.id || null;
  for (const c of layout.children) {
    const hit = findFirstPanelId(c);
    if (hit) return hit;
  }
  return null;
}

export default function WorkspaceHost({
  showToolbar = true,
  /** Sole market socket owner for the desk (recommended). */
  enableMarketGateway = true,
}: {
  showToolbar?: boolean;
  enableMarketGateway?: boolean;
}) {
  const hydrate = useUserWorkspaceStore((s) => s.hydrate);
  const hydrated = useUserWorkspaceStore((s) => s.hydrated);
  const layout = useUserWorkspaceStore((s) => s.layout);
  const floats = useUserWorkspaceStore((s) => s.floats);
  const dirty = useUserWorkspaceStore((s) => s.dirty);
  const dockPanel = useUserWorkspaceStore((s) => s.dockPanel);
  const reorderTabs = useUserWorkspaceStore((s) => s.reorderTabs);
  const floatPanel = useUserWorkspaceStore((s) => s.floatPanel);
  const [dragging, setDragging] = useState(false);
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const [overEdge, setOverEdge] = useState<DockEdge | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Autosave when dirty settles
  useEffect(() => {
    if (!hydrated || !dirty) return;
    const t = window.setTimeout(() => {
      void useUserWorkspaceStore.getState().save();
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  }, [dirty, layout, floats, hydrated]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const store = useUserWorkspaceStore.getState();

      if (mod && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        store.undo();
        return;
      }
      if (mod && e.key === "z" && e.shiftKey) {
        e.preventDefault();
        store.redo();
        return;
      }
      if (mod && e.key === "y") {
        e.preventDefault();
        store.redo();
        return;
      }
      if (mod && e.key === "s") {
        e.preventDefault();
        void store.save();
        return;
      }

      // Panel shortcuts: Ctrl/Cmd + Alt + …
      if (mod && e.altKey) {
        const focus =
          store.focusedPanelId ||
          findFirstPanelId(store.layout) ||
          store.floats[0]?.id;
        if (!focus) return;

        if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          if (store.floats.some((f) => f.id === focus)) return;
          store.floatPanel(focus, { x: 120, y: 100 });
          return;
        }
        if (e.key === "w" || e.key === "W") {
          e.preventDefault();
          store.closePanel(focus);
          return;
        }
        if (e.key === "m" || e.key === "M") {
          e.preventDefault();
          if (store.floats.some((f) => f.id === focus)) {
            store.toggleMaximizeFloat(focus);
          } else {
            store.maximizeDockedPanel(focus);
          }
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 220, tolerance: 10 },
    }),
  );

  function onDragStart(e: DragStartEvent) {
    setDragging(true);
    setOverEdge(null);
    const panelId = e.active.data.current?.panelId as string | undefined;
    const dataTitle = e.active.data.current?.title as string | undefined;
    const floatsState = useUserWorkspaceStore.getState().floats;
    const float = floatsState.find((f) => f.id === panelId);
    const title =
      dataTitle ||
      (float
        ? getWidget(float.widgetId)?.title ?? float.widgetId
        : typeof panelId === "string"
          ? panelId.replace(/^panel-/, "")
          : "Panel");
    setDragLabel(title);
    if (typeof panelId === "string") {
      useUserWorkspaceStore.getState().setFocusedPanelId(panelId);
    }
  }

  function onDragOver(e: DragOverEvent) {
    const edge = e.over?.data.current?.edge as DockEdge | undefined;
    setOverEdge(edge ?? null);
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(false);
    setDragLabel(null);
    setOverEdge(null);

    const activeData = e.active.data.current;
    const overData = e.over?.data.current;
    const panelId = activeData?.panelId as string | undefined;

    // Tab reorder within same group
    if (
      activeData?.type === "tab" &&
      typeof panelId === "string" &&
      typeof e.over?.id === "string" &&
      String(e.over.id).startsWith("tab-")
    ) {
      const overPanelId = String(e.over.id).replace(/^tab-/, "");
      const tabsId = findTabsIdForPanel(layout, panelId);
      if (tabsId && overPanelId && overPanelId !== panelId) {
        reorderTabs(tabsId, panelId, overPanelId);
      }
      return;
    }

    const targetId = overData?.targetId as string | undefined;
    const edge = overData?.edge as DockEdge | undefined;

    if (
      typeof panelId === "string" &&
      typeof targetId === "string" &&
      edge &&
      panelId !== targetId
    ) {
      if (edge === "float") {
        floatPanel(panelId, { x: 120, y: 100 });
      } else {
        dockPanel(panelId, targetId, edge);
      }
    }
  }

  if (!hydrated) {
    return <div className="min-h-0 flex-1 bg-[#09090b]" aria-busy="true" />;
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dockCollisionDetection}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setDragging(false);
        setDragLabel(null);
        setOverEdge(null);
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {enableMarketGateway ? <MarketGateway /> : null}
        {showToolbar ? <WorkspaceToolbar /> : null}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <LayoutEngine layout={layout} showDropZones={dragging} />
          <FloatingLayer />
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && dragLabel ? (
          <div className="flex min-w-[140px] max-w-[220px] items-center gap-2 rounded-md border border-brand-500/45 bg-[#121214]/95 px-3 py-2 shadow-2xl backdrop-blur-sm">
            <GripVertical className="h-3.5 w-3.5 shrink-0 text-brand-400" />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-zinc-100">
                {dragLabel}
              </p>
              <p className="text-[9px] uppercase tracking-wider text-zinc-500">
                {overEdge ? `Drop · ${overEdge}` : "Drag to dock"}
              </p>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
