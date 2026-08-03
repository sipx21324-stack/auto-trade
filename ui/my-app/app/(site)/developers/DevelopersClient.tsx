"use client";

import Link from "next/link";
import ContentShell from "@/components/ContentShell";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const ENDPOINTS = [
  { method: "GET", path: "/auth/profile", descKey: "api.ep.profile" },
  { method: "GET", path: "/accounts", descKey: "api.ep.accounts" },
  { method: "GET", path: "/toobit/market/klines", descKey: "api.ep.klines" },
  { method: "GET", path: "/staking/products", descKey: "api.ep.staking" },
  { method: "POST", path: "/staking/stake", descKey: "api.ep.stake" },
  { method: "GET", path: "/funding/plans", descKey: "api.ep.funding" },
] as const;

export default function DevelopersClient() {
  const { lang } = useLanguage();

  return (
    <ContentShell
      eyebrow={`CELORAX · ${t(lang, "nav.api")}`}
      title={t(lang, "api.headline")}
      subtitle={t(lang, "api.sub")}
    >
      <section className="space-y-3 text-[15px] leading-relaxed text-zinc-400">
        <p>{t(lang, "api.body1")}</p>
        <p>{t(lang, "api.body2")}</p>
      </section>

      <section className="mt-10">
        <h2 className="text-[14px] font-semibold text-white">
          {t(lang, "api.authTitle")}
        </h2>
        <pre className="mt-3 overflow-x-auto border border-white/[0.07] bg-black/40 p-4 font-mono text-[12px] text-brand-300">
{`Authorization: Bearer <access_token>`}
        </pre>
        <p className="mt-2 text-[13px] text-zinc-500">{t(lang, "api.authHint")}</p>
      </section>

      <section className="mt-10">
        <h2 className="text-[14px] font-semibold text-white">
          {t(lang, "api.endpointsTitle")}
        </h2>
        <div className="mt-4 overflow-x-auto border border-white/[0.07]">
          <table className="w-full min-w-[520px] text-start text-[13px]">
            <thead className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">Method</th>
                <th className="px-3 py-2 font-medium">Path</th>
                <th className="px-3 py-2 font-medium">{t(lang, "api.colDesc")}</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((ep) => (
                <tr
                  key={ep.path}
                  className="border-b border-white/[0.04] last:border-0"
                >
                  <td className="px-3 py-2.5 font-mono text-brand-400">
                    {ep.method}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-zinc-300">
                    {ep.path}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-500">
                    {t(lang, ep.descKey)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href="/partners"
          className="bg-brand-500 px-4 py-2.5 text-[13px] font-semibold text-black transition hover:bg-brand-400"
        >
          {t(lang, "api.ctaPartner")}
        </Link>
        <a
          href="mailto:api@celorax.com"
          className="border border-white/14 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-brand-400/45"
        >
          api@celorax.com
        </a>
      </div>
    </ContentShell>
  );
}
