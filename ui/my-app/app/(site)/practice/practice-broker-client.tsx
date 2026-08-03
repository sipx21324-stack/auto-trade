"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AccountSelector from "@/components/AccountSelector";
import DeskChartPanel from "@/components/desk-chart/DeskChartPanel";
import DeskAccountPicker from "@/components/DeskAccountPicker";
import FuturesDeskHeader from "@/components/FuturesDeskHeader";
import { BulletChatLayer } from "@/components/bullet-chat/BulletChatLayer";
import { api } from "@/lib/api-client";
import {
  isCopyAccount,
  isFuturesDeskAccount,
  isPropAccount,
} from "@/lib/account-types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import { playTradeSound, unlockTradeSound } from "@/lib/trade-sound";
import {
  writeStoredTradingAccountId,
} from "@/lib/trading-account-storage";
import { useLivePrice } from "@/lib/useLivePrice";
import type { Account, Position } from "@/lib/types";

const MAX_LEVERAGE = 200;
const LEVERAGE_PRESETS = [1, 5, 10, 25, 50, 75, 100, 125, 150, 200] as const;
const MARGIN_PCTS = [25, 50, 75, 100] as const;

function normalizeFuturesSymbol(raw?: string | null) {
  const s = (raw ?? "").trim().toUpperCase();
  if (!s) return "BTC-SWAP-USDT";
  if (s.includes("-SWAP-")) return s;
  if (/^[A-Z0-9]+USDT$/.test(s)) {
    return `${s.replace(/USDT$/, "")}-SWAP-USDT`;
  }
  if (/^[A-Z0-9]+\/USDT$/.test(s)) {
    return `${s.split("/")[0]}-SWAP-USDT`;
  }
  return s.endsWith("-USDT") ? s : `${s}-SWAP-USDT`;
}

function toPositionSymbol(contract: string) {
  const base =
    contract.replace(/-SWAP-USDT$/i, "").replace(/USDT$/i, "") || "BTC";
  return `${base}/USDT`;
}

/** Position symbol (BNB/USDT) or contract → USDT-M contract. */
function toFuturesContract(symbol: string) {
  return normalizeFuturesSymbol(symbol);
}

function positionBaseAsset(symbol: string) {
  const s = String(symbol ?? "").toUpperCase();
  if (s.includes("/")) return s.split("/")[0] || "—";
  return s.replace(/-SWAP-USDT$/i, "").replace(/USDT$/i, "") || "—";
}

function positionMatchesContract(positionSymbol: string, contract: string) {
  const sym = String(positionSymbol ?? "").toUpperCase();
  const pos = toPositionSymbol(contract).toUpperCase();
  const bare = pos.replace("/", "");
  return (
    sym === pos ||
    sym === contract.toUpperCase() ||
    sym.replace("/", "") === bare ||
    toFuturesContract(sym) === contract.toUpperCase()
  );
}

type BookLevel = { price: number; qty: number };
type Depth = {
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  ts: number;
};

function fmtPrice(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: n >= 1000 ? 1 : 2,
  });
}

function fmtQty(n: number, max = 6) {
  if (!Number.isFinite(n) || n === 0) return "0";
  return n.toLocaleString(undefined, { maximumFractionDigits: max });
}

function fmtSigned(n: number, max = 2) {
  if (!Number.isFinite(n)) return "—";
  const abs = fmtQty(Math.abs(n), max);
  if (n > 0) return `+${abs}`;
  if (n < 0) return `-${abs}`;
  return abs;
}

/** Isolated-margin approx. (ignores fees / maintenance). */
function estLiqPrice(entry: number, side: "long" | "short", lev: number) {
  if (!(entry > 0) || !(lev >= 1)) return null;
  const buf = 1 / lev;
  return side === "long" ? entry * (1 - buf) : entry * (1 + buf);
}

function clampLeverage(n: number) {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_LEVERAGE, Math.max(1, Math.round(n)));
}

function sanitizeDecimal(raw: string) {
  const v = raw.replace(/[^0-9.]/g, "");
  const parts = v.split(".");
  return parts.length <= 2 ? v : `${parts[0]}.${parts.slice(1).join("")}`;
}

function parseOptionalPrice(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Offset mark by pct for SL/TP depending on side. */
function priceFromOffset(
  mid: number,
  side: "long" | "short",
  kind: "sl" | "tp",
  pct: number,
) {
  if (!(mid > 0) || !(pct > 0)) return null;
  const f = pct / 100;
  if (side === "long") {
    return kind === "sl" ? mid * (1 - f) : mid * (1 + f);
  }
  return kind === "sl" ? mid * (1 + f) : mid * (1 - f);
}

function formatPriceInput(n: number) {
  if (!(n > 0)) return "";
  if (n >= 1000) return n.toFixed(1);
  if (n >= 1) return n.toFixed(2);
  return n.toFixed(6);
}

function validateProtectiveLevels(
  side: "long" | "short",
  entry: number,
  sl: number | null,
  tp: number | null,
): string | null {
  if (!(entry > 0)) return null;
  if (side === "long") {
    if (sl != null && sl >= entry) return "sl_long";
    if (tp != null && tp <= entry) return "tp_long";
  } else {
    if (sl != null && sl <= entry) return "sl_short";
    if (tp != null && tp >= entry) return "tp_short";
  }
  return null;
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
    <ul className="flex flex-col font-mono text-[11px] leading-none tabular-nums">
      {levels.map((lv) => {
        const pct = maxQty > 0 ? Math.min(100, (lv.qty / maxQty) * 100) : 0;
        return (
          <li key={`${side}-${lv.price}`}>
            <div className="relative flex w-full items-center px-2.5 py-[5px]">
              <span
                aria-hidden
                className={`absolute inset-y-0 end-0 ${
                  side === "ask" ? "bg-loss-500/12" : "bg-brand-500/12"
                }`}
                style={{ width: `${pct}%` }}
              />
              <span
                className={`relative z-10 w-[42%] ${
                  side === "ask" ? "text-loss-500" : "text-brand-400"
                }`}
              >
                {fmtPrice(lv.price)}
              </span>
              <span className="relative z-10 w-[29%] text-end text-zinc-400">
                {fmtQty(lv.qty, 4)}
              </span>
              <span className="relative z-10 w-[29%] text-end text-zinc-500">
                {fmtQty(lv.price * lv.qty, 0)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function PanelHead({
  title,
  end,
}: {
  title: string;
  end?: React.ReactNode;
}) {
  return (
    <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#0a0a0c] px-3">
      <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
        {title}
      </span>
      {end}
    </div>
  );
}

export default function PracticeBrokerDesk({
  accounts,
  symbol: symbolProp,
  variant = "practice",
}: {
  accounts: Account[];
  /** Toobit contract e.g. ETH-SWAP-USDT */
  symbol?: string;
  /** practice = demo only; futures = real + demo wallets */
  variant?: "practice" | "futures";
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const allowReal = variant === "futures";
  const basePath = allowReal ? "/futures" : "/practice";
  // URL is source of truth (fixes hydration / client nav sticking on BTC).
  const futuresSymbol = normalizeFuturesSymbol(
    searchParams.get("symbol") || symbolProp,
  );
  const accountParam = Number(searchParams.get("accountId"));
  const requestedAccountId =
    Number.isFinite(accountParam) && accountParam > 0 ? accountParam : null;
  const positionSymbol = toPositionSymbol(futuresSymbol);
  const baseAsset = positionSymbol.split("/")[0] || "BTC";
  const mark = useLivePrice(futuresSymbol);
  const [side, setSide] = useState<"long" | "short">("long");
  const [leverage, setLeverage] = useState(10);
  const [sizeMode, setSizeMode] = useState<"margin" | "qty">("margin");
  const [marginStr, setMarginStr] = useState("");
  const [qtyStr, setQtyStr] = useState("");
  const [slStr, setSlStr] = useState("");
  const [tpStr, setTpStr] = useState("");
  const [levelDrafts, setLevelDrafts] = useState<
    Record<number, { sl: string; tp: string }>
  >({});
  const [savingLevelsId, setSavingLevelsId] = useState<number | null>(null);
  const deskTypes = useCallback(
    (a: Account) =>
      allowReal ? isFuturesDeskAccount(a.type) : a.type === "demo",
    [allowReal],
  );

  const [accountId, setAccountId] = useState<number | null>(() => {
    if (
      requestedAccountId != null &&
      accounts.some((a) => a.id === requestedAccountId)
    ) {
      return requestedAccountId;
    }
    const preferred =
      accounts.find((a) => a.isActive && isPropAccount(a.type)) ??
      accounts.find(
        (a) => a.isActive && (allowReal || a.type === "demo"),
      ) ??
      accounts.find((a) => isPropAccount(a.type)) ??
      accounts.find((a) => allowReal && a.type === "real") ??
      accounts.find((a) => a.type === "demo") ??
      accounts[0];
    return preferred?.id ?? null;
  });
  const [liveAccounts, setLiveAccounts] = useState(accounts);
  const [depth, setDepth] = useState<Depth | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [positionHistory, setPositionHistory] = useState<Position[]>([]);
  const [positionsTab, setPositionsTab] = useState<"open" | "history">("open");
  const [marksByContract, setMarksByContract] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [busy, setBusy] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [failedFundingAccountIds, setFailedFundingAccountIds] = useState<
    Set<number>
  >(() => new Set());

  const active = liveAccounts.find((a) => a.id === accountId) ?? null;
  const isRealAccount = active?.type === "real";
  const isPropDesk = isPropAccount(active?.type);
  const isCopyDesk = isCopyAccount(active?.type);
  const accountFundingFailed =
    accountId != null && failedFundingAccountIds.has(accountId);
  const accountTradingLocked = Boolean(
    active && (!active.isActive || accountFundingFailed),
  );
  const balanceUsdt = Number(active?.balance ?? 0);
  const mid =
    mark ?? depth?.bids[0]?.price ?? depth?.asks[0]?.price ?? 0;

  const marginInput = Number(marginStr) || 0;
  const qtyInput = Number(qtyStr) || 0;
  const notional =
    sizeMode === "margin"
      ? marginInput > 0 && leverage > 0
        ? marginInput * leverage
        : 0
      : qtyInput > 0 && mid > 0
        ? qtyInput * mid
        : 0;
  const qty =
    sizeMode === "margin"
      ? mid > 0 && notional > 0
        ? notional / mid
        : 0
      : qtyInput;
  const margin =
    sizeMode === "qty"
      ? qty > 0 && mid > 0 && leverage > 0
        ? (qty * mid) / leverage
        : 0
      : marginInput;
  const marginPct =
    balanceUsdt > 0 && margin > 0
      ? Math.min(100, (margin / balanceUsdt) * 100)
      : 0;
  const ticketLiq = estLiqPrice(mid, side, leverage);
  const ticketSl = parseOptionalPrice(slStr);
  const ticketTp = parseOptionalPrice(tpStr);

  function draftLevels(pos: Position) {
    return (
      levelDrafts[pos.id] ?? {
        sl:
          pos.stopLoss != null && Number(pos.stopLoss) > 0
            ? String(Number(pos.stopLoss))
            : "",
        tp:
          pos.takeProfit != null && Number(pos.takeProfit) > 0
            ? String(Number(pos.takeProfit))
            : "",
      }
    );
  }

  function setDraftLevel(
    posId: number,
    field: "sl" | "tp",
    value: string,
    pos: Position,
  ) {
    const base = draftLevels(pos);
    setLevelDrafts((prev) => ({
      ...prev,
      [posId]: { ...base, [field]: sanitizeDecimal(value) },
    }));
  }

  function applyTicketTpslPct(pct: number) {
    if (!(mid > 0)) return;
    const sl = priceFromOffset(mid, side, "sl", pct);
    const tp = priceFromOffset(mid, side, "tp", pct);
    setSlStr(sl != null ? formatPriceInput(sl) : "");
    setTpStr(tp != null ? formatPriceInput(tp) : "");
  }

  const refreshDepth = useCallback(async () => {
    try {
      const res = await api.get<Depth>("/toobit/market/depth", {
        params: { symbol: futuresSymbol, limit: 50 },
      });
      if (res.data) setDepth(res.data);
    } catch {
      /* keep last */
    }
  }, [futuresSymbol]);

  const refreshAccount = useCallback(async () => {
    try {
      const res = await api.get<Account[]>("/accounts");
      if (Array.isArray(res.data)) {
        setLiveAccounts(res.data.filter(deskTypes));
      }
    } catch {
      /* keep last */
    }
  }, [deskTypes]);

  const refreshPositions = useCallback(async () => {
    try {
      const res = await api.get<Position[]>("/positions");
      if (!Array.isArray(res.data)) return;
      const forAccount = res.data.filter(
        (p) => accountId == null || p.accountId === accountId,
      );
      // Show every open futures position for this account (all symbols).
      setPositions(forAccount.filter((p) => p.status === "open"));
      setPositionHistory(
        forAccount
          .filter((p) => p.status === "closed")
          .sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
          )
          .slice(0, 80),
      );
    } catch {
      /* keep last */
    }
  }, [accountId]);

  const refreshPositionMarks = useCallback(async (open: Position[]) => {
    const contracts = [
      ...new Set(
        open.map((p) => toFuturesContract(String(p.symbol ?? ""))).filter(Boolean),
      ),
    ];
    // Always include the active chart so mid/mark stay in sync.
    if (!contracts.includes(futuresSymbol)) contracts.push(futuresSymbol);
    if (contracts.length === 0) return;

    const next = new Map<string, number>();
    await Promise.all(
      contracts.map(async (contract) => {
        try {
          const res = await api.get<{ price?: string | number }>(
            "/toobit/market/mark-price",
            { params: { symbol: contract } },
          );
          const px = Number(res.data?.price);
          if (px > 0) next.set(contract, px);
        } catch {
          /* keep missing */
        }
      }),
    );
    if (next.size === 0) return;
    setMarksByContract((prev) => {
      const merged = new Map(prev);
      for (const [k, v] of next) merged.set(k, v);
      return merged;
    });
  }, [futuresSymbol]);

  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setDepth(null);
    setErr(null);
    setOk(null);
  }, [futuresSymbol]);

  useEffect(() => {
    setLiveAccounts(accounts);
  }, [accounts]);

  // Failed funding desks must never be re-activated via isActive patch.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await api.get<
          Array<{ accountId?: number | null; status?: string }>
        >("/funding/mine");
        if (!alive || !Array.isArray(res.data)) return;
        const ids = new Set<number>();
        for (const row of res.data) {
          if (
            row.status === "failed" &&
            row.accountId != null &&
            Number(row.accountId) > 0
          ) {
            ids.add(Number(row.accountId));
          }
        }
        setFailedFundingAccountIds(ids);
      } catch {
        /* ignore — backend still enforces */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const tryActivateAccount = useCallback(
    (id: number) => {
      if (failedFundingAccountIds.has(id)) return;
      void api
        .patch(`/accounts/${id}`, { isActive: true })
        .catch(() => undefined);
    },
    [failedFundingAccountIds],
  );

  // Deep-link from funding status: /futures?accountId=… selects prop desk.
  useEffect(() => {
    if (requestedAccountId == null) return;
    const hit = liveAccounts.find((a) => a.id === requestedAccountId);
    if (!hit) return;
    setAccountId(hit.id);
    writeStoredTradingAccountId(hit.userId, hit.id);
    tryActivateAccount(hit.id);
  }, [requestedAccountId, liveAccounts, tryActivateAccount]);

  useEffect(() => {
    const unlock = () => unlockTradeSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    void refreshDepth();
    const id = setInterval(() => void refreshDepth(), 2_500);
    return () => clearInterval(id);
  }, [refreshDepth]);

  useEffect(() => {
    void refreshAccount();
    void refreshPositions();
    const id = setInterval(() => {
      void refreshAccount();
      void refreshPositions();
    }, 5_000);
    return () => clearInterval(id);
  }, [refreshAccount, refreshPositions]);

  useEffect(() => {
    void refreshPositionMarks(positions);
    const id = setInterval(() => void refreshPositionMarks(positions), 3_000);
    return () => clearInterval(id);
  }, [positions, refreshPositionMarks]);

  const chartPositions = useMemo(
    () =>
      positions.filter((p) =>
        positionMatchesContract(String(p.symbol ?? ""), futuresSymbol),
      ),
    [positions, futuresSymbol],
  );

  const asksDesc = useMemo(() => {
    const asks = [...(depth?.asks ?? [])].sort((a, b) => a.price - b.price);
    return asks.slice(0, 11).reverse();
  }, [depth]);

  const bidsDesc = useMemo(() => {
    const bids = [...(depth?.bids ?? [])].sort((a, b) => b.price - a.price);
    return bids.slice(0, 11);
  }, [depth]);

  const maxQty = useMemo(() => {
    return [...asksDesc, ...bidsDesc].reduce((m, l) => Math.max(m, l.qty), 0);
  }, [asksDesc, bidsDesc]);

  const spread = useMemo(() => {
    const ask = depth?.asks?.[0]?.price;
    const bid = depth?.bids?.[0]?.price;
    if (!(ask && bid)) return null;
    return ask - bid;
  }, [depth]);

  const positionRows = useMemo(() => {
    return positions.map((pos) => {
      const entry = Number(pos.entryPrice);
      const q = Number(pos.quantity);
      const lev = Number(pos.leverage) || 1;
      const contract = toFuturesContract(String(pos.symbol ?? ""));
      const markPx =
        marksByContract.get(contract) ??
        (positionMatchesContract(String(pos.symbol ?? ""), futuresSymbol)
          ? mid
          : 0);
      const posMargin =
        entry > 0 && q > 0 && lev > 0 ? (q * entry) / lev : 0;
      const unreal =
        markPx > 0 && Number.isFinite(entry)
          ? (pos.side === "long" ? 1 : -1) * q * (markPx - entry)
          : null;
      const roe =
        unreal != null && posMargin > 0 ? (unreal / posMargin) * 100 : null;
      const liq = estLiqPrice(entry, pos.side, lev);
      const notionalPos = q * entry;
      return {
        pos,
        entry,
        q,
        lev,
        posMargin,
        unreal,
        roe,
        liq,
        notionalPos,
        markPx,
        base: positionBaseAsset(String(pos.symbol ?? "")),
        contract,
      };
    });
  }, [positions, mid, marksByContract, futuresSymbol]);

  const totalUnreal = useMemo(() => {
    return positionRows.reduce((s, r) => s + (r.unreal ?? 0), 0);
  }, [positionRows]);

  function setMarginPct(pct: number) {
    const m = Math.max(0, Math.floor(((balanceUsdt * pct) / 100) * 100) / 100);
    setMarginStr(m > 0 ? String(m) : "");
    if (mid > 0 && leverage > 0) {
      const q = (m * leverage) / mid;
      setQtyStr(q > 0 ? String(Number(q.toFixed(6))) : "");
    }
  }

  function switchSizeMode(mode: "margin" | "qty") {
    if (mode === sizeMode) return;
    if (mode === "qty") {
      setQtyStr(qty > 0 ? String(Number(qty.toFixed(6))) : "");
    } else {
      setMarginStr(margin > 0 ? String(Number(margin.toFixed(2))) : "");
    }
    setSizeMode(mode);
  }

  async function onOpen() {
    unlockTradeSound();
    setErr(null);
    setOk(null);
    if (accountId == null) {
      setErr(t(lang, "practice.needDemo"));
      return;
    }
    if (accountTradingLocked) {
      setErr(t(lang, "practice.accountFailed"));
      return;
    }
    if (!(margin > 0) || !(qty > 0) || !(mid > 0)) {
      setErr(t(lang, "practice.enterAmount"));
      return;
    }
    if (margin > balanceUsdt + 1e-8) {
      setErr(t(lang, "practice.insufficientMargin"));
      return;
    }
    const levelErr = validateProtectiveLevels(
      side,
      mid,
      ticketSl,
      ticketTp,
    );
    if (levelErr) {
      setErr(t(lang, `practice.levelErr.${levelErr}`));
      return;
    }
    setBusy(true);
    try {
      await api.post("/positions", {
        symbol: positionSymbol,
        side,
        orderType: "market",
        accountId,
        quantity: Number(qty.toFixed(8)),
        entryPrice: mid,
        leverage,
        ...(ticketSl != null ? { stopLoss: ticketSl } : {}),
        ...(ticketTp != null ? { takeProfit: ticketTp } : {}),
      });
      playTradeSound("open");
      setOk(
        t(lang, "practice.openOk", {
          side:
            side === "long"
              ? t(lang, "practice.long")
              : t(lang, "practice.short"),
          lev: leverage,
          qty: fmtQty(qty, 6),
          margin: fmtQty(margin, 2),
          price: fmtPrice(mid),
        }),
      );
      setMarginStr("");
      setQtyStr("");
      setSlStr("");
      setTpStr("");
      await Promise.all([refreshAccount(), refreshPositions()]);
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      )?.response?.data?.message;
      setErr(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "practice.tradeFail"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onClose(pos: Position) {
    unlockTradeSound();
    setErr(null);
    setClosingId(pos.id);
    const contract = toFuturesContract(String(pos.symbol ?? ""));
    const closePx =
      marksByContract.get(contract) ??
      (positionMatchesContract(String(pos.symbol ?? ""), futuresSymbol)
        ? mid
        : 0);
    try {
      await api.post(`/positions/${pos.id}/close`, {
        price: closePx > 0 ? closePx : undefined,
      });
      playTradeSound("close");
      setLevelDrafts((prev) => {
        if (!(pos.id in prev)) return prev;
        const next = { ...prev };
        delete next[pos.id];
        return next;
      });
      await Promise.all([refreshAccount(), refreshPositions()]);
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      )?.response?.data?.message;
      setErr(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "practice.closeFail"),
      );
    } finally {
      setClosingId(null);
    }
  }

  async function onSaveLevels(pos: Position) {
    unlockTradeSound();
    setErr(null);
    const draft = draftLevels(pos);
    const stopLoss = parseOptionalPrice(draft.sl);
    const takeProfit = parseOptionalPrice(draft.tp);
    const levelErr = validateProtectiveLevels(
      pos.side,
      Number(pos.entryPrice),
      stopLoss,
      takeProfit,
    );
    if (levelErr) {
      setErr(t(lang, `practice.levelErr.${levelErr}`));
      return;
    }
    setSavingLevelsId(pos.id);
    try {
      await api.patch(`/positions/${pos.id}`, {
        stopLoss,
        takeProfit,
      });
      setLevelDrafts((prev) => {
        if (!(pos.id in prev)) return prev;
        const next = { ...prev };
        delete next[pos.id];
        return next;
      });
      await refreshPositions();
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      )?.response?.data?.message;
      setErr(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "practice.levelsFail"),
      );
    } finally {
      setSavingLevelsId(null);
    }
  }

  const canSubmit =
    accountId != null &&
    !accountTradingLocked &&
    !busy &&
    margin > 0 &&
    margin <= balanceUsdt &&
    qty > 0 &&
    mid > 0;

  const orderBook = (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0c0c0e]">
      <PanelHead title={t(lang, "practice.orderBook")} />
      <div className="flex shrink-0 items-center px-2.5 py-1.5 text-[9px] font-medium uppercase tracking-wide text-zinc-600">
        <span className="w-[42%]">{t(lang, "practice.price")}</span>
        <span className="w-[29%] text-end">{t(lang, "practice.size")}</span>
        <span className="w-[29%] text-end">{t(lang, "practice.total")}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <BookRows levels={asksDesc} side="ask" maxQty={maxQty} />
        <div className="border-y border-white/[0.06] bg-[#111114] px-2.5 py-2">
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`font-mono text-[15px] font-semibold tabular-nums ${
                side === "long" ? "text-brand-400" : "text-loss-500"
              }`}
            >
              {fmtPrice(mid)}
            </span>
            <div className="text-end">
              <span className="block text-[9px] uppercase tracking-wide text-zinc-500">
                {t(lang, "practice.mark")}
              </span>
              {spread != null && (
                <span className="font-mono text-[9px] tabular-nums text-zinc-600">
                  Δ {fmtPrice(spread)}
                </span>
              )}
            </div>
          </div>
        </div>
        <BookRows levels={bidsDesc} side="bid" maxQty={maxQty} />
      </div>
    </section>
  );

  const ticket = (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0c0c0e]">
      <div className="grid shrink-0 grid-cols-2 gap-px bg-white/[0.06] p-px">
        <button
          type="button"
          onClick={() => {
            setSide("long");
            setErr(null);
            setOk(null);
          }}
          className={`h-10 text-[12px] font-bold uppercase tracking-wide transition ${
            side === "long"
              ? "bg-brand-500 text-[#09090b]"
              : "bg-[#0c0c0e] text-zinc-500 hover:bg-white/[0.03] hover:text-zinc-200"
          }`}
        >
          {t(lang, "practice.long")}
        </button>
        <button
          type="button"
          onClick={() => {
            setSide("short");
            setErr(null);
            setOk(null);
          }}
          className={`h-10 text-[12px] font-bold uppercase tracking-wide transition ${
            side === "short"
              ? "bg-loss-500 text-white"
              : "bg-[#0c0c0e] text-zinc-500 hover:bg-white/[0.03] hover:text-zinc-200"
          }`}
        >
          {t(lang, "practice.short")}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto scroll-thin p-3">
        {accountTradingLocked ? (
          <p className="rounded-md border border-loss-500/30 bg-loss-500/10 px-3 py-2 text-[12px] text-loss-400">
            {t(lang, "practice.accountFailed")}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600">
            {t(lang, "practice.orderType")}
          </span>
          <span className="rounded-sm bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-300">
            {t(lang, "practice.market")}
          </span>
        </div>

        {/* Leverage */}
        <div className="rounded-md border border-white/[0.07] bg-[#09090b]/80 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600">
              {t(lang, "practice.leverage")}
            </span>
            <div className="flex items-center gap-1">
              <input
                inputMode="numeric"
                value={leverage}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9]/g, "");
                  if (!raw) {
                    setLeverage(1);
                    return;
                  }
                  setLeverage(clampLeverage(Number(raw)));
                }}
                className="h-7 w-14 rounded border border-white/[0.1] bg-[#111114] px-1.5 text-center font-mono text-[12px] font-semibold tabular-nums text-white outline-none focus:border-brand-500/40"
              />
              <span className="text-[11px] font-semibold text-zinc-500">x</span>
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={MAX_LEVERAGE}
            step={1}
            value={leverage}
            onChange={(e) => setLeverage(clampLeverage(Number(e.target.value)))}
            className="w-full accent-brand-500"
          />
          <div className="mt-2 grid grid-cols-5 gap-1">
            {LEVERAGE_PRESETS.map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLeverage(lv)}
                className={`h-6 rounded-sm text-[10px] font-semibold tabular-nums transition ${
                  leverage === lv
                    ? "bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/35"
                    : "bg-white/[0.03] text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-300"
                }`}
              >
                {lv}x
              </button>
            ))}
          </div>
        </div>

        {/* Size mode + input */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="inline-flex rounded-sm border border-white/[0.08] bg-[#09090b] p-0.5">
              <button
                type="button"
                onClick={() => switchSizeMode("margin")}
                className={`h-6 rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                  sizeMode === "margin"
                    ? "bg-white/[0.1] text-white"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {t(lang, "practice.sizeMargin")}
              </button>
              <button
                type="button"
                onClick={() => switchSizeMode("qty")}
                className={`h-6 rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                  sizeMode === "qty"
                    ? "bg-white/[0.1] text-white"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {t(lang, "practice.sizeQty")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMarginPct(100)}
              className="text-[10px] font-medium text-brand-400 hover:underline"
            >
              {t(lang, "practice.available")} {fmtQty(balanceUsdt, 2)}
            </button>
          </div>

          <div className="rounded-md border border-white/[0.08] bg-[#09090b] px-2.5 py-2.5 focus-within:border-brand-500/35">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-zinc-600">
              <span>
                {sizeMode === "margin"
                  ? t(lang, "practice.margin")
                  : t(lang, "practice.qty")}
              </span>
              <span className="font-mono tabular-nums text-zinc-500">
                {sizeMode === "margin" ? "USDT" : baseAsset}
              </span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              {sizeMode === "margin" ? (
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={marginStr}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9.]/g, "");
                    // allow a single trailing/leading dot while typing
                    const parts = v.split(".");
                    const cleaned =
                      parts.length <= 2
                        ? v
                        : `${parts[0]}.${parts.slice(1).join("")}`;
                    setMarginStr(cleaned);
                    const m = Number(cleaned) || 0;
                    if (mid > 0 && leverage > 0) {
                      const q = (m * leverage) / mid;
                      setQtyStr(q > 0 ? String(Number(q.toFixed(6))) : "");
                    } else {
                      setQtyStr("");
                    }
                  }}
                  placeholder="0.00"
                  className="w-full bg-transparent text-[24px] font-semibold tabular-nums tracking-tight text-white outline-none placeholder:text-zinc-700"
                />
              ) : (
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={qtyStr}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^0-9.]/g, "");
                    const parts = v.split(".");
                    const cleaned =
                      parts.length <= 2
                        ? v
                        : `${parts[0]}.${parts.slice(1).join("")}`;
                    setQtyStr(cleaned);
                    const q = Number(cleaned) || 0;
                    if (mid > 0 && leverage > 0) {
                      const m = (q * mid) / leverage;
                      setMarginStr(m > 0 ? String(Number(m.toFixed(2))) : "");
                    } else {
                      setMarginStr("");
                    }
                  }}
                  placeholder="0.0000"
                  className="w-full bg-transparent text-[24px] font-semibold tabular-nums tracking-tight text-white outline-none placeholder:text-zinc-700"
                />
              )}
            </div>
            {sizeMode === "margin" && balanceUsdt > 0 && (
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={`h-full rounded-full transition-all ${
                    marginPct > 95
                      ? "bg-loss-500/80"
                      : side === "long"
                        ? "bg-brand-500/70"
                        : "bg-loss-500/70"
                  }`}
                  style={{ width: `${Math.min(100, marginPct)}%` }}
                />
              </div>
            )}
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1">
            {MARGIN_PCTS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setMarginPct(pct)}
                className="h-7 rounded-sm bg-white/[0.03] text-[11px] font-semibold tabular-nums text-zinc-400 transition hover:bg-white/[0.07] hover:text-zinc-200"
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <dl className="space-y-1.5 rounded-md border border-white/[0.06] bg-[#09090b]/50 px-2.5 py-2 text-[11px]">
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-500">{t(lang, "practice.notional")}</dt>
            <dd className="font-mono tabular-nums text-zinc-200">
              ≈ ${fmtQty(notional, 2)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-500">
              {sizeMode === "margin"
                ? t(lang, "practice.qty")
                : t(lang, "practice.margin")}
            </dt>
            <dd className="font-mono tabular-nums text-zinc-200">
              {sizeMode === "margin"
                ? `≈ ${fmtQty(qty, 6)} ${baseAsset}`
                : `≈ ${fmtQty(margin, 2)} USDT`}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-500">{t(lang, "practice.estPrice")}</dt>
            <dd className="font-mono tabular-nums text-zinc-200">
              {fmtPrice(mid)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-zinc-500">{t(lang, "practice.estLiq")}</dt>
            <dd className="font-mono tabular-nums text-amber-400/90">
              {ticketLiq != null ? fmtPrice(ticketLiq) : "—"}
            </dd>
          </div>
        </dl>

        {/* Take-profit / Stop-loss */}
        <div className="rounded-md border border-white/[0.07] bg-[#09090b]/80 p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600">
              {t(lang, "practice.tpsl")}
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 5].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={!(mid > 0)}
                  onClick={() => applyTicketTpslPct(pct)}
                  className="h-5 rounded-sm bg-white/[0.04] px-1.5 text-[10px] font-semibold tabular-nums text-zinc-400 transition hover:bg-white/[0.08] hover:text-zinc-200 disabled:opacity-40"
                >
                  {pct}%
                </button>
              ))}
              {(slStr || tpStr) && (
                <button
                  type="button"
                  onClick={() => {
                    setSlStr("");
                    setTpStr("");
                  }}
                  className="h-5 rounded-sm px-1.5 text-[10px] font-medium text-zinc-500 hover:text-zinc-300"
                >
                  {t(lang, "practice.clear")}
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wide text-loss-500/80">
                <span>{t(lang, "practice.stopLoss")}</span>
                <span className="font-mono normal-case text-zinc-600">SL</span>
              </span>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={slStr}
                onChange={(e) => setSlStr(sanitizeDecimal(e.target.value))}
                placeholder={
                  mid > 0
                    ? formatPriceInput(
                        priceFromOffset(mid, side, "sl", 1) ?? 0,
                      )
                    : "0.00"
                }
                className="h-9 w-full rounded-sm border border-white/[0.08] bg-[#111114] px-2 font-mono text-[13px] tabular-nums text-white outline-none placeholder:text-zinc-700 focus:border-loss-500/40"
              />
            </label>
            <label className="block">
              <span className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wide text-brand-400/80">
                <span>{t(lang, "practice.takeProfit")}</span>
                <span className="font-mono normal-case text-zinc-600">TP</span>
              </span>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={tpStr}
                onChange={(e) => setTpStr(sanitizeDecimal(e.target.value))}
                placeholder={
                  mid > 0
                    ? formatPriceInput(
                        priceFromOffset(mid, side, "tp", 1) ?? 0,
                      )
                    : "0.00"
                }
                className="h-9 w-full rounded-sm border border-white/[0.08] bg-[#111114] px-2 font-mono text-[13px] tabular-nums text-white outline-none placeholder:text-zinc-700 focus:border-brand-500/40"
              />
            </label>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-zinc-600">
            {side === "long"
              ? t(lang, "practice.tpslHintLong")
              : t(lang, "practice.tpslHintShort")}
          </p>
        </div>

        {err && (
          <p className="text-[11px] leading-snug text-loss-500" role="alert">
            {err}
          </p>
        )}
        {ok && (
          <p className="text-[11px] leading-snug text-brand-400" role="status">
            {ok}
          </p>
        )}

        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => void onOpen()}
          className={`mt-auto h-11 rounded-md text-[13px] font-bold uppercase tracking-wide transition disabled:cursor-not-allowed disabled:opacity-35 ${
            side === "long"
              ? "bg-brand-500 text-[#09090b] hover:bg-brand-400"
              : "bg-loss-500 text-white hover:brightness-110"
          }`}
        >
          {busy
            ? t(lang, "practice.submitting")
            : side === "long"
              ? t(lang, "practice.openLong", { lev: leverage })
              : t(lang, "practice.openShort", { lev: leverage })}
        </button>
      </div>
    </section>
  );

  const historyRealized = useMemo(() => {
    return positionHistory.reduce(
      (s, p) => s + (Number(p.realizedPnl) || 0),
      0,
    );
  }, [positionHistory]);

  const positionsPanel = (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0c0c0e]">
      <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0a0a0c] px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPositionsTab("open")}
            className={`inline-flex h-7 items-center rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
              positionsTab === "open"
                ? "bg-white/[0.08] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t(lang, "practice.positions")}
            <span className="ms-1.5 font-mono tabular-nums text-zinc-400">
              {positions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPositionsTab("history")}
            className={`inline-flex h-7 items-center rounded-sm px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
              positionsTab === "history"
                ? "bg-white/[0.08] text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t(lang, "practice.history")}
            <span className="ms-1.5 font-mono tabular-nums text-zinc-400">
              {positionHistory.length}
            </span>
          </button>
          <span className="ms-2 hidden text-[10px] uppercase tracking-wide text-zinc-600 sm:inline">
            {t(lang, "practice.isolated")} · USDT-M
          </span>
        </div>
        <div className="flex items-center gap-3">
          {positionsTab === "open" && positions.length > 0 && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-[9px] uppercase tracking-wide text-zinc-600">
                {t(lang, "practice.unrealized")}
              </span>
              <span
                className={`font-mono text-[12px] font-semibold tabular-nums ${
                  totalUnreal >= 0 ? "text-brand-400" : "text-loss-500"
                }`}
              >
                {fmtSigned(totalUnreal, 2)} USDT
              </span>
            </div>
          )}
          {positionsTab === "history" && positionHistory.length > 0 && (
            <div className="flex items-baseline gap-1.5">
              <span className="text-[9px] uppercase tracking-wide text-zinc-600">
                {t(lang, "practice.realized")}
              </span>
              <span
                className={`font-mono text-[12px] font-semibold tabular-nums ${
                  historyRealized >= 0 ? "text-brand-400" : "text-loss-500"
                }`}
              >
                {fmtSigned(historyRealized, 2)} USDT
              </span>
            </div>
          )}
        </div>
      </div>

      {positionsTab === "open" ? (
        positions.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-8">
            <p className="text-[12px] text-zinc-500">
              {t(lang, "practice.noPositions")}
            </p>
            <p className="text-[11px] text-zinc-700">
              {t(lang, "practice.noPositionsHint")}
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto scroll-thin">
            <table className="w-full min-w-[1100px] border-collapse text-start text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#111114] text-[9px] uppercase tracking-[0.06em] text-zinc-500">
                <tr className="border-b border-white/[0.06]">
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.contracts")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.size")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.entry")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.mark")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.margin")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.stopLoss")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.takeProfit")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.estLiq")}
                  </th>
                  <th className="px-3 py-2 font-medium">
                    {t(lang, "practice.pnl")} / {t(lang, "practice.roe")}
                  </th>
                  <th className="px-3 py-2 font-medium text-end">
                    {t(lang, "practice.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {positionRows.map(
                  ({
                    pos,
                    entry,
                    q,
                    lev,
                    posMargin,
                    unreal,
                    roe,
                    liq,
                    notionalPos,
                    markPx,
                    base,
                    contract,
                  }) => {
                    const positive = (unreal ?? 0) >= 0;
                    const symLabel = String(pos.symbol ?? positionSymbol);
                    const draft = draftLevels(pos);
                    const savedSl =
                      pos.stopLoss != null && Number(pos.stopLoss) > 0
                        ? Number(pos.stopLoss)
                        : null;
                    const savedTp =
                      pos.takeProfit != null && Number(pos.takeProfit) > 0
                        ? Number(pos.takeProfit)
                        : null;
                    const draftSl = parseOptionalPrice(draft.sl);
                    const draftTp = parseOptionalPrice(draft.tp);
                    const dirty =
                      draftSl !== savedSl ||
                      draftTp !== savedTp ||
                      (draft.sl.trim() === "") !== (savedSl == null) ||
                      (draft.tp.trim() === "") !== (savedTp == null);
                    const saving = savingLevelsId === pos.id;
                    const onActiveChart = positionMatchesContract(
                      String(pos.symbol ?? ""),
                      futuresSymbol,
                    );
                    return (
                      <tr
                        key={pos.id}
                        className="border-b border-white/[0.04] text-zinc-200 transition hover:bg-white/[0.025]"
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (onActiveChart) return;
                                router.replace(
                                  `${basePath}?symbol=${encodeURIComponent(contract)}`,
                                );
                              }}
                              className={`text-start font-medium tracking-wide transition ${
                                onActiveChart
                                  ? "text-brand-400"
                                  : "text-zinc-100 hover:text-white"
                              }`}
                              title={t(lang, "practice.switchSymbol")}
                            >
                              {symLabel}
                            </button>
                            <span className="flex items-center gap-1.5">
                              <span
                                className={`inline-flex h-5 items-center rounded-sm px-1.5 text-[10px] font-bold uppercase ${
                                  pos.side === "long"
                                    ? "bg-brand-500/15 text-brand-400"
                                    : "bg-loss-500/15 text-loss-500"
                                }`}
                              >
                                {pos.side === "long"
                                  ? t(lang, "practice.long")
                                  : t(lang, "practice.short")}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                                {lev}x
                              </span>
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono tabular-nums text-zinc-100">
                            {fmtQty(q, 6)}{" "}
                            <span className="text-zinc-500">{base}</span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-600">
                            ≈ ${fmtQty(notionalPos, 2)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums">
                          {fmtPrice(entry)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                          {markPx > 0 ? fmtPrice(markPx) : "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-300">
                          {fmtQty(posMargin, 2)}{" "}
                          <span className="text-zinc-600">USDT</span>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={draft.sl}
                            onChange={(e) =>
                              setDraftLevel(pos.id, "sl", e.target.value, pos)
                            }
                            placeholder="—"
                            className="h-8 w-[7.5rem] rounded-sm border border-loss-500/20 bg-[#09090b] px-2 font-mono text-[11px] tabular-nums text-loss-500 outline-none placeholder:text-zinc-700 focus:border-loss-500/50"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={draft.tp}
                            onChange={(e) =>
                              setDraftLevel(pos.id, "tp", e.target.value, pos)
                            }
                            placeholder="—"
                            className="h-8 w-[7.5rem] rounded-sm border border-brand-500/20 bg-[#09090b] px-2 font-mono text-[11px] tabular-nums text-brand-400 outline-none placeholder:text-zinc-700 focus:border-brand-500/50"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-amber-400/85">
                          {liq != null ? fmtPrice(liq) : "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <div
                            className={`font-mono text-[12px] font-semibold tabular-nums ${
                              positive ? "text-brand-400" : "text-loss-500"
                            }`}
                          >
                            {unreal == null
                              ? "—"
                              : `${fmtSigned(unreal, 2)} USDT`}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[10px] tabular-nums ${
                              positive
                                ? "text-brand-400/70"
                                : "text-loss-500/70"
                            }`}
                          >
                            {roe == null ? "—" : `${fmtSigned(roe, 2)}%`}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={!dirty || saving}
                              onClick={() => void onSaveLevels(pos)}
                              className="h-7 rounded-sm border border-brand-500/30 bg-brand-500/10 px-2.5 text-[11px] font-semibold text-brand-400 transition hover:bg-brand-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              {saving
                                ? "…"
                                : t(lang, "practice.saveLevels")}
                            </button>
                            <button
                              type="button"
                              disabled={closingId === pos.id}
                              onClick={() => void onClose(pos)}
                              className="h-7 rounded-sm border border-white/[0.1] bg-white/[0.02] px-2.5 text-[11px] font-semibold text-zinc-300 transition hover:border-loss-500/50 hover:bg-loss-500/10 hover:text-loss-500 disabled:opacity-50"
                            >
                              {closingId === pos.id
                                ? "…"
                                : t(lang, "practice.close")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
        )
      ) : positionHistory.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-8">
          <p className="text-[12px] text-zinc-500">
            {t(lang, "practice.noHistory")}
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto scroll-thin">
          <table className="w-full min-w-[900px] border-collapse text-start text-[12px]">
            <thead className="sticky top-0 z-10 bg-[#111114] text-[9px] uppercase tracking-[0.06em] text-zinc-500">
              <tr className="border-b border-white/[0.06]">
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.contracts")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.size")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.entry")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.closePrice")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.leverage")}
                </th>
                <th className="px-3 py-2 font-medium">
                  {t(lang, "practice.pnl")}
                </th>
                <th className="px-3 py-2 font-medium text-end">
                  {t(lang, "practice.closedAt")}
                </th>
              </tr>
            </thead>
            <tbody>
              {positionHistory.map((pos) => {
                const entry = Number(pos.entryPrice);
                const close = Number(pos.closePrice);
                const q = Number(pos.quantity);
                const pnl = Number(pos.realizedPnl);
                const positive = pnl >= 0;
                const base =
                  String(pos.symbol ?? "")
                    .split("/")[0]
                    ?.replace(/USDT$/i, "") || baseAsset;
                return (
                  <tr
                    key={pos.id}
                    className="border-b border-white/[0.04] text-zinc-200 transition hover:bg-white/[0.025]"
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium tracking-wide text-zinc-100">
                          {String(pos.symbol)}
                        </span>
                        <span
                          className={`inline-flex h-5 w-fit items-center rounded-sm px-1.5 text-[10px] font-bold uppercase ${
                            pos.side === "long"
                              ? "bg-brand-500/15 text-brand-400"
                              : "bg-loss-500/15 text-loss-500"
                          }`}
                        >
                          {pos.side === "long"
                            ? t(lang, "practice.long")
                            : t(lang, "practice.short")}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {fmtQty(q, 6)}{" "}
                      <span className="text-zinc-500">{base}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">
                      {fmtPrice(entry)}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-300">
                      {close > 0 ? fmtPrice(close) : "—"}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-zinc-400">
                      {Number(pos.leverage) || 1}x
                    </td>
                    <td
                      className={`px-3 py-2.5 font-mono text-[12px] font-semibold tabular-nums ${
                        positive ? "text-brand-400" : "text-loss-500"
                      }`}
                    >
                      {Number.isFinite(pnl)
                        ? `${fmtSigned(pnl, 2)} USDT`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono text-[11px] tabular-nums text-zinc-500">
                      {new Date(pos.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const chart = (
    <section className="relative h-full min-h-0 w-full flex-1 overflow-hidden bg-[#09090b]">
      <div className="absolute inset-0 flex h-full w-full flex-col">
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0 h-full w-full">
            <DeskChartPanel
              futuresSymbol={futuresSymbol}
              timeframe="5"
              positions={chartPositions}
              bids={depth?.bids ?? []}
              asks={depth?.asks ?? []}
              onTradeSide={(s) => setSide(s)}
            />
          </div>
        </div>
        {/* Spacer so chart never sits under bullet composer */}
        <div className="h-14 shrink-0" aria-hidden />
      </div>
      <BulletChatLayer symbol={futuresSymbol} />
    </section>
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-0 w-full flex-col overflow-hidden bg-[#09090b] text-zinc-200">
      <FuturesDeskHeader
        symbol={futuresSymbol}
        onSymbolChange={(next) => {
          const sym = normalizeFuturesSymbol(next);
          router.replace(`${basePath}?symbol=${encodeURIComponent(sym)}`);
        }}
        mark={mark}
        mid={mid}
        leverage={leverage}
        accountBadge={
          <span
            className={`rounded px-1 py-px text-[9px] font-bold uppercase tracking-wide ${
              isRealAccount
                ? "bg-amber-500/15 text-amber-400"
                : isCopyDesk
                  ? "bg-fuchsia-500/15 text-fuchsia-300"
                  : isPropDesk
                    ? "bg-sky-500/15 text-sky-300"
                    : active?.type === "autotrade"
                      ? "bg-violet-500/15 text-violet-300"
                      : "bg-brand-500/15 text-brand-400"
            }`}
          >
            {isRealAccount
              ? "Real"
              : isCopyDesk
                ? t(lang, "account.typeCopy")
                : isPropDesk
                  ? t(lang, "account.typeProp")
                  : active?.type === "autotrade"
                    ? t(lang, "account.typeAutotrade")
                    : t(lang, "practice.demoBadge")}
          </span>
        }
        trailing={
          <>
            {positions.length > 0 ? (
              <div className="hidden text-end lg:block">
                <p className="text-[9px] uppercase tracking-wider text-zinc-600">
                  uPnL
                </p>
                <p
                  className={`font-mono text-[12px] font-semibold tabular-nums ${
                    totalUnreal >= 0 ? "text-brand-400" : "text-loss-500"
                  }`}
                >
                  {fmtSigned(totalUnreal, 2)}
                </p>
              </div>
            ) : null}
            {liveAccounts.length > 0 ? (
              <DeskAccountPicker
                accounts={liveAccounts}
                value={accountId}
                onChange={(id) => {
                  setAccountId(id);
                  const hit = liveAccounts.find((a) => a.id === id);
                  if (hit) writeStoredTradingAccountId(hit.userId, id);
                  tryActivateAccount(id);
                }}
              />
            ) : null}
          </>
        }
      />

      {liveAccounts.length === 0 && (
        <div className="shrink-0 border-b border-white/[0.06] bg-[#0c0c0e] p-3">
          <AccountSelector
            accounts={liveAccounts}
            demoOnly={!allowReal}
            onAccountChange={(acc) => setAccountId(acc?.id ?? null)}
          />
        </div>
      )}

      {/* Wait for breakpoint — avoid dual-mount of chart */}
      {isDesktop === null && (
        <div className="min-h-0 flex-1 bg-[#09090b]" aria-busy="true" />
      )}

      {/* Desktop only */}
      {isDesktop === true && (
        <div
          className="grid min-h-0 flex-1"
          style={{
            gridTemplateColumns: "minmax(0, 1fr) 260px 320px",
            gridTemplateRows: "minmax(0, 1fr) minmax(260px, 30%)",
            gridTemplateAreas: `
              "chart book ticket"
              "pos   pos  ticket"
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
            style={{ gridArea: "pos" }}
          >
            {positionsPanel}
          </div>
        </div>
      )}

      {/* Mobile / tablet only */}
      {isDesktop === false && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="relative flex h-[42vh] min-h-[280px] shrink-0 flex-col border-b border-white/[0.06]">
            {chart}
          </div>
          <div className="shrink-0 border-b border-white/[0.06]">{ticket}</div>
          <div className="flex h-[300px] shrink-0 flex-col border-b border-white/[0.06]">
            {orderBook}
          </div>
          <div className="flex min-h-[220px] shrink-0 flex-col">
            {positionsPanel}
          </div>
        </div>
      )}
    </div>
  );
}
