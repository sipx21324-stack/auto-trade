"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AccountSelector from "@/components/AccountSelector";
import DeskAccountPicker from "@/components/DeskAccountPicker";
import FuturesDeskHeader from "@/components/FuturesDeskHeader";
import {
  DeskRuntimeProvider,
  type DeskRuntime,
} from "@/components/workspace/desk/DeskRuntimeContext";
import MarketGateway from "@/components/workspace/desk/MarketGateway";
import WorkspaceHost from "@/components/workspace/engine/WorkspaceHost";
import ChartWidget from "@/components/workspace/widgets/ChartWidget";
import OrderBookWidget from "@/components/workspace/widgets/OrderBookWidget";
import TicketWidget from "@/components/workspace/widgets/TicketWidget";
import PositionsWidget from "@/components/workspace/widgets/PositionsWidget";
import MyAiStrategiesStrip from "@/components/desk-trade/MyAiStrategiesStrip";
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
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import { useLivePrice } from "@/lib/useLivePrice";
import type { Account, Position } from "@/lib/types";
import { useTerminalStore } from "@/stores/terminalStore";
import { useMarketStore } from "@/stores/marketStore";
import { useOrderStore } from "@/stores/orderStore";
import { useWalletStore } from "@/stores/walletStore";

const MAX_LEVERAGE = 200;
const LEVERAGE_PRESETS = [1, 5, 10, 25, 50, 75, 100, 125, 150, 200] as const;
const MARGIN_PCTS = [25, 50, 75, 100] as const;

function toPositionSymbol(contract: string) {
  const base =
    contract
      .replace(/-SWAP-(USDT|USDC|USD)$/i, "")
      .replace(/-(USDT|USDC|USD)$/i, "")
      .replace(/(USDT|USDC|USD)$/i, "") || "BTC";
  return `${base}/USDT`;
}

/** Position symbol (BNB/USDT) or contract → USDT-M contract. */
function toFuturesContract(symbol: string) {
  return normalizeFuturesSymbol(symbol);
}

function positionBaseAsset(symbol: string) {
  const s = String(symbol ?? "").toUpperCase();
  if (s.includes("/")) return s.split("/")[0] || "—";
  return (
    s
      .replace(/-SWAP-(USDT|USDC|USD)$/i, "")
      .replace(/-(USDT|USDC|USD)$/i, "")
      .replace(/(USDT|USDC|USD)$/i, "") || "—"
  );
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
  const liveMark = useLivePrice(futuresSymbol);
  const storeMark = useMarketStore((s) => s.mark);
  const storeLast = useMarketStore((s) => s.last);
  const storeMid = useMarketStore((s) => s.mid);
  const storeDepth = useMarketStore((s) => s.depth);
  const storeTrades = useMarketStore((s) => s.trades);
  const storeTicker = useMarketStore((s) => s.ticker);
  const mark =
    storeMark != null && storeMark > 0 ? storeMark : liveMark;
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
  const [aiStrategyRefresh, setAiStrategyRefresh] = useState(0);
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

  // Prefer last print / book mid — venue mark alone barely moves
  const bookBid =
    storeDepth?.bids?.[0]?.price ?? depth?.bids?.[0]?.price ?? 0;
  const bookAsk =
    storeDepth?.asks?.[0]?.price ?? depth?.asks?.[0]?.price ?? 0;
  const bookMid =
    bookBid > 0 && bookAsk > 0
      ? (bookBid + bookAsk) / 2
      : bookBid || bookAsk || 0;
  const liveLast =
    storeLast != null && storeLast > 0
      ? storeLast
      : storeTicker?.last != null && storeTicker.last > 0
        ? storeTicker.last
        : 0;
  const mid =
    storeMid > 0
      ? storeMid
      : liveLast || bookMid || (mark != null && mark > 0 ? mark : 0) || 0;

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

  // Mirror gateway depth into local state once per ts; REST fallback if quiet
  useEffect(() => {
    if (storeDepth) {
      setDepth((prev) => {
        if (
          prev &&
          prev.ts === storeDepth.ts &&
          prev.bids === storeDepth.bids &&
          prev.asks === storeDepth.asks
        ) {
          return prev;
        }
        return {
          symbol: futuresSymbol,
          bids: storeDepth.bids,
          asks: storeDepth.asks,
          ts: storeDepth.ts,
        };
      });
      return;
    }
    let alive = true;
    const fallback = async () => {
      try {
        const res = await api.get<Depth>("/toobit/market/depth", {
          params: { symbol: futuresSymbol, limit: 50 },
        });
        if (alive && res.data) setDepth(res.data);
      } catch {
        /* keep last */
      }
    };
    void fallback();
    const id = setInterval(() => void fallback(), 8_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [futuresSymbol, storeDepth]);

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
    const id = setInterval(() => void refreshPositionMarks(positions), 8_000);
    return () => clearInterval(id);
  }, [positions, refreshPositionMarks]);

  // Push live mark for the active chart into the marks map
  useEffect(() => {
    if (!(mark != null && mark > 0)) return;
    setMarksByContract((prev) => {
      if (prev.get(futuresSymbol) === mark) return prev;
      const next = new Map(prev);
      next.set(futuresSymbol, mark);
      return next;
    });
  }, [mark, futuresSymbol]);

  const chartPositions = useMemo(
    () =>
      positions.filter((p) =>
        positionMatchesContract(String(p.symbol ?? ""), futuresSymbol),
      ),
    [positions, futuresSymbol],
  );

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
    if (mid > 0 && leverage > 0 && m > 0) {
      const q = (m * leverage) / mid;
      setQtyStr(q > 0 ? String(Number(q.toFixed(6))) : "");
    } else {
      setQtyStr("");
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

  async function onOpen(forcedSide?: "long" | "short") {
    const tradeSide = forcedSide ?? side;
    if (forcedSide) setSide(forcedSide);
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
      tradeSide,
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
        side: tradeSide,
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
            tradeSide === "long"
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

  const historyRealized = useMemo(() => {
    return positionHistory.reduce(
      (s, p) => s + (Number(p.realizedPnl) || 0),
      0,
    );
  }, [positionHistory]);

  // Sync desk state into Zustand stores (widgets + future consumers)
  useEffect(() => {
    useTerminalStore.getState().hydrate({
      symbol: futuresSymbol,
      accountId,
      leverage,
      basePath,
      variant,
    });
  }, [futuresSymbol, accountId, leverage, basePath, variant]);

  // REST depth only — never write mid/mark back (avoids store feedback loops)
  useEffect(() => {
    if (!depth || storeDepth) return;
    useMarketStore.getState().patch({
      depth: { bids: depth.bids, asks: depth.asks, ts: depth.ts },
    });
  }, [depth, storeDepth]);

  useEffect(() => {
    useOrderStore.getState().hydrate({
      side,
      sizeMode,
      marginStr,
      qtyStr,
      slStr,
      tpStr,
      busy,
      err,
      ok,
    });
  }, [side, sizeMode, marginStr, qtyStr, slStr, tpStr, busy, err, ok]);

  useEffect(() => {
    useWalletStore.getState().hydrate({
      accounts: liveAccounts,
      activeAccountId: accountId,
      balanceUsdt,
      tradingLocked: accountTradingLocked,
    });
  }, [liveAccounts, accountId, balanceUsdt, accountTradingLocked]);

  const deskRuntime: DeskRuntime = {
    lang,
    futuresSymbol,
    basePath,
    baseAsset,
    positionSymbol,
    mid,
    mark,
    bids: depth?.bids ?? storeDepth?.bids ?? [],
    asks: depth?.asks ?? storeDepth?.asks ?? [],
    trades: storeTrades ?? [],
    chartPositions,
    positions,
    positionHistory,
    positionRows,
    positionsTab,
    setPositionsTab,
    totalUnreal,
    historyRealized,
    levelDrafts,
    draftLevels,
    setDraftLevel,
    savingLevelsId,
    closingId,
    onClose: (pos) => void onClose(pos),
    onSaveLevels: (pos) => void onSaveLevels(pos),
    onSelectSymbol: (next) => {
      const sym = normalizeFuturesSymbol(next);
      router.replace(`${basePath}?symbol=${encodeURIComponent(sym)}`);
    },
    side,
    setSide,
    leverage,
    setLeverage,
    sizeMode,
    switchSizeMode,
    marginStr,
    setMarginStr,
    qtyStr,
    setQtyStr,
    setMarginPct,
    margin,
    qty,
    notional,
    ticketLiq,
    slStr,
    setSlStr,
    tpStr,
    setTpStr,
    applyTicketTpslPct,
    sanitizeDecimal,
    formatPriceInput,
    priceFromOffset,
    clampLeverage,
    err,
    ok,
    busy,
    canSubmit,
    accountTradingLocked,
    accountId,
    balanceUsdt,
    onOpen: () => void onOpen(),
    onOpenSide: (s) => void onOpen(s),
    onStrategyArmed: () => setAiStrategyRefresh((n) => n + 1),
    fmtQty,
    fmtPrice,
    fmtSigned,
    labels: {
      market: {
        orderBook: t(lang, "practice.orderBook"),
        trades: t(lang, "practice.marketTrades"),
        movers: t(lang, "practice.marketMovers"),
        price: t(lang, "practice.price"),
        qty: t(lang, "practice.size"),
        total: t(lang, "practice.total"),
        mark: t(lang, "practice.mark"),
        time: t(lang, "practice.tradeTime"),
        moversEmpty: t(lang, "practice.moversEmpty"),
        trading: t(lang, "practice.moversTrading"),
        filterAll: t(lang, "practice.moversAll"),
        filterPullback: t(lang, "practice.moversPullback"),
        filterRally: t(lang, "practice.moversRally"),
        filterNewHigh: t(lang, "practice.moversNewHigh"),
        filterNewLow: t(lang, "practice.moversNewLow"),
      },
      trade: {
        tradeTab: t(lang, "practice.tradeTab"),
        aiTab: t(lang, "practice.aiTab"),
        openMode: t(lang, "practice.openMode"),
        closeMode: t(lang, "practice.closeMode"),
        market: t(lang, "practice.market"),
        available: t(lang, "practice.available"),
        deposit: t(lang, "practice.deposit"),
        sizeMargin: t(lang, "practice.sizeMargin"),
        sizeQty: t(lang, "practice.sizeQty"),
        margin: t(lang, "practice.margin"),
        marginShort: t(lang, "practice.marginShort"),
        qty: t(lang, "practice.qty"),
        stopLoss: t(lang, "practice.stopLoss"),
        takeProfit: t(lang, "practice.takeProfit"),
        estPrice: t(lang, "practice.estPrice"),
        estLiq: t(lang, "practice.estLiq"),
        submitting: t(lang, "practice.submitting"),
        openLongBtn: t(lang, "practice.openLongBtn"),
        openShortBtn: t(lang, "practice.openShortBtn"),
        accountFailed: t(lang, "practice.accountFailed"),
        wallet: t(lang, "practice.wallet"),
        lowBalance: t(lang, "practice.lowBalance"),
        aiPopular: t(lang, "practice.aiPopular"),
        aiCreateNow: t(lang, "practice.aiCreateNow"),
        aiCreateStrategy: t(lang, "practice.aiCreateStrategy"),
        aiRefresh: t(lang, "practice.aiRefresh"),
        aiApply: t(lang, "practice.aiApply"),
        aiInsight: t(lang, "practice.aiInsight"),
        aiPolicy: t(lang, "practice.aiPolicy"),
        aiLoading: t(lang, "practice.aiLoading"),
      },
      positions: {},
    },
    accounts: liveAccounts,
  };

  return (
    <DeskRuntimeProvider value={deskRuntime}>
      <MarketGateway symbol={futuresSymbol} />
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

        {isDesktop === null && (
          <div className="min-h-0 flex-1 bg-[#09090b]" aria-busy="true" />
        )}

        <MyAiStrategiesStrip lang={lang} refreshKey={aiStrategyRefresh} />

        {isDesktop === true && (
          <WorkspaceHost showToolbar enableMarketGateway={false} />
        )}

        {isDesktop === false && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div className="relative flex h-[42vh] min-h-[280px] shrink-0 flex-col border-b border-white/[0.06]">
              <ChartWidget />
            </div>
            <div className="shrink-0 border-b border-white/[0.06]">
              <TicketWidget />
            </div>
            <div className="flex h-[300px] shrink-0 flex-col border-b border-white/[0.06]">
              <OrderBookWidget />
            </div>
            <div className="flex min-h-[220px] shrink-0 flex-col">
              <PositionsWidget />
            </div>
          </div>
        )}
      </div>
    </DeskRuntimeProvider>
  );
}
