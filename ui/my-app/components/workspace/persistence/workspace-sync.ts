"use client";

import { api } from "@/lib/api-client";
import type { WorkspaceRecord } from "../registry/types";
import {
  listWorkspaces,
  saveWorkspace,
  setActiveWorkspaceId,
  getActiveWorkspaceId,
} from "./workspace-db";

export type SyncStatus = "idle" | "syncing" | "ok" | "offline" | "error";

/**
 * Pull remote workspaces and merge into IndexedDB (remote wins on newer updatedAt).
 * Falls back silently when backend is unavailable.
 */
export async function pullWorkspacesFromBackend(): Promise<{
  status: SyncStatus;
  workspaces: WorkspaceRecord[];
}> {
  try {
    const res = await api.get<WorkspaceRecord[]>("/workspaces");
    if (!Array.isArray(res.data)) {
      const local = await listWorkspaces();
      return { status: "offline", workspaces: local };
    }
    const local = await listWorkspaces();
    const byId = new Map(local.map((w) => [w.id, w]));
    for (const remote of res.data) {
      const cur = byId.get(remote.id);
      if (!cur || remote.updatedAt >= cur.updatedAt) {
        await saveWorkspace({
          ...remote,
          floats: remote.floats ?? [],
        });
        byId.set(remote.id, remote);
      }
    }
    const merged = await listWorkspaces();
    return { status: "ok", workspaces: merged };
  } catch {
    const local = await listWorkspaces();
    return { status: "offline", workspaces: local };
  }
}

/** Push a single workspace to backend; ignore failures (local-first). */
export async function pushWorkspaceToBackend(
  record: WorkspaceRecord,
): Promise<SyncStatus> {
  try {
    await api.put(`/workspaces/${encodeURIComponent(record.id)}`, record);
    return "ok";
  } catch {
    return "offline";
  }
}

export async function pushActiveAndList(): Promise<SyncStatus> {
  const id = await getActiveWorkspaceId();
  const all = await listWorkspaces();
  const active = all.find((w) => w.id === id);
  if (!active) return "idle";
  return pushWorkspaceToBackend(active);
}

export async function syncOnHydrate(): Promise<{
  status: SyncStatus;
  workspaces: WorkspaceRecord[];
  activeId: string;
}> {
  const pulled = await pullWorkspacesFromBackend();
  const activeId = await getActiveWorkspaceId();
  // Ensure active still exists
  const hit = pulled.workspaces.find((w) => w.id === activeId);
  if (!hit && pulled.workspaces[0]) {
    await setActiveWorkspaceId(pulled.workspaces[0].id);
    return {
      status: pulled.status,
      workspaces: pulled.workspaces,
      activeId: pulled.workspaces[0].id,
    };
  }
  return {
    status: pulled.status,
    workspaces: pulled.workspaces,
    activeId,
  };
}
