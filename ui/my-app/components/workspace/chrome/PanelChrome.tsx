"use client";

import type { ReactNode } from "react";
import {
  GripVertical,
  Maximize2,
  Minimize2,
  PanelBottom,
  Square,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type PanelChromeProps = {
  title: string;
  collapsed?: boolean;
  maximized?: boolean;
  floating?: boolean;
  closable?: boolean;
  dragHandleProps?: Record<string, unknown>;
  onToggleCollapse?: () => void;
  onToggleMaximize?: () => void;
  onFloat?: () => void;
  onClose?: () => void;
  /** Extra actions on the left of window controls */
  startActions?: ReactNode;
  className?: string;
};

/**
 * VS Code / Bloomberg-style panel title bar with window controls.
 */
export default function PanelChrome({
  title,
  collapsed = false,
  maximized = false,
  floating = false,
  closable = true,
  dragHandleProps,
  onToggleCollapse,
  onToggleMaximize,
  onFloat,
  onClose,
  startActions,
  className,
}: PanelChromeProps) {
  return (
    <div
      className={cn(
        "group flex h-8 shrink-0 items-center gap-1 border-b border-white/[0.06] bg-[#0a0a0c] px-1.5",
        dragHandleProps ? "cursor-grab active:cursor-grabbing" : "",
        className,
      )}
      {...dragHandleProps}
    >
      {dragHandleProps ? (
        <GripVertical
          className="h-3.5 w-3.5 shrink-0 text-zinc-600 transition group-hover:text-zinc-400"
          aria-hidden
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500 group-hover:text-zinc-400">
        {title}
      </span>
      {startActions}
      <div
        className="flex shrink-0 items-center gap-0.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {onToggleCollapse ? (
          <button
            type="button"
            title={collapsed ? "Expand" : "Minimize"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapse();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-zinc-600 transition hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {onToggleMaximize ? (
          <button
            type="button"
            title={maximized ? "Restore" : "Maximize"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMaximize();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-zinc-600 transition hover:bg-white/[0.06] hover:text-zinc-200"
          >
            {maximized ? (
              <Square className="h-3 w-3" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        ) : null}
        {onFloat && !floating ? (
          <button
            type="button"
            title="Float window"
            onClick={(e) => {
              e.stopPropagation();
              onFloat();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-zinc-600 transition hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <PanelBottom className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {closable && onClose ? (
          <button
            type="button"
            title="Close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-zinc-600 transition hover:bg-loss-500/20 hover:text-loss-500"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
