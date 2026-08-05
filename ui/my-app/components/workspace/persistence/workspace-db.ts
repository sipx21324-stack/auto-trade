"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  FloatingPanel,
  LayoutNode,
  WorkspacePresetId,
  WorkspaceRecord,
} from "../registry/types";
import {
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  cloneFuturesDefaultLayout,
  clonePresetLayout,
  presetName,
} from "../presets";

interface WorkspaceDB extends DBSchema {
  workspaces: {
    key: string;
    value: WorkspaceRecord;
    indexes: { "by-updated": number };
  };
  meta: {
    key: string;
    value: { key: string; value: string };
  };
}

const DB_NAME = "celorax-workspace";
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<WorkspaceDB>> | null = null;

function getDb() {
  if (typeof indexedDB === "undefined") return null;
  if (!dbPromise) {
    dbPromise = openDB<WorkspaceDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (!db.objectStoreNames.contains("workspaces")) {
          const store = db.createObjectStore("workspaces", { keyPath: "id" });
          store.createIndex("by-updated", "updatedAt");
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
        void oldVersion;
      },
    });
  }
  return dbPromise;
}

function normalizeRecord(row: WorkspaceRecord): WorkspaceRecord {
  return {
    ...row,
    floats: Array.isArray(row.floats) ? row.floats : [],
    preset: row.preset ?? "custom",
  };
}

function defaultWorkspace(): WorkspaceRecord {
  const now = Date.now();
  return {
    id: DEFAULT_WORKSPACE_ID,
    name: DEFAULT_WORKSPACE_NAME,
    layout: cloneFuturesDefaultLayout(),
    floats: [],
    preset: "futures",
    createdAt: now,
    updatedAt: now,
  };
}

export async function listWorkspaces(): Promise<WorkspaceRecord[]> {
  const db = getDb();
  if (!db) return [defaultWorkspace()];
  const rows = await (await db).getAll("workspaces");
  if (rows.length === 0) {
    const seed = defaultWorkspace();
    await (await db).put("workspaces", seed);
    return [seed];
  }
  return rows.map(normalizeRecord).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getWorkspace(
  id: string,
): Promise<WorkspaceRecord | undefined> {
  const db = getDb();
  if (!db) {
    return id === DEFAULT_WORKSPACE_ID ? defaultWorkspace() : undefined;
  }
  const row = await (await db).get("workspaces", id);
  return row ? normalizeRecord(row) : undefined;
}

export async function saveWorkspace(
  record: WorkspaceRecord,
): Promise<WorkspaceRecord> {
  const next = normalizeRecord({ ...record, updatedAt: Date.now() });
  const db = getDb();
  if (!db) return next;
  await (await db).put("workspaces", next);
  return next;
}

export async function deleteWorkspace(id: string): Promise<void> {
  if (id === DEFAULT_WORKSPACE_ID) return;
  const db = getDb();
  if (!db) return;
  await (await db).delete("workspaces", id);
}

export async function ensureDefaultWorkspace(): Promise<WorkspaceRecord> {
  const existing = await getWorkspace(DEFAULT_WORKSPACE_ID);
  if (existing) return existing;
  return saveWorkspace(defaultWorkspace());
}

export async function resetWorkspaceLayout(
  id: string,
  layout: LayoutNode = cloneFuturesDefaultLayout(),
  floats: FloatingPanel[] = [],
): Promise<WorkspaceRecord> {
  const existing = await getWorkspace(id);
  const now = Date.now();
  const next: WorkspaceRecord = {
    id,
    name: existing?.name ?? DEFAULT_WORKSPACE_NAME,
    layout,
    floats,
    preset: existing?.preset ?? "futures",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  return saveWorkspace(next);
}

export async function createWorkspaceFromPreset(
  preset: WorkspacePresetId,
  name?: string,
): Promise<WorkspaceRecord> {
  const now = Date.now();
  const id = `ws-${preset}-${Math.random().toString(36).slice(2, 8)}`;
  const record: WorkspaceRecord = {
    id,
    name: name ?? presetName(preset),
    layout: clonePresetLayout(preset),
    floats: [],
    preset,
    createdAt: now,
    updatedAt: now,
  };
  return saveWorkspace(record);
}

export async function getActiveWorkspaceId(): Promise<string> {
  const db = getDb();
  if (!db) return DEFAULT_WORKSPACE_ID;
  const row = await (await db).get("meta", "activeWorkspaceId");
  return row?.value ?? DEFAULT_WORKSPACE_ID;
}

export async function setActiveWorkspaceId(id: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  await (await db).put("meta", { key: "activeWorkspaceId", value: id });
}
