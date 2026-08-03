"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { api } from "@/lib/api-client";

type CopyRequest = {
  id: number;
  displayName: string | null;
  status: "pending" | "approved" | "rejected";
  accountId: number | null;
  createdAt: string;
};

const STEPS = [
  ["copy.step1Title", "copy.step1Body"],
  ["copy.step2Title", "copy.step2Body"],
  ["copy.step3Title", "copy.step3Body"],
] as const;

function statusLabel(
  lang: Parameters<typeof t>[0],
  status: CopyRequest["status"],
) {
  if (status === "pending") return t(lang, "copy.reqPending");
  if (status === "approved") return t(lang, "copy.reqApproved");
  return t(lang, "copy.reqRejected");
}

export default function BecomeLeadClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [mine, setMine] = useState<CopyRequest[]>([]);
  const [authed, setAuthed] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    try {
      const res = await api.get<CopyRequest[]>("/copy-trade/mine");
      setAuthed(true);
      if (Array.isArray(res.data)) setMine(res.data);
    } catch {
      setAuthed(false);
      setMine([]);
    }
  }, []);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  async function onRequest() {
    setErr(null);
    setOk(null);
    setBusy(true);
    try {
      await api.post("/copy-trade/request", {
        displayName: displayName.trim() || undefined,
      });
      setOk(t(lang, "copy.reqOk"));
      setDisplayName("");
      await loadMine();
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      )?.response?.data?.message;
      setErr(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "copy.reqFail"),
      );
    } finally {
      setBusy(false);
    }
  }

  const pending = mine.find((r) => r.status === "pending");
  const approved = mine.find((r) => r.status === "approved");

  return (
    <div className="relative w-full bg-[#09090b] text-zinc-200" dir={dir}>
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgba(59,130,246,0.14),transparent_55%)]" />
        </div>
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-10 pt-10 sm:px-8 sm:pt-12 lg:px-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
            {t(lang, "copy.reqTag")}
          </p>
          <h1 className="mt-3 max-w-2xl font-[family-name:var(--font-display)] text-[clamp(1.6rem,4vw,2.4rem)] font-semibold tracking-tight text-white">
            {t(lang, "nav.copyBeLead")}
          </h1>
          <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-zinc-400">
            {t(lang, "copy.reqBody")}
          </p>
          <Link
            href="/copy-trade"
            className="mt-5 inline-flex text-[13px] font-semibold text-brand-400 hover:text-brand-300"
          >
            {t(lang, "copy.backBoard")}
          </Link>
        </div>
      </section>

      <section className="border-b border-white/[0.06]">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-8 lg:px-10">
          {!authed ? (
            <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-6">
              <p className="text-[14px] text-zinc-400">{t(lang, "copy.reqLogin")}</p>
              <Link
                href="/login?next=/copy-trade/become"
                className="mt-4 inline-flex rounded-lg bg-brand-500 px-5 py-2.5 text-[13px] font-semibold text-[#09090b] hover:bg-brand-400"
              >
                {t(lang, "nav.signin")}
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="rounded-lg border border-white/[0.08] bg-[#0c0c0e] p-5 sm:p-6">
                {approved ? (
                  <div>
                    <p className="text-[13px] text-brand-400">
                      {t(lang, "copy.reqHasAccount")}
                    </p>
                    <p className="mt-2 font-mono text-[14px] text-zinc-300">
                      {t(lang, "copy.reqAccountId")} #{approved.accountId}
                      {approved.displayName ? ` · ${approved.displayName}` : ""}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-3">
                      <Link
                        href={`/futures?accountId=${approved.accountId}`}
                        className="inline-flex rounded-lg bg-brand-500 px-5 py-2.5 text-[13px] font-semibold text-[#09090b] hover:bg-brand-400"
                      >
                        {t(lang, "copy.reqOpenDesk")}
                      </Link>
                      {approved.accountId != null && (
                        <Link
                          href={`/copy-trade/trader/${approved.accountId}`}
                          className="inline-flex rounded-lg border border-white/14 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-white/[0.04]"
                        >
                          {t(lang, "copy.viewProfile")}
                        </Link>
                      )}
                    </div>
                  </div>
                ) : pending ? (
                  <div>
                    <p className="text-[13px] text-amber-300">
                      {t(lang, "copy.reqPendingHint")}
                    </p>
                    <p className="mt-2 font-mono text-[14px] text-zinc-300">
                      #{pending.id}
                      {pending.displayName ? ` · ${pending.displayName}` : ""} ·{" "}
                      {statusLabel(lang, pending.status)}
                    </p>
                  </div>
                ) : (
                  <>
                    <label className="block">
                      <span className="text-[11px] uppercase tracking-wide text-zinc-500">
                        {t(lang, "copy.reqDisplayName")}
                      </span>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        maxLength={80}
                        placeholder={t(lang, "copy.reqDisplayPlaceholder")}
                        className="mt-1.5 h-10 w-full rounded-md border border-white/[0.1] bg-[#09090b] px-3 text-[14px] text-white outline-none placeholder:text-zinc-600 focus:border-brand-500/40"
                      />
                    </label>
                    <p className="mt-3 text-[12px] leading-relaxed text-zinc-500">
                      {t(lang, "copy.reqNote")}
                    </p>
                    {err && (
                      <p className="mt-3 text-[12px] text-loss-500" role="alert">
                        {err}
                      </p>
                    )}
                    {ok && (
                      <p className="mt-3 text-[12px] text-brand-400" role="status">
                        {ok}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRequest()}
                      className="mt-5 h-11 w-full rounded-lg bg-brand-500 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-40"
                    >
                      {busy
                        ? t(lang, "copy.reqSubmitting")
                        : t(lang, "copy.reqSubmit")}
                    </button>
                  </>
                )}
              </div>

              <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  {t(lang, "copy.reqMyStatus")}
                </p>
                {mine.length === 0 ? (
                  <p className="mt-4 text-[13px] text-zinc-500">
                    {t(lang, "copy.reqEmpty")}
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {mine.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-3 last:border-0"
                      >
                        <div>
                          <p className="text-[13px] text-zinc-200">
                            {r.displayName?.trim() ||
                              t(lang, "copy.reqDefaultName")}
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            #{r.id}
                            {r.accountId != null
                              ? ` · real #${r.accountId}`
                              : ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-sm px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            r.status === "approved"
                              ? "bg-brand-500/15 text-brand-400"
                              : r.status === "pending"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-loss-500/15 text-loss-500"
                          }`}
                        >
                          {statusLabel(lang, r.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      <section>
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-8 lg:px-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
            {t(lang, "copy.howTag")}
          </p>
          <h2 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(1.4rem,3vw,2rem)] font-semibold text-white">
            {t(lang, "copy.howTitle")}
          </h2>
          <ol className="mt-10 grid gap-0 border-t border-white/[0.06] sm:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li
                key={title}
                className="border-b border-white/[0.06] py-8 sm:border-b-0 sm:border-e sm:px-6 sm:py-10 sm:first:ps-0 sm:last:border-e-0 sm:last:pe-0"
              >
                <span className="font-mono text-[11px] tabular-nums text-brand-400/80">
                  0{i + 1}
                </span>
                <h3 className="mt-3 text-lg font-semibold text-white">
                  {t(lang, title)}
                </h3>
                <p className="mt-3 text-[14px] leading-relaxed text-zinc-400">
                  {t(lang, body)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
