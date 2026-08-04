"use client";

import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import SymbolSearch, {
  displayTicker,
  type SymbolSearchCategory,
} from "@/components/SymbolSearch";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";

type Props = {
  value: string;
  onChange: (symbol: string) => void;
  className?: string;
  /** compact = bordered search chip; desk = clean pair + chevron (terminal header) */
  variant?: "compact" | "desk";
  /** Override shown label for desk variant (e.g. BTCUSDT) */
  deskLabel?: string;
  initialCategory?: SymbolSearchCategory;
};

export type { SymbolSearchCategory };

export default function FuturesSymbolSearch({
  value,
  onChange,
  className = "",
  variant = "compact",
  deskLabel,
  initialCategory = "crypto",
}: Props) {
  const [open, setOpen] = useState(false);
  const contract = normalizeFuturesSymbol(value);

  const triggerLabel =
    variant === "desk"
      ? deskLabel || displayTicker(contract)
      : displayTicker(contract);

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
      <SymbolSearch
        open={open}
        onOpenChange={setOpen}
        onSelect={onChange}
        selectedSymbol={contract}
        initialCategory={initialCategory}
      />
    </>
  );
}
