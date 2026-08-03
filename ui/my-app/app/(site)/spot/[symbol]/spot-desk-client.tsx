"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AccountSelector from "@/components/AccountSelector";
import BtcChart from "@/components/BtcChart";
import DeskAccountPicker from "@/components/DeskAccountPicker";
import { api } from "@/lib/api-client";
import { isFuturesDeskAccount } from "@/lib/account-types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import { playTradeSound, unlockTradeSound } from "@/lib/trade-sound";
import { writeStoredTradingAccountId } from "@/lib/trading-account-storage";
import type { Account } from "@/lib/types";
import {
  normalizeSpotSymbol,
  parseSpotSymbol,
} from "@/lib/spot-symbol";
import SpotDeskHeader from "./spot-desk-header";

const PAY_PCTS = [25, 50, 75, 100] as const;

type BookLevel = { price: number; qty: number };
type Depth = {
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  ts: number;
};

type Holding = { asset: string; amount: number };

function sanitizeDecimal(raw: string) {
  const v = raw.replace(/[^0-9.]/g, "");
  const parts = v.split(".");
  return parts.length <= 2 ? v : `${parts[0]}.${parts.slice(1).join("")}`;
}

function fmtPrice(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1000) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
  }
  if (n >= 1) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
}

function fmtQty(n: number, max = 6) {
  if (!Number.isFinite(n) || n === 0) return "0";
  return n.toLocaleString(undefined, { maximumFractionDigits: max });
}

function BookRows({
  levels,
  side,
  maxQty,
}: {
  levels: BookLevel[];
  side: "bid" | "ask";
  maxQty: number;
}) {
  return (
    <div className="flex flex-col gap-px">
      {levels.map((lv, i) => {
        const pct = maxQty > 0 ? Math.min(100, (lv.qty / maxQty) * 100) : 0;
        return (
          <div
            key={`${side}-${i}-${lv.price}`}
            className="relative grid grid-cols-[1fr_1fr] gap-2 px-3 py-[3px] font-mono text-[11px] tabular-nums"
          >
            <span
              className="pointer-events-none absolute inset-y-0 end-0 opacity-20"
              style={{
                width: `${pct}%`,
                background:
                  side === "bid"
                    ? "linear-gradient(90deg, transparent, #04ac79)"
                    : "linear-gradient(90deg, transparent, #f43f5e)",
              }}
            />
            <span
              className={
                side === "bid" ? "text-brand-400" : "text-loss-500"
              }
            >
              {fmtPrice(lv.price)}
            </span>
            <span className="text-end text-zinc-400">{fmtQty(lv.qty, 4)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function SpotDeskClient({
  accounts,
  initialSymbol,
  initialAccountId = null,
}: {
  accounts: Account[];
  initialSymbol: string;
  initialAccountId?: number | null;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const { marketSymbol: symbol, baseAsset, quoteAsset } = parseSpotSymbol(
    initialSymbol,
  );
  const canTradeConvert = quoteAsset === "USDT";

  const liveAccounts = useMemo(
    () => accounts.filter((a) => isFuturesDeskAccount(a.type)),
    [accounts],
  );

  const [accountId, setAccountId] = useState<number | null>(() => {
    if (
      initialAccountId != null &&
      liveAccounts.some((a) => a.id === initialAccountId)
    ) {
      return initialAccountId;
    }
    return liveAccounts.find((a) => a.isActive)?.id ?? liveAccounts[0]?.id ?? null;
  });
  const active = liveAccounts.find((a) => a.id === accountId) ?? null;
  const isRealAccount = active?.type === "real";

  const [depth, setDepth] = useState<Depth | null>(null);
  const [last, setLast] = useState(0);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [payStr, setPayStr] = useState("");
  const [baseStr, setBaseStr] = useState("");
  const [editing, setEditing] = useState<"pay" | "base">("pay");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [balanceUsdt, setBalanceUsdt] = useState(0);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setIsDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const mid = useMemo(() => {
    const bid = depth?.bids[0]?.price ?? 0;
    const ask = depth?.asks[0]?.price ?? 0;
    if (bid > 0 && ask > 0) return (bid + ask) / 2;
    if (ask > 0) return ask;
    if (bid > 0) return bid;
    return last > 0 ? last : 0;
  }, [depth, last]);

  const loadDepth = useCallback(async () => {
    try {
      const res = await api.get<Depth>("/toobit/market/depth", {
        params: { symbol, limit: 14 },
      });
      setDepth(res.data);
      const bid = res.data?.bids?.[0]?.price ?? 0;
      const ask = res.data?.asks?.[0]?.price ?? 0;
      if (ask > 0 || bid > 0) {
        setLast(ask > 0 && bid > 0 ? (ask + bid) / 2 : ask || bid);
      }
    } catch {
      /* keep */
    }
  }, [symbol]);

  const loadTicker = useCallback(async () => {
    try {
      const res = await api.get<{ last?: number }>("/toobit/market/ticker", {
        params: { symbol },
      });
      const px = Number(res.data?.last);
      if (px > 0) setLast(px);
    } catch {
      /* keep */
    }
  }, [symbol]);

  const loadBalances = useCallback(async () => {
    if (accountId == null) {
      setBalanceUsdt(0);
      setHoldings([]);
      return;
    }
    try {
      const [accRes, holdRes] = await Promise.all([
        api.get<Account>(`/accounts/${accountId}`),
        api.get<Holding[]>(`/spot/holdings/${accountId}`),
      ]);
      setBalanceUsdt(Number(accRes.data?.balance) || 0);
      setHoldings(Array.isArray(holdRes.data) ? holdRes.data : []);
    } catch {
      try {
        const me = await api.get<{
          balanceUsdt?: number;
          holdings?: Holding[];
        }>("/spot/me");
        setBalanceUsdt(Number(me.data?.balanceUsdt) || 0);
        setHoldings(me.data?.holdings ?? []);
      } catch {
        /* keep */
      }
    }
  }, [accountId]);

  useEffect(() => {
    void loadDepth();
    void loadTicker();
    const id = setInterval(() => {
      void loadDepth();
      void loadTicker();
    }, 2_500);
    return () => clearInterval(id);
  }, [loadDepth, loadTicker]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const holdingAmt =
    holdings.find((h) => h.asset.toUpperCase() === baseAsset)?.amount ?? 0;

  const payAmount = Number(payStr);
  const baseAmount = Number(baseStr);
  const ask = depth?.asks[0]?.price ?? mid;
  const bid = depth?.bids[0]?.price ?? mid;
  const px = side === "buy" ? (ask > 0 ? ask : mid) : bid > 0 ? bid : mid;

  useEffect(() => {
    if (!(px > 0)) return;
    if (editing === "pay" && Number.isFinite(payAmount) && payAmount > 0) {
      setBaseStr(String(payAmount / px));
    } else if (
      editing === "base" &&
      Number.isFinite(baseAmount) &&
      baseAmount > 0
    ) {
      setPayStr(String(baseAmount * px));
    }
  }, [px, editing, payAmount, baseAmount]);

  const canSubmit =
    canTradeConvert &&
    accountId != null &&
    !busy &&
    px > 0 &&
    (side === "buy"
      ? Number.isFinite(payAmount) && payAmount >= 1 && payAmount <= balanceUsdt
      : Number.isFinite(baseAmount) &&
        baseAmount > 0 &&
        baseAmount <= holdingAmt);

  const submit = async () => {
    if (!canSubmit || accountId == null) return;
    unlockTradeSound();
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      if (side === "buy") {
        const res = await api.post<{
          receiveAmount?: number;
          payAmount?: number;
          fillPrice?: number;
        }>("/spot/convert/buy", {
          accountId,
          payAmount,
          receiveAsset: baseAsset,
        });
        playTradeSound("open");
        setOk(
          t(lang, "spot.buyOk")
            .replace("{recv}", fmtQty(Number(res.data?.receiveAmount) || 0, 8))
            .replace("{asset}", baseAsset)
            .replace("{pay}", fmtQty(Number(res.data?.payAmount) || payAmount, 2)),
        );
      } else {
        const res = await api.post<{
          sellAmount?: number;
          receiveAmount?: number;
        }>("/spot/convert/sell", {
          accountId,
          sellAmount: baseAmount,
          sellAsset: baseAsset,
        });
        playTradeSound("close");
        setOk(
          t(lang, "spot.sellOk")
            .replace("{sell}", fmtQty(Number(res.data?.sellAmount) || baseAmount, 8))
            .replace("{asset}", baseAsset)
            .replace(
              "{recv}",
              fmtQty(Number(res.data?.receiveAmount) || 0, 2),
            ),
        );
      }
      setPayStr("");
      setBaseStr("");
      await loadBalances();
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
  };

  const maxAskQty = Math.max(1, ...(depth?.asks.map((l) => l.qty) ?? [1]));
  const maxBidQty = Math.max(1, ...(depth?.bids.map((l) => l.qty) ?? [1]));

  const orderBook = (
    <section className="flex h-full min-h-0 flex-col bg-[#0a0a0c]">
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
          {t(lang, "spot.orderBook")}
        </p>
        <p className="font-mono text-[11px] tabular-nums text-zinc-400">
          {fmtPrice(mid)}
        </p>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 px-3 py-1.5 text-[10px] uppercase tracking-wide text-zinc-600">
        <span>{t(lang, "spot.colPrice")}</span>
        <span className="text-end">{t(lang, "spot.size")}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <BookRows
          levels={[...(depth?.asks ?? [])].reverse().slice(0, 10)}
          side="ask"
          maxQty={maxAskQty}
        />
        <div className="my-1 border-y border-white/[0.05] px-3 py-1.5 text-center font-mono text-[13px] font-semibold tabular-nums text-foreground">
          {fmtPrice(mid)}
        </div>
        <BookRows
          levels={(depth?.bids ?? []).slice(0, 10)}
          side="bid"
          maxQty={maxBidQty}
        />
      </div>
    </section>
  );

  const ticket = (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#0a0a0c]">
      <div className="grid shrink-0 grid-cols-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setSide("buy")}
          className={`py-2.5 text-[13px] font-semibold transition ${
            side === "buy"
              ? "bg-brand-500/15 text-brand-400"
              : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {t(lang, "spot.widgetBuy")}
        </button>
        <button
          type="button"
          onClick={() => setSide("sell")}
          className={`py-2.5 text-[13px] font-semibold transition ${
            side === "sell"
              ? "bg-loss-500/15 text-loss-500"
              : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {t(lang, "spot.sell")}
        </button>
      </div>

      <div className="space-y-3 p-3">
        {!canTradeConvert ? (
          <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300">
            {t(lang, "spot.usdtOnly")}
          </p>
        ) : null}

        <div className="rounded-lg bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-500">
          <div className="flex justify-between gap-2">
            <span>USDT</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {fmtQty(balanceUsdt, 2)}
            </span>
          </div>
          <div className="mt-1 flex justify-between gap-2">
            <span>{baseAsset}</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {fmtQty(holdingAmt, 8)}
            </span>
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] text-zinc-500">
            {side === "buy" ? t(lang, "spot.wantPay") : t(lang, "spot.sellAmount")}
          </span>
          {side === "buy" ? (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3">
              <input
                value={payStr}
                onChange={(e) => {
                  setEditing("pay");
                  setPayStr(sanitizeDecimal(e.target.value));
                }}
                placeholder="0.00"
                className="h-10 w-full bg-transparent font-mono text-[14px] tabular-nums text-foreground outline-none"
              />
              <span className="text-[11px] font-semibold text-zinc-500">
                USDT
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3">
              <input
                value={baseStr}
                onChange={(e) => {
                  setEditing("base");
                  setBaseStr(sanitizeDecimal(e.target.value));
                }}
                placeholder="0.00"
                className="h-10 w-full bg-transparent font-mono text-[14px] tabular-nums text-foreground outline-none"
              />
              <span className="text-[11px] font-semibold text-zinc-500">
                {baseAsset}
              </span>
            </div>
          )}
        </label>

        <div className="flex flex-wrap gap-1.5">
          {PAY_PCTS.map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => {
                if (side === "buy") {
                  setEditing("pay");
                  setPayStr(String(((balanceUsdt * pct) / 100).toFixed(2)));
                } else {
                  setEditing("base");
                  setBaseStr(String((holdingAmt * pct) / 100));
                }
              }}
              className="rounded-md bg-white/[0.05] px-2.5 py-1 text-[11px] font-semibold text-zinc-400 transition hover:bg-white/[0.08] hover:text-zinc-200"
            >
              {pct}%
            </button>
          ))}
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] text-zinc-500">
            {side === "buy" ? t(lang, "spot.willReceive") : t(lang, "spot.willReceiveUsdt")}
          </span>
          {side === "buy" ? (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3">
              <input
                value={baseStr}
                onChange={(e) => {
                  setEditing("base");
                  setBaseStr(sanitizeDecimal(e.target.value));
                }}
                placeholder="0.00"
                className="h-10 w-full bg-transparent font-mono text-[14px] tabular-nums text-foreground outline-none"
              />
              <span className="text-[11px] font-semibold text-zinc-500">
                {baseAsset}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3">
              <input
                value={payStr}
                onChange={(e) => {
                  setEditing("pay");
                  setPayStr(sanitizeDecimal(e.target.value));
                }}
                placeholder="0.00"
                className="h-10 w-full bg-transparent font-mono text-[14px] tabular-nums text-foreground outline-none"
              />
              <span className="text-[11px] font-semibold text-zinc-500">
                USDT
              </span>
            </div>
          )}
        </label>

        <div className="space-y-1 text-[11px] text-zinc-500">
          <div className="flex justify-between">
            <span>{t(lang, "spot.colPrice")}</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {fmtPrice(px)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>{t(lang, "spot.deskBadge")}</span>
            <span className="text-zinc-400">1x · spot</span>
          </div>
        </div>

        {err ? (
          <p className="rounded-lg border border-loss-500/30 bg-loss-500/10 px-3 py-2 text-[12px] text-loss-400">
            {err}
          </p>
        ) : null}
        {ok ? (
          <p className="rounded-lg border border-brand-500/30 bg-brand-500/10 px-3 py-2 text-[12px] text-brand-400">
            {ok}
          </p>
        ) : null}

        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => void submit()}
          className={`h-11 w-full rounded-lg text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
            side === "buy"
              ? "bg-brand-500 text-[#09090b] hover:bg-brand-400"
              : "bg-loss-500 text-white hover:bg-loss-500/90"
          }`}
        >
          {busy
            ? t(lang, "spot.buying")
            : side === "buy"
              ? t(lang, "spot.buyNow").replace("{asset}", baseAsset)
              : t(lang, "spot.sellNow").replace("{asset}", baseAsset)}
        </button>
      </div>
    </section>
  );

  const holdingsPanel = (
    <section className="flex h-full min-h-0 flex-col bg-[#0a0a0c]">
      <div className="shrink-0 border-b border-white/[0.06] px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
          {t(lang, "spot.yourHoldings")}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {holdings.filter((h) => h.amount > 0).length === 0 ? (
          <p className="px-3 py-8 text-center text-[12px] text-zinc-600">
            {t(lang, "spot.noHoldings")}
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.04]">
            {holdings
              .filter((h) => h.amount > 0)
              .map((h) => (
                <li
                  key={h.asset}
                  className="flex items-center justify-between px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/spot/${encodeURIComponent(`${h.asset}USDT`)}`)
                    }
                    className="text-[13px] font-semibold text-zinc-200 hover:text-white"
                  >
                    {h.asset}
                  </button>
                  <span className="font-mono text-[12px] tabular-nums text-zinc-400">
                    {fmtQty(h.amount, 8)}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </div>
    </section>
  );

  const chart = (
    <section className="relative min-h-0 flex-1 overflow-hidden bg-[#09090b]">
      <div className="absolute inset-0">
        <BtcChart key={symbol} timeframe="5" futuresSymbol={symbol} />
      </div>
    </section>
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 w-full flex-col overflow-hidden bg-[#09090b] text-zinc-200">
      <SpotDeskHeader
        symbol={symbol}
        baseAsset={baseAsset}
        quoteAsset={quoteAsset}
        last={last || mid}
        onSymbolChange={(next) => {
          router.replace(`/spot/${encodeURIComponent(normalizeSpotSymbol(next))}`);
        }}
        accountBadge={
          <span
            className={`rounded px-1 py-px text-[9px] font-bold uppercase tracking-wide ${
              isRealAccount
                ? "bg-amber-500/15 text-amber-400"
                : "bg-brand-500/15 text-brand-400"
            }`}
          >
            {isRealAccount ? "Real" : t(lang, "practice.demoBadge")}
          </span>
        }
        trailing={
          liveAccounts.length > 0 ? (
            <DeskAccountPicker
              accounts={liveAccounts}
              value={accountId}
              onChange={(id) => {
                setAccountId(id);
                const hit = liveAccounts.find((a) => a.id === id);
                if (hit) writeStoredTradingAccountId(hit.userId, id);
                void api
                  .patch(`/accounts/${id}`, { isActive: true })
                  .catch(() => undefined);
              }}
            />
          ) : null
        }
      />

      {liveAccounts.length === 0 && (
        <div className="shrink-0 border-b border-white/[0.06] bg-[#0c0c0e] p-3">
          <AccountSelector
            accounts={liveAccounts}
            onAccountChange={(acc) => setAccountId(acc?.id ?? null)}
          />
        </div>
      )}

      {isDesktop === null && (
        <div className="min-h-0 flex-1 bg-[#09090b]" aria-busy="true" />
      )}

      {isDesktop === true && (
        <div
          className="grid min-h-0 flex-1"
          style={{
            gridTemplateColumns: "minmax(0, 1fr) 260px 320px",
            gridTemplateRows: "minmax(0, 1fr) minmax(220px, 28%)",
            gridTemplateAreas: `
              "chart book ticket"
              "hold  hold ticket"
            `,
          }}
        >
          <div
            className="flex min-h-0 flex-col overflow-hidden border-e border-white/[0.06]"
            style={{ gridArea: "chart" }}
          >
            {chart}
          </div>
          <div
            className="flex min-h-0 flex-col overflow-hidden border-e border-white/[0.06]"
            style={{ gridArea: "book" }}
          >
            {orderBook}
          </div>
          <div
            className="flex min-h-0 flex-col overflow-hidden"
            style={{ gridArea: "ticket" }}
          >
            {ticket}
          </div>
          <div
            className="flex min-h-0 flex-col overflow-hidden border-t border-white/[0.06]"
            style={{ gridArea: "hold" }}
          >
            {holdingsPanel}
          </div>
        </div>
      )}

      {isDesktop === false && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="relative flex h-[42vh] min-h-[280px] shrink-0 flex-col border-b border-white/[0.06]">
            {chart}
          </div>
          <div className="shrink-0 border-b border-white/[0.06]">{ticket}</div>
          <div className="flex h-[280px] shrink-0 flex-col border-b border-white/[0.06]">
            {orderBook}
          </div>
          <div className="flex min-h-[200px] shrink-0 flex-col">
            {holdingsPanel}
          </div>
        </div>
      )}
    </div>
  );
}
