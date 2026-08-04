"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gift } from "lucide-react";
import HomePromoTicker from "@/components/HomePromoTicker";
import { GoogleLoginButton } from "@/components/OAuthButtons";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { headingFontClass } from "@/lib/typography";
import { cn } from "@/lib/utils";

type StatCard = {
  href: string;
  labelKey: string;
  value: string;
  accent?: boolean;
};

export default function HomeHero() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const headingFont = headingFontClass(dir);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [marketsCount, setMarketsCount] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const specs = [
          { assetClass: "crypto", limit: 200 },
          { assetClass: "forex", limit: 80 },
          { assetClass: "stock", limit: 120 },
          { assetClass: "index", limit: 40 },
          { assetClass: "metal", limit: 40 },
          { assetClass: "commodity", limit: 40 },
        ];
        const payloads = await Promise.all(
          specs.map((s) =>
            api.get<{ count?: number; rows?: unknown[] }>(
              "/toobit/market/overview",
              { params: { status: "TRADING", ...s } },
            ),
          ),
        );
        if (!alive) return;
        const n = payloads.reduce(
          (sum, res) => sum + (res.data?.rows?.length ?? res.data?.count ?? 0),
          0,
        );
        setMarketsCount(n);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = email.trim();
    if (q) {
      router.push(`/register?email=${encodeURIComponent(q)}`);
    } else {
      router.push("/register");
    }
  }

  const cards: StatCard[] = [
    {
      href: "/market",
      labelKey: "home.hero.cardMarkets",
      value: marketsCount != null ? marketsCount.toLocaleString() : "—",
    },
    {
      href: "/bonuses",
      labelKey: "home.hero.cardBonus",
      value: "30 USDT",
      accent: true,
    },
    {
      href: "/funding",
      labelKey: "home.hero.cardFunding",
      value: "5K–100K",
    },
    {
      href: "/futures",
      labelKey: "home.hero.cardAssets",
      value: t(lang, "home.hero.cardAssetsValue"),
    },
  ];

  return (
    <section className="relative isolate overflow-hidden bg-[#050505]" dir={dir}>
      <HomePromoTicker />

      {/* Warp / radial atmosphere */}
      <div
        className="pointer-events-none absolute inset-0"
        aria-hidden
        style={{
          backgroundImage: `
            radial-gradient(ellipse 55% 45% at 70% 42%, rgba(4,172,121,0.22), transparent 55%),
            radial-gradient(ellipse 40% 50% at 50% 100%, rgba(47,111,237,0.12), transparent 50%),
            linear-gradient(180deg, #050505 0%, #09090b 55%, #050505 100%)
          `,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        aria-hidden
        style={{
          backgroundImage:
            "repeating-conic-gradient(from 0deg at 68% 45%, transparent 0deg, rgba(255,255,255,0.03) 0.5deg, transparent 1.2deg)",
          maskImage:
            "radial-gradient(ellipse 50% 40% at 68% 45%, black, transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-5 pb-10 pt-10 sm:px-8 sm:pb-12 sm:pt-14">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-8">
          <div className="max-w-xl">
            <p className="font-latin-display text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
              CELORAX
            </p>
            <h1
              className={cn(
                "mt-3 text-[clamp(2rem,5.5vw,3.35rem)] font-bold leading-[1.08] tracking-tight text-white",
                headingFont,
              )}
            >
              {t(lang, "home.hero.line1")}
              <span className="mt-1 block text-brand-300">
                {t(lang, "home.hero.line2")}
              </span>
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-zinc-400">
              {t(lang, "home.hero.sub")}
              {marketsCount != null ? (
                <>
                  {" "}
                  <Link
                    href="/market"
                    className="font-semibold text-sky-300 transition hover:text-sky-200"
                  >
                    {marketsCount.toLocaleString()}
                  </Link>{" "}
                  {t(lang, "home.hero.subPairs")}
                </>
              ) : null}
            </p>

            <Link
              href="/bonuses"
              className="mt-6 inline-flex items-center gap-2 text-[13px] font-semibold text-brand-300 transition hover:text-brand-200"
            >
              <Gift size={15} />
              {t(lang, "home.hero.bonusLine")}
            </Link>

            <form
              onSubmit={onSubmit}
              className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-full border border-white/[0.1] bg-white/[0.06] pe-1 ps-4">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t(lang, "home.hero.emailPlaceholder")}
                  className="h-12 min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-zinc-500"
                  autoComplete="email"
                />
                <button
                  type="submit"
                  className="inline-flex h-10 shrink-0 items-center rounded-full bg-brand-500 px-5 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                >
                  {t(lang, "home.hero.signUp")}
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-2 ps-1">
                <GoogleLoginButton
                  returnTo="/dashboard"
                  label=""
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white transition hover:bg-white/[0.1] disabled:opacity-60"
                />
              </div>
            </form>
          </div>

          {/* Decorative visual plane — full-bleed feel on large screens */}
          <div className="relative mx-auto aspect-square w-full max-w-[420px] lg:max-w-none">
            <div
              className="absolute inset-[8%] rounded-full opacity-80"
              style={{
                background:
                  "radial-gradient(circle, rgba(4,172,121,0.35) 0%, transparent 65%)",
              }}
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative h-[70%] w-[70%]">
                <CoinOrb
                  className="absolute left-[8%] top-[18%] h-28 w-28 sm:h-32 sm:w-32"
                  label="XAU"
                  tone="#D4AF37"
                  delay="0s"
                />
                <CoinOrb
                  className="absolute right-[6%] top-[28%] h-24 w-24 sm:h-28 sm:w-28"
                  label="EUR"
                  tone="#60a5fa"
                  delay="0.4s"
                />
                <CoinOrb
                  className="absolute bottom-[12%] left-[28%] h-32 w-32 sm:h-36 sm:w-36"
                  label="BTC"
                  tone="#F7931A"
                  delay="0.8s"
                />
              </div>
            </div>
            <Link
              href="/bonuses"
              className="absolute bottom-2 end-2 inline-flex items-center gap-2 rounded-2xl border border-brand-500/30 bg-[#0c0c0e]/90 px-3.5 py-2.5 shadow-lg backdrop-blur-md transition hover:border-brand-500/50 sm:bottom-4 sm:end-4"
            >
              <Gift size={16} className="text-brand-400" />
              <span className="text-start">
                <span className="block text-[11px] text-zinc-500">
                  {t(lang, "bonus.tag")}
                </span>
                <span className="block text-[13px] font-bold text-white">
                  30 USDT · {t(lang, "bonus.gold30.market")}
                </span>
              </span>
            </Link>
          </div>
        </div>

       
      </div>
    </section>
  );
}

function CoinOrb({
  className,
  label,
  tone,
  delay,
}: {
  className?: string;
  label: string;
  tone: string;
  delay: string;
}) {
  return (
    <div
      className={cn(
        "home-hero-float grid place-items-center rounded-full shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)]",
        className,
      )}
      style={{
        background: `radial-gradient(circle at 35% 30%, ${tone}cc, ${tone}44 45%, #0a0a0c 78%)`,
        boxShadow: `0 0 40px -8px ${tone}66, inset 0 1px 0 rgba(255,255,255,0.25)`,
        animationDelay: delay,
      }}
    >
      <span
        className="font-latin-display text-[1.05rem] font-bold tracking-wide text-white/95 sm:text-[1.2rem]"
        style={{ textShadow: `0 2px 12px ${tone}` }}
      >
        {label}
      </span>
    </div>
  );
}
