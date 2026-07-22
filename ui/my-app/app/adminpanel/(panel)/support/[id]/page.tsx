"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import {
  fetchSupportTicket,
  replySupportTicket,
  setSupportTicketStatus,
  type SupportMessage,
  type SupportTicket,
  type SupportTicketStatus,
} from "@/lib/support";

export default function AdminSupportThreadPage() {
  const params = useParams();
  const id = Number(params?.id);
  const [ticket, setTicket] = useState<SupportTicket | null>(null);
  const [user, setUser] = useState<{
    id: number;
    name: string;
    email: string;
  } | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(id)) return;
    try {
      const thread = await fetchSupportTicket(id);
      setTicket(thread.ticket);
      setMessages(thread.messages);
      setUser(thread.user);
      setError(null);
    } catch (err) {
      setError((err as Error).message ?? "Failed to load thread");
    }
  }, [id]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || !ticket || busy) return;
    setBusy(true);
    try {
      const res = await replySupportTicket(ticket.id, text);
      setTicket(res.ticket);
      setMessages((prev) => [...prev, res.message]);
      setDraft("");
    } catch (err) {
      setError((err as Error).message ?? "Send failed");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(status: SupportTicketStatus) {
    if (!ticket) return;
    try {
      const updated = await setSupportTicketStatus(ticket.id, status);
      setTicket(updated);
    } catch (err) {
      setError((err as Error).message ?? "Status update failed");
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-8">
      <Link
        href="/adminpanel/support"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200"
      >
        <ArrowLeft size={14} />
        All tickets
      </Link>

      {error && (
        <p className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      {!ticket ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-white/[.08] pb-4">
            <div>
              <h1 className="text-xl font-bold text-zinc-50">
                #{ticket.id} · {ticket.subject}
              </h1>
              <p className="mt-1 text-sm text-zinc-400">
                {user?.name ?? `User #${ticket.userId}`}
                {user?.email ? ` · ${user.email}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(["OPEN", "PENDING", "CLOSED"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void changeStatus(s)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    ticket.status === s
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-white/[.04] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </header>

          <div className="min-h-[320px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-white/[.08] bg-white/[.02] p-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.senderRole === "admin" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                    m.senderRole === "admin"
                      ? "rounded-ee-md bg-amber-500/20 text-zinc-50"
                      : "rounded-es-md bg-white/[.06] text-zinc-200"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className="mt-1 text-[10px] text-zinc-500">
                    {m.senderRole === "admin" ? "Admin" : "User"} ·{" "}
                    {new Date(m.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {ticket.status === "CLOSED" ? (
            <p className="mt-3 text-center text-sm text-zinc-500">
              Ticket closed. Re-open to reply.
            </p>
          ) : (
            <div className="mt-3 flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={3}
                placeholder="Reply as support…"
                className="flex-1 resize-none rounded-xl border border-white/[.1] bg-white/[.04] px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500/40"
              />
              <button
                type="button"
                disabled={busy || !draft.trim()}
                onClick={() => void send()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 transition hover:bg-amber-400 disabled:opacity-40"
                aria-label="Send"
              >
                <Send size={18} />
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
