"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Search, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { fmtMarketPct, fmtMarketPrice } from "@/lib/markets";
import { cn } from "@/lib/utils";

export type SymbolSearchCategory =
  | "all"
  | "crypto"
  | "metal"
  | "stock"
  | "forex"
  | "index"
  | "commodity";

export type SymbolSearchRow = {
  symbol: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  categories: string[];
  iconUrl: string | null;
  displayName: string | null;
  last: number | null;
  change24hPct: number | null;
  volumeQuote?: number | null;
};

const CATEGORIES: { id: SymbolSearchCategory; key: string }[] = [
  { id: "all", key: "symbolSearch.catAll" },
  { id: "crypto", key: "symbolSearch.catCrypto" },
  { id: "forex", key: "symbolSearch.catForex" },
  { id: "metal", key: "symbolSearch.catMetal" },
  { id: "stock", key: "symbolSearch.catStock" },
  { id: "index", key: "symbolSearch.catIndex" },
  { id: "commodity", key: "symbolSearch.catCommodity" },
];

const FETCH_SPECS: { assetClass?: string; limit: number }[] = [
  { limit: 500 },
  { assetClass: "crypto", limit: 200 },
  { assetClass: "forex", limit: 80 },
  { assetClass: "metal", limit: 40 },
  { assetClass: "commodity", limit: 40 },
  { assetClass: "stock", limit: 120 },
  { assetClass: "index", limit: 40 },
];

export function displayTicker(symbol: string) {
  const s = symbol.toUpperCase();
  if (s.endsWith("-SWAP-USDT")) {
    return `${s.replace(/-SWAP-USDT$/, "")}USDT.P`;
  }
  if (s.endsWith("-SWAP-USDC")) {
    return `${s.replace(/-SWAP-USDC$/, "")}USDC.P`;
  }
  if (s.endsWith("-USDT")) return `${s.replace(/-USDT$/, "")}USDT`;
  return s;
}

function pairLabel(row: SymbolSearchRow) {
  const base =
    row.underlying ||
    row.symbol.replace(/-SWAP-(USDT|USDC|USD)$/i, "").replace(/-USDT$/i, "");
  const quote = (row.quoteAsset || "USDT").toUpperCase();
  if ((row.assetClass || "").toLowerCase() === "forex") {
    const q = quote === "USDT" || quote === "USDC" ? "USD" : quote;
    return `${base}/${q}`;
  }
  return `${base}/${quote}`;
}

function descriptionFor(row: SymbolSearchRow) {
  if (row.displayName?.trim()) return row.displayName.trim();
  return `${pairLabel(row)} · Perpetual`;
}

/** Keep listed markets; drop USDC twin contracts only. */
function keepListed(row: SymbolSearchRow) {
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDC") return false;
  if (/-SWAP-USDC$/i.test(row.symbol)) return false;
  return Boolean(row.symbol);
}

function toneFor(assetClass: string) {
  switch (assetClass) {
    case "metal":
    case "commodity":
      return "#D4AF37";
    case "stock":
    case "index":
      return "#60a5fa";
    case "forex":
      return "#34d399";
    default:
      return "#F7931A";
  }
}

function AssetIcon({
  url,
  label,
  tone,
}: {
  url: string | null;
  label: string;
  tone: string;
}) {
  const [broken, setBroken] = useState(false);
  const initials =
    label.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  if (url && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={36}
        height={36}
        className="h-9 w-9 shrink-0 rounded-full bg-white/[0.04] object-cover ring-1 ring-white/[0.06]"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold ring-1 ring-white/[0.06]"
      style={{ backgroundColor: `${tone}22`, color: tone }}
    >
      {initials}
    </span>
  );
}

export type SymbolSearchProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (symbol: string) => void;
  selectedSymbol?: string;
  initialCategory?: SymbolSearchCategory;
  className?: string;
};

/**
 * Standard symbol search — loads the full exchange catalog once,
 * then filters by category + query on the client.
 */
export default function SymbolSearch({
  open,
  onOpenChange,
  onSelect,
  selectedSymbol,
  initialCategory = "all",
  className = "",
}: SymbolSearchProps) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<SymbolSearchCategory>(initialCategory);
  const [catalog, setCatalog] = useState<SymbolSearchRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const catsRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const loadedRef = useRef(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (open) setCat(initialCategory);
  }, [open, initialCategory]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const payloads = await Promise.all(
        FETCH_SPECS.map((s) =>
          api.get<{ rows?: SymbolSearchRow[] }>("/toobit/market/overview", {
            params: { status: "TRADING", ...s },
          }),
        ),
      );
      const bySymbol = new Map<string, SymbolSearchRow>();
      for (const res of payloads) {
        for (const r of res.data?.rows ?? []) {
          if (!keepListed(r)) continue;
          if (!bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
        }
      }
      const next = [...bySymbol.values()].sort((a, b) => {
        const va = a.volumeQuote ?? 0;
        const vb = b.volumeQuote ?? 0;
        return vb - va || a.symbol.localeCompare(b.symbol);
      });
      setCatalog(next);
      loadedRef.current = true;
    } catch {
      setCatalog([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!loadedRef.current || catalog.length === 0) {
      void loadCatalog();
    }
  }, [open, catalog.length, loadCatalog]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setQ("");
      setActiveIdx(0);
    }
  }, [open]);

  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return catalog.filter((r) => {
      if (cat !== "all" && (r.assetClass || "").toLowerCase() !== cat) {
        return false;
      }
      if (!needle) return true;
      const hay = [
        r.symbol,
        r.underlying,
        r.displayName ?? "",
        r.quoteAsset,
        pairLabel(r),
        displayTicker(r.symbol),
      ]
        .join(" ")
        .toUpperCase();
      return hay.includes(needle);
    });
  }, [catalog, cat, q]);

  useEffect(() => {
    setActiveIdx(0);
  }, [cat, q]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${activeIdx}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  function select(symbol: string) {
    onSelect(symbol);
    onOpenChange(false);
    setQ("");
  }

  function onInputKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = rows[activeIdx];
      if (hit) select(hit.symbol);
    }
  }

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div
          className={cn("fixed inset-0 z-[300] overflow-hidden", className)}
          dir={dir}
        >
          <motion.button
            type="button"
            aria-label={t(lang, "symbolSearch.close")}
            className="absolute inset-0 bg-[#050508]/80 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => onOpenChange(false)}
          />

          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center p-3"
            style={{
              paddingTop: "max(0.75rem, env(safe-area-inset-top))",
              paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.99 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto relative flex w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0c0c10] shadow-[0_24px_80px_-12px_rgba(0,0,0,0.85)]"
              style={{
                height: "min(640px, calc(100dvh - 1.5rem))",
                maxHeight: "calc(100dvh - 1.5rem)",
              }}
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(ellipse_70%_100%_at_50%_0%,rgba(4,172,121,0.12),transparent_70%)]" />

              <div className="relative flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3.5">
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="text-[16px] font-semibold tracking-tight text-white"
                  >
                    {t(lang, "symbolSearch.title")}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    CELORAX · {t(lang, "symbolSearch.perp")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.06] bg-white/[0.03] text-zinc-400 transition hover:border-white/12 hover:bg-white/[0.06] hover:text-white"
                  aria-label={t(lang, "symbolSearch.close")}
                >
                  <X size={17} />
                </button>
              </div>

              <div className="relative shrink-0 px-4 pb-2.5 pt-2">
                <label className="relative flex h-11 items-center rounded-xl border border-white/[0.1] bg-[#141418] px-3 transition focus-within:border-brand-500/50 focus-within:ring-2 focus-within:ring-brand-500/15">
                  <Search size={16} className="shrink-0 text-zinc-500" />
                  <input
                    ref={inputRef}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={onInputKeyDown}
                    placeholder={t(lang, "symbolSearch.placeholder")}
                    className="h-full w-full bg-transparent px-2.5 text-[14px] text-white outline-none placeholder:text-zinc-600"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {q ? (
                    <button
                      type="button"
                      onClick={() => setQ("")}
                      className="grid h-6 w-6 place-items-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
                      aria-label={t(lang, "symbolSearch.clear")}
                    >
                      <X size={14} />
                    </button>
                  ) : (
                    <kbd className="hidden shrink-0 rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 sm:inline">
                      Esc
                    </kbd>
                  )}
                </label>
              </div>

              <div className="relative shrink-0 border-b border-white/[0.06] pb-2.5">
                <div
                  ref={catsRef}
                  className="flex flex-nowrap gap-1.5 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  role="tablist"
                  aria-label={t(lang, "symbolSearch.title")}
                  onWheel={(e) => {
                    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                      e.currentTarget.scrollLeft += e.deltaY;
                    }
                  }}
                >
                  {CATEGORIES.map((c) => {
                    const active = cat === c.id;
                    const count =
                      c.id === "all"
                        ? catalog.length
                        : catalog.filter(
                            (r) => (r.assetClass || "").toLowerCase() === c.id,
                          ).length;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setCat(c.id)}
                        data-cat={c.id}
                        className={cn(
                          "shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition",
                          active
                            ? "bg-white text-[#0c0c10]"
                            : "bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:bg-white/[0.08] hover:text-zinc-200",
                        )}
                      >
                        {t(lang, c.key)}
                        {catalog.length > 0 ? (
                          <span
                            className={cn(
                              "ms-1.5 font-mono text-[10px] tabular-nums",
                              active ? "text-[#0c0c10]/55" : "text-zinc-600",
                            )}
                          >
                            {count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                ref={listRef}
                className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-thin"
                role="listbox"
              >
                {loading && catalog.length === 0 ? (
                  <div className="space-y-0 px-2 py-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 px-3 py-3"
                      >
                        <span className="h-9 w-9 animate-pulse rounded-full bg-white/[0.05]" />
                        <span className="h-4 flex-1 animate-pulse rounded bg-white/[0.04]" />
                        <span className="h-4 w-16 animate-pulse rounded bg-white/[0.04]" />
                      </div>
                    ))}
                  </div>
                ) : rows.length === 0 ? (
                  <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-white/[0.04] text-zinc-500 ring-1 ring-white/[0.06]">
                      <Search size={20} />
                    </span>
                    <p className="mt-4 text-[14px] font-medium text-zinc-300">
                      {t(lang, "symbolSearch.empty")}
                    </p>
                    <p className="mt-1.5 max-w-xs text-[12px] text-zinc-600">
                      {t(lang, "symbolSearch.hint")}
                    </p>
                    {q || cat !== "all" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQ("");
                          setCat("all");
                        }}
                        className="mt-5 rounded-lg bg-white/[0.06] px-3.5 py-2 text-[12px] font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
                      >
                        {t(lang, "symbolSearch.catAll")}
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <ul>
                    {rows.map((row, idx) => {
                      const selected = row.symbol === selectedSymbol;
                      const active = idx === activeIdx;
                      const ticker = displayTicker(row.symbol);
                      const tone = toneFor(row.assetClass);
                      const up = (row.change24hPct ?? 0) >= 0;
                      return (
                        <li key={row.symbol}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={selected}
                            data-idx={idx}
                            onMouseEnter={() => setActiveIdx(idx)}
                            onClick={() => select(row.symbol)}
                            className={cn(
                              "flex w-full items-center gap-3 border-b border-white/[0.04] px-4 py-3 text-start transition",
                              selected
                                ? "bg-brand-500/[0.08]"
                                : active
                                  ? "bg-white/[0.04]"
                                  : "hover:bg-white/[0.03]",
                            )}
                          >
                            <AssetIcon
                              url={row.iconUrl}
                              label={row.underlying || ticker}
                              tone={tone}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-[14px] font-semibold text-white">
                                  {ticker}
                                </span>
                                <span
                                  className="shrink-0 rounded-sm px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                                  style={{
                                    backgroundColor: `${tone}18`,
                                    color: tone,
                                  }}
                                >
                                  {row.assetClass || "crypto"}
                                </span>
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-zinc-500">
                                {descriptionFor(row)}
                              </span>
                            </span>
                            <span className="shrink-0 text-end">
                              <span className="block font-mono text-[13px] tabular-nums text-zinc-200">
                                {fmtMarketPrice(row.last)}
                              </span>
                              <span
                                className={cn(
                                  "mt-0.5 inline-flex font-mono text-[11px] font-semibold tabular-nums",
                                  row.change24hPct == null
                                    ? "text-zinc-600"
                                    : up
                                      ? "text-brand-400"
                                      : "text-loss-500",
                                )}
                              >
                                {fmtMarketPct(row.change24hPct)}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.06] bg-[#0a0a0d] px-4 py-2.5">
                <p className="text-[11px] text-zinc-600">
                  {t(lang, "symbolSearch.hint")}
                </p>
                <p className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                  {rows.length}
                  {catalog.length ? ` / ${catalog.length}` : ""}
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
