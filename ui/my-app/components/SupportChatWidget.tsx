"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Headphones, Send, X } from "lucide-react";
import {
  createSupportTicket,
  fetchActiveSupportThread,
  fetchSupportUnread,
  replySupportTicket,
  type SupportMessage,
  type SupportTicket,
} from "@/lib/support";

type Props = {
  loggedIn: boolean;
  /** Compact toolbar button (chart header) vs floating FAB */
  variant?: "toolbar" | "fab";
};

function SupportPanel({
  loggedIn,
  onClose,
  ticket,
  setTicket,
  messages,
  setMessages,
  subject,
  setSubject,
}: {
  loggedIn: boolean;
  onClose: () => void;
  ticket: SupportTicket | null;
  setTicket: (t: SupportTicket | null) => void;
  messages: SupportMessage[];
  setMessages: React.Dispatch<React.SetStateAction<SupportMessage[]>>;
  subject: string;
  setSubject: (s: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!ticket) {
        const thread = await createSupportTicket(
          subject.trim() || "پشتیبانی",
          text,
        );
        setTicket(thread.ticket);
        setMessages(thread.messages);
      } else {
        const res = await replySupportTicket(ticket.id, text);
        setTicket(res.ticket);
        setMessages((prev) => [...prev, res.message]);
      }
      setDraft("");
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
          (err as Error).message ??
          "ارسال ناموفق بود",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center sm:items-center sm:justify-end sm:p-6"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-[#09090b]/55 backdrop-blur-[2px]"
        aria-label="بستن"
        onClick={onClose}
      />
      <div
        className="relative z-10 flex h-[min(78vh,560px)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface shadow-2xl sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="پشتیبانی زنده"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-500/15 text-accent-400">
              <Headphones size={16} />
            </span>
            <div>
              <p className="text-xs font-semibold text-foreground">
                پشتیبانی زنده
              </p>
              <p className="text-[10px] text-muted">
                {ticket ? `#${ticket.id} · ${ticket.status}` : "تیکت جدید"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted hover:bg-surface-sunken hover:text-foreground"
            aria-label="بستن"
          >
            <X size={16} />
          </button>
        </div>

        {!loggedIn ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-muted">برای چت با پشتیبانی وارد شوید.</p>
            <Link
              href="/login"
              className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
            >
              ورود
            </Link>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto scroll-thin p-3">
              {messages.length === 0 && (
                <p className="py-6 text-center text-xs text-muted">
                  پیام خود را بنویسید — تیم پشتیبانی پاسخ می‌دهد.
                </p>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.senderRole === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed ${
                      m.senderRole === "user"
                        ? "rounded-ee-md bg-brand-500/20 text-foreground"
                        : "rounded-es-md bg-surface-sunken text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p className="mt-1 text-[9px] opacity-50">
                      {new Date(m.createdAt).toLocaleTimeString("fa-IR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {m.senderRole === "admin" ? " · پشتیبانی" : ""}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>

            {ticket?.status === "CLOSED" ? (
              <p className="border-t border-border-subtle px-3 py-3 text-center text-xs text-muted">
                این تیکت بسته شده است.
              </p>
            ) : (
              <div className="border-t border-border-subtle p-2.5">
                {!ticket && (
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="موضوع"
                    className="mb-2 w-full rounded-lg border border-border-subtle bg-surface-sunken px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-brand-500/50"
                  />
                )}
                <div className="flex items-end gap-1.5">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    rows={2}
                    placeholder="پیام…"
                    className="min-h-[40px] flex-1 resize-none rounded-lg border border-border-subtle bg-surface-sunken px-2.5 py-2 text-xs text-foreground outline-none focus:border-brand-500/50"
                  />
                  <button
                    type="button"
                    disabled={busy || !draft.trim()}
                    onClick={() => void handleSend()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-[#09090b] transition hover:bg-brand-400 disabled:opacity-40"
                    aria-label="ارسال"
                  >
                    <Send size={16} />
                  </button>
                </div>
                {error && (
                  <p className="mt-1.5 text-[10px] text-loss-500">{error}</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function SupportChatWidget({
  loggedIn,
  variant = "toolbar",
}: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [unread, setUnread] = useState(0);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [subject, setSubject] = useState("پشتیبانی");

  useEffect(() => setMounted(true), []);

  const refreshUnread = useCallback(async () => {
    if (!loggedIn) {
      setUnread(0);
      return;
    }
    try {
      const { unread: n } = await fetchSupportUnread();
      setUnread(n);
    } catch {
      /* ignore */
    }
  }, [loggedIn]);

  const loadThread = useCallback(async () => {
    if (!loggedIn) return;
    try {
      const thread = await fetchActiveSupportThread();
      if (thread) {
        setTicket(thread.ticket);
        setMessages(thread.messages);
        setUnread(0);
      } else {
        setTicket(null);
        setMessages([]);
      }
    } catch {
      /* ignore */
    }
  }, [loggedIn]);

  useEffect(() => {
    void refreshUnread();
    const id = window.setInterval(() => void refreshUnread(), 15000);
    return () => window.clearInterval(id);
  }, [refreshUnread]);

  useEffect(() => {
    if (!open || !loggedIn) return;
    void loadThread();
    const id = window.setInterval(() => void loadThread(), 4000);
    return () => window.clearInterval(id);
  }, [open, loggedIn, loadThread]);

  const triggerClass =
    variant === "fab"
      ? "fixed bottom-20 end-4 z-40 flex h-12 w-12 items-center justify-center rounded-full border border-brand-500/40 bg-brand-500 text-[#09090b] shadow-lg transition hover:bg-brand-400 md:bottom-6"
      : `relative hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition md:inline-flex ${
          open
            ? "bg-accent-500/15 text-accent-400"
            : "text-muted hover:bg-surface-sunken hover:text-foreground"
        }`;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={triggerClass}
        aria-pressed={open}
        title="پشتیبانی زنده"
      >
        <Headphones size={variant === "fab" ? 20 : 14} />
        {variant === "toolbar" && (
          <span className="hidden lg:inline">Support</span>
        )}
        {unread > 0 && (
          <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-loss-500 px-1 text-[9px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {variant === "toolbar" && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-20 end-3 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-brand-500/40 bg-brand-500 text-[#09090b] shadow-lg lg:hidden"
          aria-label="پشتیبانی زنده"
        >
          <Headphones size={18} />
          {unread > 0 && (
            <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-loss-500 px-1 text-[9px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      )}

      {mounted &&
        open &&
        createPortal(
          <SupportPanel
            loggedIn={loggedIn}
            onClose={() => setOpen(false)}
            ticket={ticket}
            setTicket={setTicket}
            messages={messages}
            setMessages={setMessages}
            subject={subject}
            setSubject={setSubject}
          />,
          document.body,
        )}
    </>
  );
}
