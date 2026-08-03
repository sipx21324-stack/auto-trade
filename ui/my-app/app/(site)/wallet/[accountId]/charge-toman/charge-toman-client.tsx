"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CreditCard,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  fetchWalletTomanPackages,
  formatAssetCredit,
  formatToman,
  startWalletTomanCharge,
  type ChargeAssetId,
  type FxAssetQuote,
  type FxBoard,
  type WalletTomanPackage,
} from "@/lib/wallet-toman";

const ASSET_META: Record<
  ChargeAssetId,
  { accent: string; ring: string; chip: string; blurb: string; mark: string }
> = {
  USDT: {
    accent: "text-emerald-300",
    ring: "border-emerald-400/45 bg-emerald-500/15",
    chip: "bg-[#26A17B]",
    blurb: "موجودی معاملاتی اصلی",
    mark: "USDT",
  },
  EUR: {
    accent: "text-sky-300",
    ring: "border-sky-400/45 bg-sky-500/15",
    chip: "bg-sky-700",
    blurb: "مناسب جفت‌های فارکس یورو",
    mark: "EUR",
  },
  GBP: {
    accent: "text-violet-300",
    ring: "border-violet-400/45 bg-violet-500/15",
    chip: "bg-rose-700",
    blurb: "مناسب جفت‌های فارکس پوند",
    mark: "GBP",
  },
};

export default function ChargeTomanClient({
  accountId,
}: {
  accountId: number;
}) {
  const router = useRouter();
  const [packages, setPackages] = useState<WalletTomanPackage[]>([]);
  const [board, setBoard] = useState<FxBoard | null>(null);
  const [asset, setAsset] = useState<ChargeAssetId>("USDT");
  const [selected, setSelected] = useState<string>("t1000");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (opts?: { soft?: boolean }) => {
    if (!opts?.soft) setLoading(true);
    else setRefreshing(true);
    setErr(null);
    try {
      const data = await fetchWalletTomanPackages();
      setPackages(data.packages);
      setBoard(data.board);
      setSelected((prev) => {
        if (data.packages.some((p) => p.id === prev)) return prev;
        return data.packages[1]?.id ?? data.packages[0]?.id ?? prev;
      });
    } catch (e) {
      setErr((e as Error).message || "خطا در بارگذاری پکیج‌ها");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load({ soft: true }), 45_000);
    return () => clearInterval(id);
  }, [load]);

  const assets: FxAssetQuote[] = useMemo(() => {
    if (!board) return [];
    return [board.usdt, board.eur, board.gbp];
  }, [board]);

  const activeQuote = assets.find((a) => a.id === asset) ?? assets[0];
  const activePkg = packages.find((p) => p.id === selected) ?? packages[0];
  const credit =
    activePkg && asset
      ? (activePkg.credits?.[asset] ?? activePkg.creditUsdt)
      : null;
  const creditUsdtApprox =
    credit != null && activeQuote
      ? Math.round(credit * activeQuote.usd * 1e4) / 1e4
      : null;

  async function pay() {
    if (!activePkg) return;
    setErr(null);
    setBusy(true);
    try {
      const { paymentUrl } = await startWalletTomanCharge({
        accountId,
        packageId: activePkg.id,
        asset,
      });
      window.location.href = paymentUrl;
    } catch (e) {
      setErr(
        (e as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ??
          (e as Error).message ??
          "خطا در اتصال به درگاه",
      );
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-[#09090b] text-zinc-200" dir="rtl">
      <div className="mx-auto w-full max-w-lg px-4 pb-20 pt-6 sm:px-6 sm:pt-10">
        <button
          type="button"
          onClick={() => router.push("/wallet")}
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 transition hover:text-white"
        >
          <ArrowRight size={14} />
          بازگشت به ولت
        </button>

        <header>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-400">
            CELORAX · Wallet
          </p>
          <h1 className="mt-2 text-[clamp(1.75rem,6vw,2.15rem)] font-semibold tracking-tight text-white">
            شارژ تومانی
          </h1>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-zinc-500">
            تتر، یورو یا پوند بخرید — پرداخت با زرین‌پال، واریز به حساب معاملاتی
            #{accountId}
          </p>
        </header>

        {loading ? (
          <div className="mt-20 flex justify-center text-zinc-500">
            <Loader2 className="animate-spin" size={22} />
          </div>
        ) : (
          <>
            <section className="mt-8">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-zinc-400">
                  قیمت لحظه‌ای
                </p>
                <button
                  type="button"
                  onClick={() => void load({ soft: true })}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-500 transition hover:border-white/20 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw
                    size={12}
                    className={refreshing ? "animate-spin" : ""}
                  />
                  بروزرسانی
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {assets.map((a) => {
                  const on = asset === a.id;
                  const meta = ASSET_META[a.id];
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAsset(a.id)}
                      className={`rounded-2xl border px-2.5 py-3 text-center transition ${
                        on
                          ? meta.ring
                          : "border-white/[0.07] bg-white/[0.02] hover:border-white/15"
                      }`}
                    >
                      <span
                        className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-[9px] font-bold tracking-wide text-white ${meta.chip}`}
                      >
                        {meta.mark}
                      </span>
                      <span className="mt-2 block text-[11px] text-zinc-500">
                        {a.labelFa}
                      </span>
                      <span
                        className={`mt-0.5 block font-mono text-[13px] font-semibold tabular-nums ${
                          on ? meta.accent : "text-white"
                        }`}
                      >
                        {formatToman(a.toman)}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-zinc-600">
                        تومان
                      </span>
                    </button>
                  );
                })}
              </div>
              {activeQuote && (
                <p className="mt-2 text-center text-[11px] text-zinc-600">
                  {ASSET_META[activeQuote.id].blurb}
                  {board?.stale ? " · نرخ کش‌شده" : ""}
                </p>
              )}
            </section>

            <section className="mt-8">
              <p className="text-[13px] font-medium text-zinc-400">
                مبلغ شارژ
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {packages.map((p) => {
                  const on = selected === p.id;
                  const c = p.credits?.[asset] ?? p.creditUsdt;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelected(p.id)}
                      className={`rounded-2xl border px-4 py-4 text-start transition ${
                        on
                          ? "border-brand-500/50 bg-brand-500/12"
                          : "border-white/[0.08] bg-white/[0.02] hover:border-white/20"
                      }`}
                    >
                      <span
                        className={`block text-[15px] font-semibold ${
                          on ? "text-brand-300" : "text-white"
                        }`}
                      >
                        {p.label}
                      </span>
                      <span className="mt-1 block font-mono text-[12px] tabular-nums text-zinc-500">
                        ≈ {formatAssetCredit(c, asset)} {asset}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {activePkg && activeQuote && credit != null && (
              <section className="mt-6 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                <div className="border-b border-white/[0.06] px-4 py-3">
                  <div className="flex items-center gap-2 text-[12px] text-brand-400">
                    <Sparkles size={14} />
                    خلاصه خرید
                  </div>
                </div>
                <div className="space-y-2.5 px-4 py-4 text-[13px] text-zinc-400">
                  <div className="flex items-center justify-between gap-3">
                    <span>پرداخت</span>
                    <span className="font-semibold text-white">
                      {formatToman(activePkg.amountToman)} تومان
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>دریافت ({activeQuote.labelFa})</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${ASSET_META[asset].accent}`}
                    >
                      {formatAssetCredit(credit, asset)} {asset}
                    </span>
                  </div>
                  {asset !== "USDT" && creditUsdtApprox != null && (
                    <div className="flex items-center justify-between gap-3 text-[12px]">
                      <span className="text-zinc-600">معادل تقریبی</span>
                      <span className="font-mono tabular-nums text-zinc-500">
                        ≈ {formatAssetCredit(creditUsdtApprox, "USDT")} USDT
                      </span>
                    </div>
                  )}
                  <p className="pt-1 text-[11px] leading-relaxed text-zinc-600">
                    نرخ {activeQuote.labelFa}: {formatToman(activeQuote.toman)}{" "}
                    تومان · واریز مستقیم به ولت {activeQuote.labelFa}
                  </p>
                </div>
              </section>
            )}

            {err && (
              <p
                className="mt-4 rounded-xl border border-loss-500/30 bg-loss-500/10 px-3 py-2.5 text-[13px] text-loss-500"
                role="alert"
              >
                {err}
              </p>
            )}

            <button
              type="button"
              disabled={busy || !activePkg}
              onClick={() => void pay()}
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 text-[14px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <CreditCard size={18} />
              )}
              {busy
                ? "در حال اتصال به درگاه…"
                : `پرداخت و خرید ${asset === "USDT" ? "تتر" : asset === "EUR" ? "یورو" : "پوند"}`}
            </button>

            <p className="mt-4 text-center text-[12px] text-zinc-600">
              یا{" "}
              <Link
                href="/wallet/charge-crypto"
                className="text-brand-400 hover:underline"
              >
                شارژ با رمزارز
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
