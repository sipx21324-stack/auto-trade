"use client";

import { useState } from "react";
import {
  Cloud,
  CloudOff,
  Copy,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { useUserWorkspaceStore } from "@/stores/userWorkspaceStore";
import { PRESET_META } from "../presets";
import type { WorkspacePresetId } from "../registry/types";
import { DEFAULT_WORKSPACE_ID } from "../presets/futuresDefaultLayout";
import AddWidgetMenu from "./AddWidgetMenu";

export default function WorkspaceToolbar() {
  const workspaces = useUserWorkspaceStore((s) => s.workspaces);
  const activeId = useUserWorkspaceStore((s) => s.activeWorkspaceId);
  const name =
    workspaces.find((w) => w.id === activeId)?.name ?? "Futures";
  const dirty = useUserWorkspaceStore((s) => s.dirty);
  const syncStatus = useUserWorkspaceStore((s) => s.syncStatus);
  const save = useUserWorkspaceStore((s) => s.save);
  const reset = useUserWorkspaceStore((s) => s.reset);
  const undo = useUserWorkspaceStore((s) => s.undo);
  const redo = useUserWorkspaceStore((s) => s.redo);
  const pastLen = useUserWorkspaceStore((s) => s.past.length);
  const futureLen = useUserWorkspaceStore((s) => s.future.length);
  const switchWorkspace = useUserWorkspaceStore((s) => s.switchWorkspace);
  const createWorkspace = useUserWorkspaceStore((s) => s.createWorkspace);
  const deleteWorkspace = useUserWorkspaceStore((s) => s.deleteWorkspace);
  const duplicateWorkspace = useUserWorkspaceStore((s) => s.duplicateWorkspace);
  const rename = useUserWorkspaceStore((s) => s.rename);

  const [menuOpen, setMenuOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0a0a0c] px-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
          Workspace
        </span>
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((v) => !v);
              setNewOpen(false);
            }}
            className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-sm bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <span className="truncate">{name}</span>
            {dirty ? (
              <span className="text-[9px] text-amber-400/90">•</span>
            ) : null}
          </button>
          {menuOpen ? (
            <>
              <button
                type="button"
                className="fixed inset-0 z-40 cursor-default"
                aria-label="Close"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute start-0 top-full z-50 mt-1 min-w-[220px] overflow-hidden rounded-md border border-white/[0.1] bg-[#121214] py-1 shadow-xl">
                {workspaces.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      void switchWorkspace(w.id);
                      setMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 text-start text-[11px] transition hover:bg-white/[0.05] ${
                      w.id === activeId ? "text-brand-400" : "text-zinc-300"
                    }`}
                  >
                    <span className="truncate">{w.name}</span>
                    {w.preset ? (
                      <span className="ms-2 text-[9px] uppercase text-zinc-600">
                        {w.preset}
                      </span>
                    ) : null}
                  </button>
                ))}
                <div className="my-1 border-t border-white/[0.06]" />
                <button
                  type="button"
                  onClick={() => {
                    const next = window.prompt("Rename workspace", name);
                    if (next?.trim()) rename(next.trim());
                    setMenuOpen(false);
                  }}
                  className="flex w-full px-3 py-2 text-start text-[11px] text-zinc-400 hover:bg-white/[0.05]"
                >
                  Rename…
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void duplicateWorkspace();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-start text-[11px] text-zinc-400 hover:bg-white/[0.05]"
                >
                  <Copy className="h-3 w-3" /> Duplicate
                </button>
                {activeId !== DEFAULT_WORKSPACE_ID ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("Delete this workspace?")) {
                        void deleteWorkspace(activeId);
                      }
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-start text-[11px] text-loss-500 hover:bg-white/[0.05]"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNewOpen((v) => !v);
              setMenuOpen(false);
            }}
            className="inline-flex h-7 items-center gap-1 rounded-sm border border-white/[0.08] bg-white/[0.03] px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400 transition hover:text-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
          {newOpen ? (
            <>
              <button
                type="button"
                className="fixed inset-0 z-40 cursor-default"
                aria-label="Close"
                onClick={() => setNewOpen(false)}
              />
              <div className="absolute start-0 top-full z-50 mt-1 min-w-[240px] overflow-hidden rounded-md border border-white/[0.1] bg-[#121214] py-1 shadow-xl">
                {PRESET_META.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      void createWorkspace(p.id as WorkspacePresetId);
                      setNewOpen(false);
                    }}
                    className="flex w-full flex-col px-3 py-2 text-start transition hover:bg-white/[0.05]"
                  >
                    <span className="text-[11px] font-medium text-zinc-200">
                      {p.name}
                    </span>
                    <span className="text-[10px] text-zinc-600">
                      {p.description}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>

        <span
          className="hidden items-center gap-1 text-[9px] uppercase tracking-wide text-zinc-600 sm:inline-flex"
          title={`Sync: ${syncStatus}`}
        >
          {syncStatus === "ok" || syncStatus === "syncing" ? (
            <Cloud className="h-3 w-3 text-brand-400/80" />
          ) : (
            <CloudOff className="h-3 w-3 text-zinc-600" />
          )}
          {dirty
            ? "Saving…"
            : syncStatus === "syncing"
              ? "Syncing"
              : syncStatus === "ok"
                ? "Saved"
                : syncStatus}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <span
          className="me-1 hidden text-[9px] text-zinc-600 lg:inline"
          title="Ctrl/Cmd+S save · Ctrl/Cmd+Z undo · Ctrl/Cmd+Alt+F float · Ctrl/Cmd+Alt+W close"
        >
          ⌘S · ⌘Z · ⌥⌘F
        </span>
        <button
          type="button"
          onClick={undo}
          disabled={pastLen === 0}
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-white/[0.08] text-zinc-400 transition hover:text-zinc-200 disabled:opacity-30"
          title="Undo (Ctrl/Cmd+Z)"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={futureLen === 0}
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-white/[0.08] text-zinc-400 transition hover:text-zinc-200 disabled:opacity-30"
          title="Redo (Ctrl/Cmd+Shift+Z)"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
        <AddWidgetMenu />
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty}
          className="inline-flex h-7 items-center gap-1 rounded-sm border border-brand-500/30 bg-brand-500/10 px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-brand-400 transition hover:bg-brand-500/20 disabled:cursor-not-allowed disabled:opacity-35"
          title="Save now (Ctrl/Cmd+S) — also autosaves"
        >
          <Save className="h-3.5 w-3.5" />
          Save
        </button>
        <button
          type="button"
          onClick={() => void reset()}
          className="inline-flex h-7 items-center gap-1 rounded-sm border border-white/[0.08] bg-white/[0.03] px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400 transition hover:border-white/[0.14] hover:text-zinc-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>
    </div>
  );
}
