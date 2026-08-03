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
import { ChevronDown, Search, X } from "lucide-react";
import { api } from "@/lib/api-client";

export type SymbolSearchCategory =
  | "all"
  | "crypto"
  | "metal"
  | "stock"
  | "forex"
  | "index"
  | "commodity";

type MarketRow = {
  symbol: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  categories: string[];
  iconUrl: string | null;
  displayName: string | null;
  last: number | null;
  change24hPct: number | null;
};

const CATS: { id: SymbolSearchCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "crypto", label: "Crypto" },
  { id: "metal", label: "Metals" },
  { id: "stock", label: "Stocks" },
  { id: "forex", label: "Forex" },
  { id: "index", label: "Indices" },
  { id: "commodity", label: "Commodities" },
];

function displayTicker(symbol: string) {
  const s = symbol.toUpperCase();
  if (s.endsWith("-SWAP-USDT")) {
    return `${s.replace(/-SWAP-USDT$/, "")}USDT.P`;
  }
  if (s.endsWith("-SWAP-USDC")) {
    return `${s.replace(/-SWAP-USDC$/, "")}USDC.P`;
  }
  return s;
}

function descriptionFor(row: MarketRow) {
  if (row.displayName?.trim()) return row.displayName.trim();
  const base = row.underlying || row.symbol.replace(/-SWAP-.*$/i, "");
  const quote = (row.quoteAsset || "USDT").toUpperCase();
  return `${base} / ${quote} PERPETUAL CONTRACT`;
}

function isUsdtLinear(row: MarketRow) {
  const q = (row.quoteAsset ?? "").toUpperCase();
  if (q === "USDT") return true;
  return /-SWAP-USDT$/i.test(row.symbol) && !/-SWAP-USDC$/i.test(row.symbol);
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

type Props = {
  value: string;
  onChange: (symbol: string) => void;
  className?: string;
  /** compact = bordered search chip; desk = clean pair + chevron (terminal header) */
  variant?: "compact" | "desk";
  /** Override shown label for desk variant (e.g. BTCUSDT) */
  deskLabel?: string;
};

export default function FuturesSymbolSearch({
  value,
  onChange,
  className = "",
  variant = "compact",
  deskLabel,
}: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<SymbolSearchCategory>("crypto");
  const [rows, setRows] = useState<MarketRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setMounted(true), []);

  const load = useCallback(async (query: string, category: SymbolSearchCategory) => {
    setLoading(true);
    try {
      const res = await api.get<{ rows?: MarketRow[] }>("/toobit/market/overview", {
        params: {
          status: "TRADING",
          limit: 120,
          ...(category !== "all" ? { assetClass: category } : {}),
          ...(query.trim() ? { q: query.trim() } : {}),
        },
      });
      const next = (res.data?.rows ?? []).filter(isUsdtLinear);
      setRows(next);
      setActiveIdx(0);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void load(q, cat);
    }, q.trim() ? 180 : 0);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [open, q, cat, load]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => rows, [rows]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${activeIdx}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  function select(symbol: string) {
    onChange(symbol);
    setOpen(false);
    setQ("");
  }

  function onInputKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = filtered[activeIdx];
      if (hit) select(hit.symbol);
    }
  }

  const triggerLabel =
    variant === "desk"
      ? deskLabel ||
        value.replace(/-SWAP-USDT$/i, "USDT").replace(/-SWAP-USDC$/i, "USDC")
      : displayTicker(value);

  const modal =
    open && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[80] flex items-start justify-center px-3 pt-[8vh] sm:pt-[10vh]">
            <button
              type="button"
              aria-label="Close"
              className="absolute inset-0 bg-[#050508]"
              onClick={() => setOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="relative z-[1] flex max-h-[min(720px,80vh)] w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0c0c10] shadow-2xl shadow-black/80"
            >
              <div className="flex items-center justify-between bg-[#0c0c10] px-4 pb-1 pt-3.5">
                <h2
                  id={titleId}
                  className="text-[15px] font-semibold tracking-tight text-[#e8eaf0]"
                >
                  Symbol search
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid h-8 w-8 place-items-center rounded-md text-[#9aa0b0] transition hover:bg-[#1a1a22] hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="bg-[#0c0c10] px-3 pb-2 pt-1">
                <label className="relative flex h-11 items-center rounded-lg border border-white/15 bg-[#16161c] px-3 focus-within:border-[#2962ff]">
                  <Search size={16} className="shrink-0 text-[#9aa0b0]" />
                  <input
                    ref={inputRef}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={onInputKeyDown}
                    placeholder="Search"
                    className="h-full w-full bg-transparent px-2.5 text-[14px] text-white outline-none placeholder:text-[#6b7180]"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {q ? (
                    <button
                      type="button"
                      onClick={() => setQ("")}
                      className="grid h-6 w-6 place-items-center rounded text-[#9aa0b0] hover:text-white"
                      aria-label="Clear"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </label>
              </div>

              <div className="flex gap-1.5 overflow-x-auto bg-[#0c0c10] px-3 pb-2.5 scrollbar-none">
                {CATS.map((c) => {
                  const active = cat === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCat(c.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition ${
                        active
                          ? "bg-[#e8eaf0] text-[#0c0c10]"
                          : "bg-[#1a1a22] text-[#c4c8d4] hover:bg-[#24242e]"
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 border-b border-white/10 bg-[#0c0c10] px-3 pb-2 text-[11px] text-[#9aa0b0]">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#1a1a22] px-2 py-1 font-medium text-[#c4c8d4]">
                  CELORAX
                  <button
                    type="button"
                    className="text-[#9aa0b0] hover:text-white"
                    aria-hidden
                    tabIndex={-1}
                  >
                    <X size={11} />
                  </button>
                </span>
                <span className="rounded-md bg-[#1a1a22] px-2 py-1">
                  Perpetual
                </span>
              </div>

              <div
                ref={listRef}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#0c0c10]"
                role="listbox"
              >
                {loading && filtered.length === 0 ? (
                  <p className="px-4 py-10 text-center text-[13px] text-[#9aa0b0]">
                    Loading…
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="px-4 py-10 text-center text-[13px] text-[#9aa0b0]">
                    No symbols found
                  </p>
                ) : (
                  filtered.map((row, idx) => {
                    const selected = row.symbol === value;
                    const active = idx === activeIdx;
                    const ticker = displayTicker(row.symbol);
                    const tone = toneFor(row.assetClass);
                    const tags = [
                      "swap",
                      row.assetClass,
                      ...(row.categories ?? []).slice(0, 2),
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <button
                        key={row.symbol}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-idx={idx}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => select(row.symbol)}
                        className={`flex w-full items-center gap-3 border-b border-white/5 px-3 py-2.5 text-start transition ${
                          selected
                            ? "bg-[#152038]"
                            : active
                              ? "bg-[#16161c]"
                              : "bg-[#0c0c10] hover:bg-[#16161c]"
                        }`}
                      >
                        {row.iconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.iconUrl}
                            alt=""
                            width={28}
                            height={28}
                            className="h-7 w-7 shrink-0 rounded-full bg-white/[0.04] object-cover"
                          />
                        ) : (
                          <span
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[9px] font-bold"
                            style={{
                              backgroundColor: `${tone}33`,
                              color: tone,
                            }}
                          >
                            {(row.underlying || ticker).slice(0, 2)}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[#2962ff]">
                            {ticker}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-[#9aa0b0]">
                            {descriptionFor(row)}
                          </span>
                        </span>
                        <span className="hidden max-w-[9rem] shrink-0 truncate text-end text-[10px] text-[#6b7180] sm:block">
                          {tags}
                        </span>
                        <span className="shrink-0 text-[11px] font-medium text-[#c4c8d4]">
                          CELORAX
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <p className="border-t border-white/10 bg-[#0c0c10] px-3 py-2.5 text-center text-[11px] text-[#6b7180]">
                Search by ticker, base asset, or name
              </p>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {variant === "desk" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`group inline-flex max-w-[min(100vw-10rem,220px)] items-center gap-1 rounded-md py-0.5 pe-1 ps-0.5 outline-none transition hover:bg-white/[0.04] focus-visible:ring-1 focus-visible:ring-brand-500/40 ${className}`}
          title="Symbol search"
        >
          <span className="truncate text-[15px] font-semibold tracking-tight text-white">
            {triggerLabel}
          </span>
          <ChevronDown
            size={14}
            className="shrink-0 text-zinc-500 transition group-hover:text-zinc-300"
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`group inline-flex h-8 max-w-[min(100vw-8rem,260px)] items-center gap-1.5 rounded-sm border border-white/[0.1] bg-[#111114] pe-2 ps-2.5 text-[12px] font-semibold tracking-wide text-white outline-none transition hover:border-white/25 hover:bg-[#16161a] focus-visible:border-brand-500/40 ${className}`}
          title="Symbol search"
        >
          <Search
            size={13}
            className="shrink-0 text-zinc-500 transition group-hover:text-zinc-300"
          />
          <span className="min-w-0 truncate">{triggerLabel}</span>
          <ChevronDown size={13} className="shrink-0 text-zinc-500" />
        </button>
      )}
      {modal}
    </>
  );
}
