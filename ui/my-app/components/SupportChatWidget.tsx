"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  BadgeCheck,
  Gift,
  Headphones,
  HelpCircle,
  MessageSquareText,
  Search,
  Send,
  X,
} from "lucide-react";
import {
  createSupportTicket,
  fetchActiveSupportThread,
  fetchSupportUnread,
  replySupportTicket,
  type SupportMessage,
  type SupportTicket,
} from "@/lib/support";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type Props = {
  loggedIn: boolean;
  /** toolbar = desktop header · fab = floating · page = full-page in bottom-nav route */
  variant?: "toolbar" | "fab" | "page";
};

type PanelMode = "hub" | "chat";

function OverlayShell({
  onClose,
  children,
}: {
  onClose?: () => void;
  children: React.ReactNode;
}) {
  const { lang } = useLanguage();
  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center sm:items-center sm:justify-end sm:p-6"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-[#09090b]/55 backdrop-blur-[2px]"
        aria-label={t(lang, "support.close")}
        onClick={onClose}
      />
      {children}
    </div>
  );
}

function SupportHub({
  loggedIn,
  onClose,
  onOpenChat,
  hasTicket,
}: {
  loggedIn: boolean;
  onClose?: () => void;
  onOpenChat: () => void;
  hasTicket: boolean;
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const chips = [
    { href: "/faq", labelKey: "support.chip.faq", icon: HelpCircle },
    { href: "/bonuses", labelKey: "support.chip.rewards", icon: Gift },
    { href: "/profile#kyc", labelKey: "support.chip.kyc", icon: BadgeCheck },
    {
      href: "/wallet",
      labelKey: "support.chip.wallet",
      icon: MessageSquareText,
    },
  ] as const;

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <OverlayShell onClose={onClose}>
      <div
        dir={dir}
        className="relative z-10 flex h-[min(82vh,620px)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-white/[0.08] bg-[#1a1a1c] shadow-2xl sm:rounded-2xl"
        role="dialog"
        aria-modal
        aria-label={t(lang, "support.title")}
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 text-brand-400">
              <Headphones size={17} />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-white">
                {t(lang, "support.title")}
              </p>
              <p className="text-[11px] text-zinc-500">
                {t(lang, "support.online")}
              </p>
            </div>
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
              aria-label={t(lang, "support.close")}
            >
              <X size={16} />
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
              {t(lang, "support.important")}
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-amber-50/90">
              {t(lang, "support.importantBody")}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenChat}
            className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-3 text-start transition hover:bg-white/[0.05]"
          >
            <span>
              <span className="block text-[13px] font-medium text-white">
                {t(lang, "support.viewTickets")}
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500">
                {hasTicket
                  ? t(lang, "support.hasThread")
                  : t(lang, "support.noThread")}
              </span>
            </span>
            <MessageSquareText size={16} className="text-zinc-400" />
          </button>

          <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-3">
            <p className="text-[13px] font-medium text-white">
              {t(lang, "support.kycTitle")}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
              {t(lang, "support.kycBody")}
            </p>
            <Link
              href={loggedIn ? "/profile#kyc" : "/login?next=/profile"}
              onClick={onClose}
              className="mt-3 inline-flex rounded-lg bg-brand-500 px-3.5 py-2 text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400"
            >
              {t(lang, "support.kycCta")}
            </Link>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-zinc-400">
              <Search size={13} />
              {t(lang, "support.lookingFor")}
            </p>
            <div className="flex flex-wrap gap-2">
              {chips.map((chip) => {
                const Icon = chip.icon;
                return (
                  <Link
                    key={chip.labelKey}
                    href={chip.href}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#121214] px-3 py-1.5 text-[12px] text-zinc-300 transition hover:border-brand-500/35 hover:text-white"
                  >
                    <Icon size={12} />
                    {t(lang, chip.labelKey)}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.06] p-3">
          <button
            type="button"
            onClick={onOpenChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 py-3 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
          >
            <Headphones size={16} />
            {t(lang, "support.contactOnline")}
          </button>
        </div>
      </div>
    </OverlayShell>
  );
}

function SupportChatPanel({
  loggedIn,
  onClose,
  ticket,
  setTicket,
  messages,
  setMessages,
  subject,
  setSubject,
  embedded = false,
}: {
  loggedIn: boolean;
  onClose?: () => void;
  ticket: SupportTicket | null;
  setTicket: (t: SupportTicket | null) => void;
  messages: SupportMessage[];
  setMessages: React.Dispatch<React.SetStateAction<SupportMessage[]>>;
  subject: string;
  setSubject: (s: string) => void;
  embedded?: boolean;
}) {
  const { lang } = useLanguage();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!onClose) return;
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
          subject.trim() || t(lang, "support.defaultSubject"),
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
          t(lang, "support.sendFail"),
      );
    } finally {
      setBusy(false);
    }
  }

  const shell = (
    <div
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface"
          : "relative z-10 flex h-[min(78vh,560px)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-border-subtle bg-surface shadow-2xl sm:rounded-2xl"
      }
      role={embedded ? undefined : "dialog"}
      aria-modal={embedded ? undefined : true}
      aria-label={t(lang, "support.liveChat")}
    >
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-500/15 text-accent-400">
            <Headphones size={16} />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">
              {t(lang, "support.liveChat")}
            </p>
            <p className="text-[10px] text-muted">
              {ticket
                ? `#${ticket.id} · ${ticket.status}`
                : t(lang, "support.newTicket")}
            </p>
          </div>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted hover:bg-surface-sunken hover:text-foreground"
            aria-label={t(lang, "support.close")}
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      {!loggedIn ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm text-muted">{t(lang, "support.loginHint")}</p>
          <Link
            href="/login?next=/dashboard/support"
            className="rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
          >
            {t(lang, "nav.signin")}
          </Link>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto scroll-thin p-3">
            {messages.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">
                {t(lang, "support.emptyThread")}
              </p>
            ) : null}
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
                    {new Date(m.createdAt).toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {m.senderRole === "admin"
                      ? ` · ${t(lang, "support.agent")}`
                      : ""}
                  </p>
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {ticket?.status === "CLOSED" ? (
            <p className="border-t border-border-subtle px-3 py-3 text-center text-xs text-muted">
              {t(lang, "support.closed")}
            </p>
          ) : (
            <div className="border-t border-border-subtle p-2.5">
              {!ticket ? (
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={t(lang, "support.subject")}
                  className="mb-2 w-full rounded-lg border border-border-subtle bg-surface-sunken px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-brand-500/50"
                />
              ) : null}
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
                  placeholder={t(lang, "support.message")}
                  className="min-h-[40px] flex-1 resize-none rounded-lg border border-border-subtle bg-surface-sunken px-2.5 py-2 text-xs text-foreground outline-none focus:border-brand-500/50"
                />
                <button
                  type="button"
                  disabled={busy || !draft.trim()}
                  onClick={() => void handleSend()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-[#09090b] transition hover:bg-brand-400 disabled:opacity-40"
                  aria-label={t(lang, "support.send")}
                >
                  <Send size={16} />
                </button>
              </div>
              {error ? (
                <p className="mt-1.5 text-[10px] text-loss-500">{error}</p>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return shell;
  return <OverlayShell onClose={onClose}>{shell}</OverlayShell>;
}

export default function SupportChatWidget({
  loggedIn,
  variant = "toolbar",
}: Props) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PanelMode>(
    variant === "fab" ? "hub" : "chat",
  );
  const [unread, setUnread] = useState(0);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [subject, setSubject] = useState("");

  useEffect(() => {
    setSubject(t(lang, "support.defaultSubject"));
  }, [lang]);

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
    if (variant === "page") {
      void loadThread();
      const id = window.setInterval(() => void loadThread(), 4000);
      return () => window.clearInterval(id);
    }
    if (!open || !loggedIn) return;
    void loadThread();
    const id = window.setInterval(() => void loadThread(), 4000);
    return () => window.clearInterval(id);
  }, [open, loggedIn, loadThread, variant]);

  function closeAll() {
    setOpen(false);
    setMode(variant === "fab" ? "hub" : "chat");
  }

  if (variant === "page") {
    return (
      <SupportChatPanel
        loggedIn={loggedIn}
        embedded
        ticket={ticket}
        setTicket={setTicket}
        messages={messages}
        setMessages={setMessages}
        subject={subject}
        setSubject={setSubject}
      />
    );
  }

  const triggerClass =
    variant === "fab"
      ? "fixed bottom-6 end-4 z-[90] flex h-14 w-14 items-center justify-center rounded-full bg-brand-500 text-[#09090b] shadow-[0_12px_40px_-10px_rgba(4,172,121,0.65)] transition hover:bg-brand-400 hover:scale-[1.03] active:scale-[0.98]"
      : `relative hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition lg:inline-flex ${
          open
            ? "bg-accent-500/15 text-accent-400"
            : "text-muted hover:bg-surface-sunken hover:text-foreground"
        }`;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next && variant === "fab") setMode("hub");
            return next;
          });
        }}
        className={triggerClass}
        aria-pressed={open}
        aria-label={t(lang, "support.title")}
        title={t(lang, "support.title")}
      >
        <Headphones size={variant === "fab" ? 22 : 14} strokeWidth={1.85} />
        {variant === "toolbar" ? (
          <span className="hidden lg:inline">{t(lang, "support.short")}</span>
        ) : null}
        {unread > 0 ? (
          <span className="absolute -end-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#f6465d] px-1 text-[10px] font-bold text-white ring-2 ring-[#09090b]">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open
        ? createPortal(
            mode === "hub" && variant === "fab" ? (
              <SupportHub
                loggedIn={loggedIn}
                onClose={closeAll}
                onOpenChat={() => setMode("chat")}
                hasTicket={Boolean(ticket)}
              />
            ) : (
              <SupportChatPanel
                loggedIn={loggedIn}
                onClose={closeAll}
                ticket={ticket}
                setTicket={setTicket}
                messages={messages}
                setMessages={setMessages}
                subject={subject}
                setSubject={setSubject}
              />
            ),
            document.body,
          )
        : null}
    </>
  );
}
