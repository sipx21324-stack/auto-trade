"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Wallet } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const RECEIVE_ASSETS = ["BTC", "ETH", "SOL", "XRP", "TRX"] as const;

type SpotMe = {
  account: { id: number; label: string; type: string } | null;
  balanceUsdt: number;
  holdings: Array<{ asset: string; amount: number }>;
};

type Quote = {
  price: number;
  payAmount: number;
  receiveAmount: number;
  rateLabel: string;
  minPay: number;
  maxPay: number;
};

const ASSET_META: Record<string, { color: string; label: string }> = {
  USDT: { color: "#26A17B", label: "USDT" },
  BTC: { color: "#F7931A", label: "BTC" },
  ETH: { color: "#627EEA", label: "ETH" },
  SOL: { color: "#9945FF", label: "SOL" },
  XRP: { color: "#23292F", label: "XRP" },
  TRX: { color: "#FF0013", label: "TRX" },
};

function fmtAmt(n: number, max = 8) {
  if (!Number.isFinite(n) || n === 0) return "0.00";
  if (n >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 4 });
  return n.toLocaleString(undefined, { maximumFractionDigits: max });
}

export default function SpotConvertClient() {
  const { lang } = useLanguage();
  const searchParams = useSearchParams();
  const [me, setMe] = useState<SpotMe | null>(null);
  const [receiveAsset, setReceiveAsset] =
    useState<(typeof RECEIVE_ASSETS)[number]>("BTC");
  const [payStr, setPayStr] = useState("");
  const [recvStr, setRecvStr] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [editing, setEditing] = useState<"pay" | "recv">("pay");
  const [assetOpen, setAssetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    const raw = (searchParams.get("asset") ?? "").toUpperCase();
    if ((RECEIVE_ASSETS as readonly string[]).includes(raw)) {
      setReceiveAsset(raw as (typeof RECEIVE_ASSETS)[number]);
    }
  }, [searchParams]);

  const loadMe = useCallback(async () => {
    try {
      const res = await api.get("/spot/me");
      setMe(res.data as SpotMe);
    } catch {
      setMe({ account: null, balanceUsdt: 0, holdings: [] });
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const refreshQuote = useCallback(
    async (opts: { pay?: number; recv?: number }) => {
      try {
        const params: Record<string, string | number> = {
          receiveAsset,
        };
        if (opts.pay != null && opts.pay > 0) params.payAmount = opts.pay;
        if (opts.recv != null && opts.recv > 0) params.receiveAmount = opts.recv;
        const res = await api.get("/spot/quote", { params });
        const q = res.data as Quote;
        setQuote(q);
        if (editing === "pay" && opts.pay != null) {
          setRecvStr(q.receiveAmount > 0 ? String(Number(q.receiveAmount.toFixed(8))) : "");
        }
        if (editing === "recv" && opts.recv != null) {
          setPayStr(q.payAmount > 0 ? String(Number(q.payAmount.toFixed(2))) : "");
        }
        if (opts.pay == null && opts.recv == null) {
          /* price-only poll */
        }
      } catch {
        /* keep last quote */
      }
    },
    [receiveAsset, editing],
  );

  useEffect(() => {
    void refreshQuote({});
    const id = setInterval(() => {
      const pay = Number(payStr);
      const recv = Number(recvStr);
      if (editing === "pay" && pay > 0) void refreshQuote({ pay });
      else if (editing === "recv" && recv > 0) void refreshQuote({ recv });
      else void refreshQuote({});
    }, 12_000);
    return () => clearInterval(id);
  }, [receiveAsset]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const pay = Number(payStr);
    if (editing === "pay") {
      const tmr = setTimeout(() => {
        if (pay > 0) void refreshQuote({ pay });
        else setRecvStr("");
      }, 280);
      return () => clearTimeout(tmr);
    }
  }, [payStr, editing, refreshQuote]);

  useEffect(() => {
    const recv = Number(recvStr);
    if (editing === "recv") {
      const tmr = setTimeout(() => {
        if (recv > 0) void refreshQuote({ recv });
        else setPayStr("");
      }, 280);
      return () => clearTimeout(tmr);
    }
  }, [recvStr, editing, refreshQuote]);

  const balance = me?.balanceUsdt ?? 0;
  const payNum = Number(payStr) || 0;
  const canSubmit =
    !!me?.account &&
    payNum >= (quote?.minPay ?? 1) &&
    payNum <= balance &&
    !busy;

  const holdingsLine = useMemo(() => {
    const h = (me?.holdings ?? []).filter((x) => Number(x.amount) > 0);
    if (!h.length) return null;
    return h.map((x) => `${fmtAmt(x.amount)} ${x.asset}`).join(" · ");
  }, [me]);

  async function onBuy() {
    setErr(null);
    setOk(null);
    if (!me?.account) {
      setErr(t(lang, "spot.needLogin"));
      return;
    }
    if (!(payNum > 0)) {
      setErr(t(lang, "spot.enterAmount"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.post("/spot/convert/buy", {
        accountId: me.account.id,
        payAmount: payNum,
        receiveAsset,
      });
      const data = res.data as {
        receiveAmount?: number;
        receiveAsset?: string;
        payAmount?: number;
        fillPrice?: number;
      };
      setOk(
        t(lang, "spot.buyOk")
          .replace("{recv}", fmtAmt(Number(data.receiveAmount ?? 0)))
          .replace("{asset}", String(data.receiveAsset ?? receiveAsset))
          .replace("{pay}", fmtAmt(Number(data.payAmount ?? payNum), 2)),
      );
      setPayStr("");
      setRecvStr("");
      await loadMe();
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message;
      setErr(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "spot.buyFail"),
      );
    } finally {
      setBusy(false);
    }
  }

  function setMax() {
    setEditing("pay");
    const max = Math.max(0, Math.floor(balance * 100) / 100);
    setPayStr(max > 0 ? String(max) : "");
  }

  return (
    <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
      {/* Left promo */}
      <div className="relative min-h-[280px] overflow-hidden rounded-2xl lg:min-h-[420px]">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 60% at 70% 40%, #1a2744 0%, #0a0a0a 55%, #000 100%)",
          }}
        />
        <div
          className="absolute -left-8 bottom-8 h-40 w-[120%] rotate-[-8deg] opacity-40"
          style={{
            background:
              "linear-gradient(90deg, transparent, #1e293b 30%, #334155 50%, #1e293b 70%, transparent)",
            filter: "blur(2px)",
          }}
        />
        <div className="relative z-10 flex h-full flex-col justify-between p-8 sm:p-10">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              {t(lang, "spot.heroTitle")}
            </h1>
            <p className="mt-3 max-w-sm text-base text-zinc-400">
              {t(lang, "spot.heroSub")}
            </p>
          </div>
          <div className="mt-10 flex items-end gap-4">
            <div
              className="h-24 w-40 -rotate-12 rounded-xl border border-white/20 shadow-2xl"
              style={{
                background:
                  "linear-gradient(135deg, #c0c8d4 0%, #8a93a3 40%, #e8ecf2 70%, #9aa3b2 100%)",
              }}
            >
              <div className="p-3">
                <div className="h-2 w-10 rounded bg-black/20" />
                <div className="mt-8 h-1.5 w-16 rounded bg-black/15" />
              </div>
            </div>
            <div
              className="mb-4 h-14 w-10 rotate-12"
              style={{
                background:
                  "linear-gradient(180deg, #60a5fa, #2563eb 60%, #1d4ed8)",
                clipPath: "polygon(50% 0%, 100% 35%, 70% 35%, 70% 100%, 30% 100%, 30% 35%, 0% 35%)",
                filter: "drop-shadow(0 0 12px rgba(59,130,246,.6))",
              }}
            />
            <div
              className="mb-2 flex h-12 w-12 items-center justify-center rounded-full text-xs font-bold text-white shadow-lg"
              style={{ background: "#26A17B" }}
            >
              ₮
            </div>
          </div>
        </div>
      </div>

      {/* Convert widget */}
      <div className="mx-auto w-full max-w-md rounded-2xl border border-white/[.08] bg-[#161616] p-5 shadow-xl sm:p-6">
        <h2 className="text-xl font-semibold tracking-tight">
          <span className="text-[#F7A600]">{t(lang, "spot.widgetBuy")}</span>{" "}
          <span className="text-white">{t(lang, "spot.widgetCrypto")}</span>
        </h2>

        {/* Pay */}
        <div className="mt-5 rounded-xl bg-[#222] px-4 py-3">
          <div className="text-xs text-zinc-500">{t(lang, "spot.wantPay")}</div>
          <div className="mt-1 flex items-center gap-3">
            <input
              inputMode="decimal"
              value={payStr}
              onChange={(e) => {
                setEditing("pay");
                setPayStr(e.target.value.replace(/[^0-9.]/g, ""));
              }}
              placeholder="0.00"
              className="min-w-0 flex-1 bg-transparent text-3xl font-medium text-white outline-none placeholder:text-zinc-600"
            />
            <div className="flex shrink-0 items-center gap-2 rounded-full bg-[#2a2a2a] px-3 py-1.5">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ background: ASSET_META.USDT.color }}
              >
                ₮
              </span>
              <span className="text-sm font-medium text-white">USDT</span>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
            <span className="font-mono tabular-nums text-zinc-400">
              {quote?.price
                ? `Toobit · 1 ${receiveAsset} ≈ ${fmtAmt(quote.price, 2)} USDT`
                : `Toobit · ${quote?.rateLabel ?? "…"}`}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
            <span>
              {t(lang, "spot.limits")}: {quote?.minPay ?? 1} –{" "}
              {(quote?.maxPay ?? 50000).toLocaleString()} USDT
            </span>
            <button
              type="button"
              onClick={setMax}
              className="text-[#F7A600] hover:underline"
            >
              {t(lang, "spot.max")} · {fmtAmt(balance, 2)}
            </button>
          </div>
        </div>

        {/* Receive */}
        <div className="mt-3 rounded-xl bg-[#222] px-4 py-3">
          <div className="text-xs text-zinc-500">{t(lang, "spot.willReceive")}</div>
          <div className="mt-1 flex items-center gap-3">
            <input
              inputMode="decimal"
              value={recvStr}
              onChange={(e) => {
                setEditing("recv");
                setRecvStr(e.target.value.replace(/[^0-9.]/g, ""));
              }}
              placeholder="0.00"
              className="min-w-0 flex-1 bg-transparent text-3xl font-medium text-white outline-none placeholder:text-zinc-600"
            />
            <div className="relative">
              <button
                type="button"
                onClick={() => setAssetOpen((v) => !v)}
                className="flex shrink-0 items-center gap-2 rounded-full bg-[#2a2a2a] px-3 py-1.5"
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{
                    background: ASSET_META[receiveAsset]?.color ?? "#555",
                  }}
                >
                  {receiveAsset.slice(0, 1)}
                </span>
                <span className="text-sm font-medium text-white">
                  {receiveAsset}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              </button>
              {assetOpen && (
                <div className="absolute right-0 z-20 mt-2 w-36 overflow-hidden rounded-xl border border-white/10 bg-[#1c1c1c] shadow-xl">
                  {RECEIVE_ASSETS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => {
                        setReceiveAsset(a);
                        setAssetOpen(false);
                        setEditing("pay");
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-zinc-200 hover:bg-white/[.06]"
                    >
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                        style={{ background: ASSET_META[a]?.color }}
                      >
                        {a.slice(0, 1)}
                      </span>
                      {a}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="mt-2 text-[11px] text-zinc-500">
            {quote?.rateLabel ?? `1 ${receiveAsset} ≈ — USDT`}
          </div>
        </div>

        {/* Payment method */}
        <div className="mt-4">
          <div className="mb-1.5 text-xs text-zinc-500">
            {t(lang, "spot.payMethod")}
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-[#222] px-4 py-3">
            <Wallet className="h-4 w-4 text-[#F7A600]" />
            <div className="min-w-0 flex-1">
              <div className="text-sm text-zinc-100">
                {t(lang, "spot.payFromAssets")}
              </div>
              <div className="truncate text-[11px] text-zinc-500">
                {me?.account
                  ? `${me.account.label} · ${fmtAmt(balance, 2)} USDT`
                  : t(lang, "spot.needLogin")}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between text-xs text-zinc-500">
          <span>{t(lang, "spot.receiveTime")}</span>
          <span className="text-zinc-400">{t(lang, "spot.instant")}</span>
        </div>

        {holdingsLine && (
          <p className="mt-3 text-[11px] text-zinc-500">
            {t(lang, "spot.yourHoldings")}: {holdingsLine}
          </p>
        )}

        {err && (
          <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {err}
          </p>
        )}
        {ok && (
          <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {ok}
          </p>
        )}

        {!me?.account ? (
          <Link
            href="/login"
            className="mt-5 flex w-full items-center justify-center rounded-xl bg-[#2a2a2a] py-3.5 text-sm font-semibold text-white transition hover:bg-[#333]"
          >
            {t(lang, "spot.loginToBuy")}
          </Link>
        ) : (
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void onBuy()}
            className="mt-5 w-full rounded-xl bg-[#2a2a2a] py-3.5 text-sm font-semibold text-white transition hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy
              ? t(lang, "spot.buying")
              : t(lang, "spot.buyNow").replace("{asset}", receiveAsset)}
          </button>
        )}
      </div>
    </section>
  );
}
