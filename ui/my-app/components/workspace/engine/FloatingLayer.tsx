"use client";

import { useEffect, useRef, useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import { getWidget } from "../registry/register";
import PanelChrome from "../chrome/PanelChrome";
import WidgetHost from "./WidgetHost";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";
import type { FloatingPanel } from "../registry/types";
import { snapFloatPosition } from "./float-snap";

type ResizeEdge =
  | "n"
  | "s"
  | "e"
  | "w"
  | "ne"
  | "nw"
  | "se"
  | "sw";

const RESIZE_CURSORS: Record<ResizeEdge, string> = {
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  ne: "nesw-resize",
  nw: "nwse-resize",
  se: "nwse-resize",
  sw: "nesw-resize",
};

function ResizeHandle({
  edge,
  onResizeStart,
}: {
  edge: ResizeEdge;
  onResizeStart: (edge: ResizeEdge, e: React.PointerEvent) => void;
}) {
  const pos =
    edge === "n"
      ? "inset-x-2 top-0 h-1.5 cursor-ns-resize"
      : edge === "s"
        ? "inset-x-2 bottom-0 h-1.5 cursor-ns-resize"
        : edge === "e"
          ? "inset-y-2 end-0 w-1.5 cursor-ew-resize"
          : edge === "w"
            ? "inset-y-2 start-0 w-1.5 cursor-ew-resize"
            : edge === "ne"
              ? "end-0 top-0 h-3 w-3 cursor-nesw-resize"
              : edge === "nw"
                ? "start-0 top-0 h-3 w-3 cursor-nwse-resize"
                : edge === "se"
                  ? "end-0 bottom-0 h-3 w-3 cursor-nwse-resize"
                  : "start-0 bottom-0 h-3 w-3 cursor-nesw-resize";

  return (
    <div
      className={`absolute z-20 ${pos}`}
      style={{ cursor: RESIZE_CURSORS[edge] }}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onResizeStart(edge, e);
      }}
    />
  );
}

function FloatingWindow({
  panel,
  hostWidth,
  hostHeight,
}: {
  panel: FloatingPanel;
  hostWidth: number;
  hostHeight: number;
}) {
  const updateFloatPosition = useUserWorkspaceStore(
    (s) => s.updateFloatPosition,
  );
  const closeFloat = useUserWorkspaceStore((s) => s.closeFloat);
  const minimizeFloat = useUserWorkspaceStore((s) => s.minimizeFloat);
  const toggleMaximizeFloat = useUserWorkspaceStore(
    (s) => s.toggleMaximizeFloat,
  );
  const setFocusedPanel = useUserWorkspaceStore((s) => s.setFocusedPanelId);
  const def = getWidget(panel.widgetId);
  const title = panel.title ?? def?.title ?? panel.widgetId;
  const dragOrigin = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
  } | null>(null);

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `float-${panel.id}`,
    data: { panelId: panel.id, type: "float", floating: true },
    disabled: panel.maximized || panel.minimized,
  });

  if (panel.minimized) return null;

  const x = panel.maximized ? 0 : panel.x;
  const y = panel.maximized ? 0 : panel.y;
  const width = panel.maximized ? Math.max(320, hostWidth) : panel.width;
  const height = panel.maximized ? Math.max(240, hostHeight) : panel.height;

  function bringToFront() {
    setFocusedPanel(panel.id);
    updateFloatPosition(panel.id, {
      zIndex:
        useUserWorkspaceStore
          .getState()
          .floats.reduce((m, f) => Math.max(m, f.zIndex), 30) + 1,
    });
  }

  function snapAndCommit(nx: number, ny: number) {
    const snapped = snapFloatPosition(
      nx,
      ny,
      panel.width,
      panel.height,
      hostWidth,
      hostHeight,
    );
    updateFloatPosition(panel.id, {
      x: snapped.x,
      y: snapped.y,
      maximized: false,
    });
  }

  function onResizeStart(edge: ResizeEdge, e: React.PointerEvent) {
    bringToFront();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = {
      x: panel.x,
      y: panel.y,
      w: panel.width,
      h: panel.height,
    };
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nx = start.x;
      let ny = start.y;
      let w = start.w;
      let h = start.h;
      if (edge.includes("e")) w = Math.max(280, start.w + dx);
      if (edge.includes("s")) h = Math.max(180, start.h + dy);
      if (edge.includes("w")) {
        w = Math.max(280, start.w - dx);
        nx = start.x + (start.w - w);
      }
      if (edge.includes("n")) {
        h = Math.max(180, start.h - dy);
        ny = start.y + (start.h - h);
      }
      updateFloatPosition(panel.id, {
        x: Math.max(0, nx),
        y: Math.max(0, ny),
        width: w,
        height: h,
        maximized: false,
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      // Re-read latest from store after resize moves
      const cur = useUserWorkspaceStore
        .getState()
        .floats.find((f) => f.id === panel.id);
      if (cur && !cur.maximized) {
        const snapped = snapFloatPosition(
          cur.x,
          cur.y,
          cur.width,
          cur.height,
          hostWidth,
          hostHeight,
        );
        if (snapped.x !== cur.x || snapped.y !== cur.y) {
          updateFloatPosition(panel.id, snapped);
        }
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <div
      ref={setNodeRef}
      className={`absolute overflow-hidden border border-white/15 bg-[#0c0c0e] shadow-2xl ${
        panel.maximized ? "rounded-none" : "rounded-md"
      } ${isDragging ? "opacity-80" : ""}`}
      style={{
        left: x,
        top: y,
        width,
        height,
        zIndex: panel.zIndex,
      }}
      onMouseDown={bringToFront}
    >
      <PanelChrome
        title={title}
        floating
        maximized={!!panel.maximized}
        closable={panel.closable !== false}
        className="bg-[#121214]"
        dragHandleProps={
          panel.maximized
            ? {
                onDoubleClick: (e: React.MouseEvent) => {
                  e.stopPropagation();
                  toggleMaximizeFloat(panel.id);
                },
              }
            : {
                ...listeners,
                ...attributes,
                onPointerDown: (e: React.PointerEvent) => {
                  dragOrigin.current = {
                    x: panel.x,
                    y: panel.y,
                    px: e.clientX,
                    py: e.clientY,
                  };
                  listeners?.onPointerDown?.(e as never);
                },
                onPointerMove: (e: React.PointerEvent) => {
                  if (!dragOrigin.current || e.buttons !== 1) return;
                  const dx = e.clientX - dragOrigin.current.px;
                  const dy = e.clientY - dragOrigin.current.py;
                  updateFloatPosition(panel.id, {
                    x: Math.max(0, dragOrigin.current.x + dx),
                    y: Math.max(0, dragOrigin.current.y + dy),
                  });
                },
                onPointerUp: () => {
                  if (!dragOrigin.current) return;
                  const cur = useUserWorkspaceStore
                    .getState()
                    .floats.find((f) => f.id === panel.id);
                  if (cur) snapAndCommit(cur.x, cur.y);
                  dragOrigin.current = null;
                },
                onDoubleClick: (e: React.MouseEvent) => {
                  e.stopPropagation();
                  toggleMaximizeFloat(panel.id);
                },
              }
        }
        onToggleCollapse={() => minimizeFloat(panel.id)}
        onToggleMaximize={() => toggleMaximizeFloat(panel.id)}
        onClose={() => closeFloat(panel.id)}
      />
      <div className="h-[calc(100%-2rem)] min-h-0 overflow-hidden">
        <WidgetHost
          panelId={panel.id}
          widgetId={panel.widgetId}
          title={title}
          closable={false}
          showHeader={false}
          floating
        />
      </div>
      {!panel.maximized
        ? (
            [
              "n",
              "s",
              "e",
              "w",
              "ne",
              "nw",
              "se",
              "sw",
            ] as ResizeEdge[]
          ).map((edge) => (
            <ResizeHandle
              key={edge}
              edge={edge}
              onResizeStart={onResizeStart}
            />
          ))
        : null}
    </div>
  );
}

function MinimizedTray() {
  const floats = useUserWorkspaceStore((s) => s.floats);
  const restoreFloat = useUserWorkspaceStore((s) => s.restoreFloat);
  const closeFloat = useUserWorkspaceStore((s) => s.closeFloat);
  const toggleMaximizeFloat = useUserWorkspaceStore(
    (s) => s.toggleMaximizeFloat,
  );
  const minimized = floats.filter((f) => f.minimized);
  if (minimized.length === 0) return null;

  return (
    <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-40 flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] bg-[#0a0a0c]/95 px-2 py-1.5 backdrop-blur-md">
      <span className="me-1 text-[9px] font-bold uppercase tracking-[0.1em] text-zinc-600">
        Windows
      </span>
      {minimized.map((f) => {
        const title =
          f.title ?? getWidget(f.widgetId)?.title ?? f.widgetId;
        return (
          <div
            key={f.id}
            className="inline-flex max-w-[200px] items-stretch overflow-hidden rounded-sm border border-white/[0.1] bg-white/[0.04]"
          >
            <button
              type="button"
              onClick={() => restoreFloat(f.id)}
              className="min-w-0 flex-1 truncate px-2.5 py-1.5 text-start text-[10px] font-semibold uppercase tracking-wide text-zinc-300 transition hover:bg-brand-500/10 hover:text-white"
              title="Restore"
            >
              {title}
            </button>
            <button
              type="button"
              onClick={() => {
                restoreFloat(f.id);
                toggleMaximizeFloat(f.id);
              }}
              className="border-s border-white/[0.08] px-1.5 text-[9px] text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
              title="Maximize"
            >
              □
            </button>
            <button
              type="button"
              onClick={() => closeFloat(f.id)}
              className="border-s border-white/[0.08] px-1.5 text-[9px] text-zinc-500 transition hover:bg-loss-500/20 hover:text-loss-400"
              title="Close"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default function FloatingLayer() {
  const floats = useUserWorkspaceStore((s) => s.floats);
  const hostRef = useRef<HTMLDivElement>(null);
  const [hostSize, setHostSize] = useState({ w: 1200, h: 800 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const sync = () =>
      setHostSize({ w: el.clientWidth, h: el.clientHeight });
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [floats.length]);

  if (floats.length === 0) return null;

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      {floats.map((f) => (
        <div key={f.id} className="pointer-events-auto contents">
          <FloatingWindow
            panel={f}
            hostWidth={hostSize.w}
            hostHeight={hostSize.h}
          />
        </div>
      ))}
      <MinimizedTray />
    </div>
  );
}
