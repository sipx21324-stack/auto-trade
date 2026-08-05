"use client";

import { create } from "zustand";
import type {
  DockEdge,
  FloatingPanel,
  LayoutNode,
  LayoutSnapshot,
  WorkspacePresetId,
  WorkspaceRecord,
} from "@/components/workspace/registry/types";
import {
  addPanelToRoot,
  cloneSnapshot,
  closeFloat,
  collectWidgetIds,
  createPanelInstance,
  dockFloatingPanel,
  dockPanel as dockPanelOp,
  floatPanelFromTree,
  removePanel,
  reorderTabs,
  setTabsActive,
  updateFloat,
  updateSplitSizes,
} from "@/components/workspace/engine/layout-ops";
import {
  createWorkspaceFromPreset,
  deleteWorkspace as deleteWorkspaceDb,
  ensureDefaultWorkspace,
  getActiveWorkspaceId,
  listWorkspaces,
  resetWorkspaceLayout,
  saveWorkspace,
  setActiveWorkspaceId,
} from "@/components/workspace/persistence/workspace-db";
import {
  pushWorkspaceToBackend,
  syncOnHydrate,
  type SyncStatus,
} from "@/components/workspace/persistence/workspace-sync";
import {
  DEFAULT_WORKSPACE_ID,
  cloneFuturesDefaultLayout,
  clonePresetLayout,
} from "@/components/workspace/presets";

const HISTORY_LIMIT = 40;

type UserWorkspaceState = {
  hydrated: boolean;
  workspaces: WorkspaceRecord[];
  activeWorkspaceId: string;
  layout: LayoutNode;
  floats: FloatingPanel[];
  /** Docked panels collapsed to title bar only */
  collapsedPanelIds: string[];
  /** Last interacted docked/floating panel — keyboard shortcuts target this */
  focusedPanelId: string | null;
  dirty: boolean;
  past: LayoutSnapshot[];
  future: LayoutSnapshot[];
  syncStatus: SyncStatus;
  hydrate: () => Promise<void>;
  setLayout: (layout: LayoutNode) => void;
  updateSplitSizes: (splitId: string, sizes: number[]) => void;
  setTabsActive: (tabsId: string, activeId: string) => void;
  reorderTabs: (tabsId: string, activeId: string, overId: string) => void;
  closePanel: (panelId: string) => void;
  addWidget: (widgetId: string, edge?: DockEdge) => void;
  dockPanel: (panelId: string, targetId: string, edge: DockEdge) => void;
  floatPanel: (panelId: string, position?: { x: number; y: number }) => void;
  updateFloatPosition: (
    id: string,
    patch: Partial<FloatingPanel>,
  ) => void;
  closeFloat: (id: string) => void;
  dockFloat: (floatId: string, targetId: string, edge: DockEdge) => void;
  togglePanelCollapse: (panelId: string) => void;
  setFocusedPanelId: (panelId: string | null) => void;
  maximizeDockedPanel: (panelId: string) => void;
  minimizeFloat: (id: string) => void;
  restoreFloat: (id: string) => void;
  toggleMaximizeFloat: (id: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  save: () => Promise<void>;
  reset: () => Promise<void>;
  rename: (name: string) => void;
  switchWorkspace: (id: string) => Promise<void>;
  createWorkspace: (preset: WorkspacePresetId, name?: string) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
  duplicateWorkspace: () => Promise<void>;
  openWidgetIds: () => string[];
};

function snapshotOf(s: {
  layout: LayoutNode;
  floats: FloatingPanel[];
}): LayoutSnapshot {
  return cloneSnapshot({ layout: s.layout, floats: s.floats });
}

function withHistory(
  set: (
    partial:
      | Partial<UserWorkspaceState>
      | ((s: UserWorkspaceState) => Partial<UserWorkspaceState>),
  ) => void,
  get: () => UserWorkspaceState,
  mutator: (s: UserWorkspaceState) => Partial<UserWorkspaceState>,
) {
  const cur = get();
  const past = [...cur.past, snapshotOf(cur)].slice(-HISTORY_LIMIT);
  const patch = mutator(cur);
  set({
    ...patch,
    past,
    future: [],
    dirty: true,
  });
}

export const useUserWorkspaceStore = create<UserWorkspaceState>((set, get) => ({
  hydrated: false,
  workspaces: [],
  activeWorkspaceId: DEFAULT_WORKSPACE_ID,
  layout: cloneFuturesDefaultLayout(),
  floats: [],
  collapsedPanelIds: [],
  focusedPanelId: null,
  dirty: false,
  past: [],
  future: [],
  syncStatus: "idle",

  hydrate: async () => {
    set({ syncStatus: "syncing" });
    await ensureDefaultWorkspace();
    const synced = await syncOnHydrate();
    const activeId =
      synced.activeId || (await getActiveWorkspaceId()) || DEFAULT_WORKSPACE_ID;
    const workspaces =
      synced.workspaces.length > 0
        ? synced.workspaces
        : await listWorkspaces();
    const active =
      workspaces.find((w) => w.id === activeId) ?? workspaces[0]!;
    set({
      hydrated: true,
      workspaces,
      activeWorkspaceId: active.id,
      layout: active.layout,
      floats: active.floats ?? [],
      collapsedPanelIds: [],
      dirty: false,
      past: [],
      future: [],
      syncStatus: synced.status,
    });
  },

  setLayout: (layout) =>
    withHistory(set, get, () => ({ layout })),

  updateSplitSizes: (splitId, sizes) => {
    // Resize shouldn't flood undo — apply without history stack push every frame
    set((s) => ({
      layout: updateSplitSizes(s.layout, splitId, sizes),
      dirty: true,
    }));
  },

  setTabsActive: (tabsId, activeId) => {
    set((s) => ({
      layout: setTabsActive(s.layout, tabsId, activeId),
    }));
  },

  reorderTabs: (tabsId, activeId, overId) =>
    withHistory(set, get, (s) => ({
      layout: reorderTabs(s.layout, tabsId, activeId, overId),
    })),

  closePanel: (panelId) =>
    withHistory(set, get, (s) => {
      const inFloat = s.floats.some((f) => f.id === panelId);
      if (inFloat) {
        return { floats: closeFloat(s.floats, panelId) };
      }
      const next = removePanel(s.layout, panelId);
      return { layout: next ?? cloneFuturesDefaultLayout() };
    }),

  addWidget: (widgetId, edge = "right") =>
    withHistory(set, get, (s) => {
      const panel = createPanelInstance(widgetId);
      if (edge === "float") {
        return {
          floats: [
            ...s.floats,
            {
              id: panel.id,
              widgetId,
              closable: true,
              x: 100 + s.floats.length * 24,
              y: 100 + s.floats.length * 24,
              width: 380,
              height: 420,
              zIndex: 40 + s.floats.length,
            },
          ],
        };
      }
      return { layout: addPanelToRoot(s.layout, panel, edge) };
    }),

  dockPanel: (panelId, targetId, edge) =>
    withHistory(set, get, (s) => {
      if (edge === "float") {
        return floatPanelFromTree(
          { layout: s.layout, floats: s.floats },
          panelId,
        );
      }
      // Floating source?
      if (s.floats.some((f) => f.id === panelId)) {
        return dockFloatingPanel(
          { layout: s.layout, floats: s.floats },
          panelId,
          targetId,
          edge,
        );
      }
      return {
        layout: dockPanelOp(s.layout, panelId, targetId, edge),
      };
    }),

  floatPanel: (panelId, position) =>
    withHistory(set, get, (s) =>
      floatPanelFromTree(
        { layout: s.layout, floats: s.floats },
        panelId,
        position,
      ),
    ),

  updateFloatPosition: (id, patch) => {
    set((s) => ({
      floats: updateFloat(s.floats, id, patch),
      dirty: true,
    }));
  },

  closeFloat: (id) =>
    withHistory(set, get, (s) => ({
      floats: closeFloat(s.floats, id),
    })),

  dockFloat: (floatId, targetId, edge) =>
    withHistory(set, get, (s) =>
      dockFloatingPanel(
        { layout: s.layout, floats: s.floats },
        floatId,
        targetId,
        edge,
      ),
    ),

  togglePanelCollapse: (panelId) => {
    set((s) => {
      const has = s.collapsedPanelIds.includes(panelId);
      return {
        collapsedPanelIds: has
          ? s.collapsedPanelIds.filter((id) => id !== panelId)
          : [...s.collapsedPanelIds, panelId],
        dirty: true,
      };
    });
  },

  setFocusedPanelId: (panelId) => {
    set({ focusedPanelId: panelId });
  },

  maximizeDockedPanel: (panelId) =>
    withHistory(set, get, (s) => {
      // Detach + maximize as floating fullscreen
      const next = floatPanelFromTree(
        { layout: s.layout, floats: s.floats },
        panelId,
        { x: 12, y: 12 },
      );
      return {
        layout: next.layout,
        floats: next.floats.map((f) =>
          f.id === panelId
            ? {
                ...f,
                maximized: true,
                minimized: false,
                restore: {
                  x: f.x,
                  y: f.y,
                  width: f.width,
                  height: f.height,
                },
              }
            : f,
        ),
        collapsedPanelIds: s.collapsedPanelIds.filter((id) => id !== panelId),
      };
    }),

  minimizeFloat: (id) => {
    set((s) => ({
      floats: updateFloat(s.floats, id, {
        minimized: true,
        maximized: false,
      }),
      dirty: true,
    }));
  },

  restoreFloat: (id) => {
    set((s) => ({
      floats: s.floats.map((f) => {
        if (f.id !== id) return f;
        if (f.maximized && f.restore) {
          return {
            ...f,
            minimized: false,
            maximized: false,
            x: f.restore.x,
            y: f.restore.y,
            width: f.restore.width,
            height: f.restore.height,
            restore: undefined,
          };
        }
        return { ...f, minimized: false, maximized: false };
      }),
      dirty: true,
    }));
  },

  toggleMaximizeFloat: (id) => {
    set((s) => ({
      floats: s.floats.map((f) => {
        if (f.id !== id) return f;
        if (f.maximized) {
          const r = f.restore;
          return {
            ...f,
            maximized: false,
            minimized: false,
            x: r?.x ?? f.x,
            y: r?.y ?? f.y,
            width: r?.width ?? f.width,
            height: r?.height ?? f.height,
            restore: undefined,
          };
        }
        return {
          ...f,
          maximized: true,
          minimized: false,
          restore: {
            x: f.x,
            y: f.y,
            width: f.width,
            height: f.height,
          },
        };
      }),
      dirty: true,
    }));
  },

  undo: () => {
    const { past, layout, floats, future } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1]!;
    set({
      layout: prev.layout,
      floats: prev.floats,
      past: past.slice(0, -1),
      future: [{ layout, floats }, ...future].slice(0, HISTORY_LIMIT),
      dirty: true,
    });
  },

  redo: () => {
    const { past, layout, floats, future } = get();
    if (future.length === 0) return;
    const next = future[0]!;
    set({
      layout: next.layout,
      floats: next.floats,
      past: [...past, { layout, floats }].slice(-HISTORY_LIMIT),
      future: future.slice(1),
      dirty: true,
    });
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,

  save: async () => {
    const { activeWorkspaceId, layout, floats, workspaces } = get();
    const existing = workspaces.find((w) => w.id === activeWorkspaceId);
    const now = Date.now();
    const record: WorkspaceRecord = {
      id: activeWorkspaceId,
      name: existing?.name ?? "Futures",
      layout,
      floats,
      preset: existing?.preset ?? "custom",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const saved = await saveWorkspace(record);
    await setActiveWorkspaceId(saved.id);
    const syncStatus = await pushWorkspaceToBackend(saved);
    const nextList = await listWorkspaces();
    set({
      workspaces: nextList,
      dirty: false,
      layout: saved.layout,
      floats: saved.floats,
      syncStatus,
    });
  },

  reset: async () => {
    const { activeWorkspaceId, workspaces } = get();
    const existing = workspaces.find((w) => w.id === activeWorkspaceId);
    const layout = clonePresetLayout(existing?.preset ?? "futures");
    const saved = await resetWorkspaceLayout(activeWorkspaceId, layout, []);
    const nextList = await listWorkspaces();
    set({
      workspaces: nextList,
      layout: saved.layout,
      floats: [],
      dirty: false,
      past: [],
      future: [],
    });
  },

  rename: (name) => {
    set((s) => ({
      workspaces: s.workspaces.map((w) =>
        w.id === s.activeWorkspaceId ? { ...w, name } : w,
      ),
      dirty: true,
    }));
  },

  switchWorkspace: async (id) => {
    const { dirty, activeWorkspaceId, layout, floats, workspaces } = get();
    if (dirty) {
      const existing = workspaces.find((w) => w.id === activeWorkspaceId);
      if (existing) {
        await saveWorkspace({
          ...existing,
          layout,
          floats,
          updatedAt: Date.now(),
        });
      }
    }
    await setActiveWorkspaceId(id);
    const list = await listWorkspaces();
    const active = list.find((w) => w.id === id) ?? list[0]!;
    set({
      workspaces: list,
      activeWorkspaceId: active.id,
      layout: active.layout,
      floats: active.floats ?? [],
      dirty: false,
      past: [],
      future: [],
    });
  },

  createWorkspace: async (preset, name) => {
    const created = await createWorkspaceFromPreset(preset, name);
    await setActiveWorkspaceId(created.id);
    void pushWorkspaceToBackend(created);
    const list = await listWorkspaces();
    set({
      workspaces: list,
      activeWorkspaceId: created.id,
      layout: created.layout,
      floats: [],
      dirty: false,
      past: [],
      future: [],
    });
  },

  deleteWorkspace: async (id) => {
    if (id === DEFAULT_WORKSPACE_ID) return;
    await deleteWorkspaceDb(id);
    try {
      const { api } = await import("@/lib/api-client");
      await api.delete(`/workspaces/${encodeURIComponent(id)}`);
    } catch {
      /* offline ok */
    }
    const list = await listWorkspaces();
    const active = list[0]!;
    await setActiveWorkspaceId(active.id);
    set({
      workspaces: list,
      activeWorkspaceId: active.id,
      layout: active.layout,
      floats: active.floats ?? [],
      dirty: false,
      past: [],
      future: [],
    });
  },

  duplicateWorkspace: async () => {
    const { layout, floats, workspaces, activeWorkspaceId } = get();
    const existing = workspaces.find((w) => w.id === activeWorkspaceId);
    const now = Date.now();
    const copy: WorkspaceRecord = {
      id: `ws-copy-${Math.random().toString(36).slice(2, 8)}`,
      name: `${existing?.name ?? "Workspace"} Copy`,
      layout: structuredClone(layout),
      floats: structuredClone(floats),
      preset: "custom",
      createdAt: now,
      updatedAt: now,
    };
    await saveWorkspace(copy);
    void pushWorkspaceToBackend(copy);
    await setActiveWorkspaceId(copy.id);
    const list = await listWorkspaces();
    set({
      workspaces: list,
      activeWorkspaceId: copy.id,
      layout: copy.layout,
      floats: copy.floats,
      dirty: false,
      past: [],
      future: [],
    });
  },

  openWidgetIds: () => collectWidgetIds(get().layout, get().floats),
}));
