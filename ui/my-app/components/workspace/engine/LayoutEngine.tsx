"use client";

import { Fragment, memo, useEffect, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { LayoutNode } from "../registry/types";
import { getWidget } from "../registry/register";
import WidgetHost from "./WidgetHost";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";

function SortableTab({
  id,
  title,
  isActive,
  onActivate,
}: {
  id: string;
  title: string;
  isActive: boolean;
  onActivate: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: `tab-${id}`,
      data: { panelId: id, type: "tab", title },
    });

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      onClick={onActivate}
      className={`group relative flex h-full items-center gap-1 px-2 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
        isDragging ? "opacity-50" : ""
      } ${isActive ? "text-white" : "text-zinc-500 hover:text-zinc-300"}`}
      {...attributes}
      {...listeners}
    >
      <GripVertical
        className={`h-3 w-3 shrink-0 transition ${
          isActive
            ? "text-zinc-500"
            : "text-zinc-700 opacity-0 group-hover:opacity-100"
        }`}
        aria-hidden
      />
      <span className="truncate">{title}</span>
      {isActive ? (
        <span className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-brand-500" />
      ) : null}
    </button>
  );
}

function TabsNode({
  node,
  showDropZones,
  compactDocks,
}: {
  node: Extract<LayoutNode, { type: "tabs" }>;
  showDropZones: boolean;
  compactDocks: boolean;
}) {
  const setTabsActive = useUserWorkspaceStore((s) => s.setTabsActive);
  const setFocusedPanel = useUserWorkspaceStore((s) => s.setFocusedPanelId);
  const active =
    node.panels.find((p) => p.id === node.activeId) ?? node.panels[0];
  const tabIds = node.panels.map((p) => `tab-${p.id}`);

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0b0b0d]">
      <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-white/[0.06] bg-[#08080a] px-1">
        <SortableContext items={tabIds} strategy={horizontalListSortingStrategy}>
          {node.panels.map((p) => {
            const title = p.title ?? getWidget(p.widgetId)?.title ?? p.widgetId;
            return (
              <SortableTab
                key={p.id}
                id={p.id}
                title={title}
                isActive={active?.id === p.id}
                onActivate={() => {
                  setTabsActive(node.id, p.id);
                  setFocusedPanel(p.id);
                }}
              />
            );
          })}
        </SortableContext>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {node.panels.map((p) => (
          <div
            key={p.id}
            className={`absolute inset-0 flex min-h-0 flex-col ${
              p.id === active?.id ? "" : "pointer-events-none invisible"
            }`}
          >
            <WidgetHost
              panelId={p.id}
              widgetId={p.widgetId}
              title={p.title}
              closable={p.closable ?? true}
              showDropZones={showDropZones && p.id === active?.id}
              showHeader={false}
              compactDocks={compactDocks}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function SplitNode({
  node,
  showDropZones,
  compactDocks,
}: {
  node: Extract<LayoutNode, { type: "split" }>;
  showDropZones: boolean;
  compactDocks: boolean;
}) {
  const updateSplitSizes = useUserWorkspaceStore((s) => s.updateSplitSizes);
  const orientation = node.direction === "row" ? "horizontal" : "vertical";

  const defaultLayout: Record<string, number> = {};
  node.children.forEach((child, i) => {
    defaultLayout[child.id] = node.sizes[i] ?? 100 / node.children.length;
  });

  return (
    <Group
      id={node.id}
      orientation={orientation}
      className="h-full min-h-0 w-full"
      defaultLayout={defaultLayout}
      onLayoutChanged={(layout, meta) => {
        if (!meta.isUserInteraction) return;
        const sizes = node.children.map(
          (child) => layout[child.id] ?? 100 / node.children.length,
        );
        updateSplitSizes(node.id, sizes);
      }}
    >
      {node.children.map((child, i) => {
        const def =
          child.type === "panel"
            ? getWidget(child.widgetId)
            : child.type === "tabs"
              ? getWidget(child.panels[0]?.widgetId ?? "")
              : undefined;
        const minSize =
          node.direction === "row"
            ? def?.minWidth
              ? `${Math.max(8, Math.round((def.minWidth / 1400) * 100))}%`
              : "10%"
            : def?.minHeight
              ? `${Math.max(8, Math.round((def.minHeight / 900) * 100))}%`
              : "10%";

        return (
          <Fragment key={child.id}>
            {i > 0 ? (
              <Separator
                id={`sep-${node.id}-${i}`}
                className={
                  orientation === "horizontal"
                    ? "w-1 bg-white/[0.06] transition hover:bg-brand-500/40"
                    : "h-1 bg-white/[0.06] transition hover:bg-brand-500/40"
                }
              />
            ) : null}
            <Panel
              id={child.id}
              minSize={minSize}
              className="min-h-0 min-w-0 overflow-hidden"
            >
              <div
                className={`h-full min-h-0 w-full overflow-hidden ${
                  orientation === "horizontal" && i < node.children.length - 1
                    ? "border-e border-white/[0.06]"
                    : ""
                } ${
                  orientation === "vertical" && i < node.children.length - 1
                    ? "border-b border-white/[0.06]"
                    : ""
                }`}
              >
                <LayoutNodeView
                  node={child}
                  showDropZones={showDropZones}
                  compactDocks={compactDocks}
                />
              </div>
            </Panel>
          </Fragment>
        );
      })}
    </Group>
  );
}

function LayoutNodeView({
  node,
  showDropZones,
  compactDocks,
}: {
  node: LayoutNode;
  showDropZones: boolean;
  compactDocks: boolean;
}) {
  if (node.type === "panel") {
    return (
      <WidgetHost
        panelId={node.id}
        widgetId={node.widgetId}
        closable={node.closable ?? true}
        showDropZones={showDropZones}
        compactDocks={compactDocks}
      />
    );
  }
  if (node.type === "tabs") {
    return (
      <TabsNode
        node={node}
        showDropZones={showDropZones}
        compactDocks={compactDocks}
      />
    );
  }
  return (
    <SplitNode
      node={node}
      showDropZones={showDropZones}
      compactDocks={compactDocks}
    />
  );
}

function useCompactDocks() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px), (pointer: coarse)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return compact;
}

function LayoutEngine({
  layout,
  showDropZones = false,
}: {
  layout: LayoutNode;
  showDropZones?: boolean;
}) {
  const compactDocks = useCompactDocks();
  return (
    <div className="h-full min-h-0 w-full overflow-hidden">
      <LayoutNodeView
        node={layout}
        showDropZones={showDropZones}
        compactDocks={compactDocks}
      />
    </div>
  );
}

export default memo(LayoutEngine);
