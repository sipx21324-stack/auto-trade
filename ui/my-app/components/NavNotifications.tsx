"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import {
  useNotifications,
  type AppNotification,
  type NotificationCategory,
} from "@/lib/notifications";

function fmtWhen(ts: number, lang: string) {
  try {
    return new Date(ts).toLocaleString(
      lang === "fa" ? "fa-IR" : lang === "ar" ? "ar" : lang === "ru" ? "ru-RU" : "en-US",
      {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      },
    );
  } catch {
    return new Date(ts).toISOString().slice(0, 19).replace("T", " ");
  }
}

function categoryLabel(lang: Parameters<typeof t>[0], cat: NotificationCategory) {
  const key = `notif.cat.${cat}` as const;
  const translated = t(lang, key);
  return translated === key ? t(lang, "notif.cat.system") : translated;
}

function toneDot(n: AppNotification) {
  if (n.tone === "success") return "bg-brand-400";
  if (n.tone === "error") return "bg-loss-500";
  if (n.tone === "warning") return "bg-amber-400";
  return "bg-sky-400";
}

export default function NavNotifications() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const { items, unreadCount, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative" dir={dir}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t(lang, "notif.title")}
        title={t(lang, "notif.title")}
        className={`relative grid h-9 w-9 place-items-center rounded-lg transition ${
          open
            ? "bg-white/[0.08] text-white"
            : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        <Bell size={18} strokeWidth={1.75} />
        {unreadCount > 0 ? (
          <span className="absolute end-0.5 top-0.5 inline-grid min-w-[1rem] place-items-center rounded-full bg-[#f6465d] px-1 py-px text-[9px] font-bold leading-none text-white ring-2 ring-[#09090b]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.55rem)] z-[80] w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-white/[0.08] bg-[#1a1a1c] shadow-[0_18px_50px_-20px_rgba(0,0,0,0.75)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
            <p className="text-[15px] font-semibold text-white">
              {t(lang, "notif.title")}
            </p>
            <button
              type="button"
              onClick={markAllRead}
              disabled={unreadCount === 0}
              className="text-[12px] text-zinc-400 transition hover:text-white disabled:opacity-40"
            >
              {t(lang, "notif.markAll")}
            </button>
          </div>

          {items.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13px] text-zinc-500">
              {t(lang, "notif.empty")}
            </p>
          ) : (
            <ul className="max-h-[min(70vh,26rem)] overflow-y-auto py-1">
              {items.map((row) => {
                const body = (
                  <>
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${toneDot(row)} ${
                          row.read ? "opacity-40" : ""
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[14px] font-medium ${
                              row.read ? "text-zinc-300" : "text-white"
                            }`}
                          >
                            {row.title || categoryLabel(lang, row.category)}
                          </span>
                          {!row.read ? (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f6465d]" />
                          ) : null}
                        </div>
                        <p className="mt-1 line-clamp-2 text-[13px] text-zinc-400">
                          {row.message}
                        </p>
                        <p className="mt-1 font-mono text-[11px] tabular-nums text-zinc-500">
                          {fmtWhen(row.createdAt, lang)}
                        </p>
                      </div>
                    </div>
                  </>
                );

                const className =
                  "block px-4 py-3 transition hover:bg-white/[0.04]";

                if (row.href) {
                  return (
                    <li key={row.id}>
                      <Link
                        href={row.href}
                        role="menuitem"
                        onClick={() => {
                          markRead(row.id);
                          setOpen(false);
                        }}
                        className={className}
                      >
                        {body}
                      </Link>
                    </li>
                  );
                }

                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => markRead(row.id)}
                      className={`${className} w-full text-start`}
                    >
                      {body}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
