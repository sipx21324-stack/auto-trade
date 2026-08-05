"use client";

import { useDroppable } from "@dnd-kit/core";
import type { DockEdge } from "../registry/types";
import { cn } from "@/lib/utils";

const EDGE_LABEL: Record<DockEdge, string> = {
  left: "Left",
  right: "Right",
  top: "Top",
  bottom: "Bottom",
  tab: "Tab",
  float: "Float",
};

/**
 * VS Code–style dock targets. Visible while dragging; highlight on hover.
 * Ghost region previews where the panel will land.
 */
export default function DropZone({
  targetId,
  edge,
  active,
  compact = false,
}: {
  targetId: string;
  edge: DockEdge;
  active: boolean;
  /** Larger hit targets for touch / narrow viewports */
  compact?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `drop-${targetId}-${edge}`,
    data: { targetId, edge, type: "dock" },
  });

  if (!active) return null;

  const sidePad = compact ? "w-[32%]" : "w-[22%]";
  const vertPad = compact ? "h-[34%]" : "h-[28%]";

  const pos =
    edge === "left"
      ? `inset-y-2 start-1 ${sidePad}`
      : edge === "right"
        ? `inset-y-2 end-1 ${sidePad}`
        : edge === "top"
          ? `inset-x-2 top-1 ${vertPad}`
          : edge === "bottom"
            ? `inset-x-2 bottom-1 ${vertPad}`
            : edge === "tab"
              ? "inset-x-4 top-1 h-10"
              : compact
                ? "inset-[12%]"
                : "inset-[18%]";

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "pointer-events-auto absolute z-20 flex items-center justify-center overflow-hidden rounded-sm border border-dashed transition-all duration-150",
        pos,
        isOver
          ? "scale-[1.01] border-brand-500 bg-brand-500/25 shadow-[0_0_0_1px_rgba(34,197,94,0.3)]"
          : "border-white/25 bg-white/[0.04]",
      )}
      data-dock-edge={edge}
      data-dock-target={targetId}
    >
      {/* Ghost split preview */}
      {isOver && (edge === "left" || edge === "right") ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-y-0 w-[42%] bg-brand-500/35",
            edge === "left" ? "start-0" : "end-0",
          )}
        />
      ) : null}
      {isOver && (edge === "top" || edge === "bottom") ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 h-[42%] bg-brand-500/35",
            edge === "top" ? "top-0" : "bottom-0",
          )}
        />
      ) : null}
      <span
        className={cn(
          "relative z-10 rounded-sm px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
          isOver ? "bg-brand-500/40 text-brand-200" : "bg-black/40 text-zinc-400",
        )}
      >
        {EDGE_LABEL[edge]}
      </span>
    </div>
  );
}

export const DOCK_EDGES: DockEdge[] = [
  "left",
  "right",
  "top",
  "bottom",
  "tab",
  "float",
];

/** Fewer overlapping zones on small screens — still covers main docks. */
export const DOCK_EDGES_COMPACT: DockEdge[] = [
  "left",
  "right",
  "bottom",
  "tab",
  "float",
];
