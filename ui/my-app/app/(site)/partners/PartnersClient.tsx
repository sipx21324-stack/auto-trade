"use client";

import { FormEvent, useState } from "react";
import ContentShell from "@/components/ContentShell";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const PERKS = [
  ["partners.perk1Title", "partners.perk1Body"],
  ["partners.perk2Title", "partners.perk2Body"],
  ["partners.perk3Title", "partners.perk3Body"],
] as const;

export default function PartnersClient() {
  const { lang } = useLanguage();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim();
    const company = String(fd.get("company") ?? "").trim();
    const type = String(fd.get("type") ?? "broker");
    const message = String(fd.get("message") ?? "").trim();

    const subject = encodeURIComponent(
      `CELORAX Partner — ${type} — ${company || name}`,
    );
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\nCompany: ${company}\nType: ${type}\n\n${message}`,
    );
    setBusy(true);
    window.location.href = `mailto:partners@celorax.com?subject=${subject}&body=${body}`;
    setSent(true);
    setBusy(false);
  }

  return (
    <ContentShell
      eyebrow={`CELORAX · ${t(lang, "nav.partners")}`}
      title={t(lang, "partners.headline")}
      subtitle={t(lang, "partners.sub")}
    >
      <p className="text-[15px] leading-relaxed text-zinc-400">
        {t(lang, "partners.body")}
      </p>

      <ol className="mt-8 grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.07] sm:grid-cols-3">
        {PERKS.map(([title, body], i) => (
          <li key={title} className="bg-[#09090b] px-5 py-5">
            <span className="font-mono text-[11px] text-brand-400">0{i + 1}</span>
            <h2 className="mt-2 text-[14px] font-semibold text-white">
              {t(lang, title)}
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-500">
              {t(lang, body)}
            </p>
          </li>
        ))}
      </ol>

      <section className="mt-12 border border-white/[0.07] bg-[#0c0c0e] p-6 sm:p-8">
        <h2 className="text-[16px] font-semibold text-white">
          {t(lang, "partners.formTitle")}
        </h2>
        <p className="mt-1 text-[13px] text-zinc-500">
          {t(lang, "partners.formSub")}
        </p>

        {sent && (
          <p className="mt-4 border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[13px] text-emerald-200">
            {t(lang, "partners.formSent")}
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="block text-[11px] uppercase tracking-wider text-zinc-500 sm:col-span-1">
            {t(lang, "partners.fieldName")}
            <input
              name="name"
              required
              className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
            />
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-zinc-500">
            {t(lang, "partners.fieldEmail")}
            <input
              name="email"
              type="email"
              required
              className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
            />
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-zinc-500">
            {t(lang, "partners.fieldCompany")}
            <input
              name="company"
              className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
            />
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-zinc-500">
            {t(lang, "partners.fieldType")}
            <select
              name="type"
              className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
              defaultValue="broker"
            >
              <option value="broker">{t(lang, "partners.typeBroker")}</option>
              <option value="partner">{t(lang, "partners.typePartner")}</option>
              <option value="liquidity">{t(lang, "partners.typeLiquidity")}</option>
              <option value="affiliate">{t(lang, "partners.typeAffiliate")}</option>
            </select>
          </label>
          <label className="block text-[11px] uppercase tracking-wider text-zinc-500 sm:col-span-2">
            {t(lang, "partners.fieldMessage")}
            <textarea
              name="message"
              rows={4}
              required
              className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="bg-brand-500 px-5 py-2.5 text-[13px] font-semibold text-black transition hover:bg-brand-400 disabled:opacity-50"
            >
              {t(lang, "partners.submit")}
            </button>
          </div>
        </form>
      </section>
    </ContentShell>
  );
}
