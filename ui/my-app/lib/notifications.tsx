"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type NotificationTone = "success" | "error" | "info" | "warning";

export type NotificationCategory =
  | "system"
  | "funding"
  | "trading"
  | "rewards"
  | "news";

export type AppNotification = {
  id: string;
  title: string;
  message: string;
  href?: string;
  tone: NotificationTone;
  category: NotificationCategory;
  createdAt: number;
  read: boolean;
};

type PushInput = {
  title: string;
  message: string;
  href?: string;
  tone?: NotificationTone;
  category?: NotificationCategory;
};

type NotificationsContextValue = {
  items: AppNotification[];
  unreadCount: number;
  push: (input: PushInput) => AppNotification;
  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clear: () => void;
};

const STORAGE_KEY = "celorax.notifications.v1";
const MAX_ITEMS = 80;

const NotificationsContext =
  createContext<NotificationsContextValue | null>(null);

function loadItems(): AppNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is AppNotification => {
        return (
          !!x &&
          typeof x === "object" &&
          typeof (x as AppNotification).id === "string" &&
          typeof (x as AppNotification).message === "string"
        );
      })
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function saveItems(items: AppNotification[]) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_ITEMS)),
    );
  } catch {
    /* quota */
  }
}

function uid() {
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setItems(loadItems());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveItems(items);
  }, [items, hydrated]);

  const push = useCallback((input: PushInput) => {
    const next: AppNotification = {
      id: uid(),
      title: input.title.trim() || "Notification",
      message: input.message.trim(),
      href: input.href,
      tone: input.tone ?? "info",
      category: input.category ?? "system",
      createdAt: Date.now(),
      read: false,
    };
    setItems((prev) => [next, ...prev].slice(0, MAX_ITEMS));
    return next;
  }, []);

  const markRead = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
    );
  }, []);

  const markAllRead = useCallback(() => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const remove = useCallback((id: string) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const unreadCount = useMemo(
    () => items.reduce((sum, n) => sum + (n.read ? 0 : 1), 0),
    [items],
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      items,
      unreadCount: hydrated ? unreadCount : 0,
      push,
      markRead,
      markAllRead,
      remove,
      clear,
    }),
    [
      items,
      unreadCount,
      hydrated,
      push,
      markRead,
      markAllRead,
      remove,
      clear,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return ctx;
}
