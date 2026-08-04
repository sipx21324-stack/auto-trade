"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import {
  type MoverKind,
  type MoverRow,
  classifyMovers,
  fmtBookPrice,
} from "./types";

type FilterId = "all" | MoverKind;

const FILTERS: { id: FilterId; labelKey: string; fallback: string }[] = [
  { id: "all", labelKey: "all", fallback: "All" },
  { id: "pullback", labelKey: "pullback", fallback: "Pullback" },
  { id: "rally", labelKey: "rally", fallback: "Rally" },
  { id: "newHigh", labelKey: "newHigh", fallback: "New High" },
  { id: "newLow", labelKey: "newLow", fallback: "New Low" },
];

function eventLabel(
  kind: MoverKind,
  labels: {
    pullback?: string;
    rally?: string;
    newHigh?: string;
    newLow?: string;
  },
) {
  switch (kind) {
    case "pullback":
      return labels.pullback ?? "Pullback";
    case "rally":
      return labels.rally ?? "Rally";
    case "newHigh":
      return labels.newHigh ?? "Today High";
    case "newLow":
      return labels.newLow ?? "Today Low";
  }
}

function kindTone(kind: MoverKind) {
  switch (kind) {
    case "rally":
    case "newHigh":
      return "text-brand-400";
    case "pullback":
    case "newLow":
      return "text-loss-500";
  }
}

function fmtPct(n: number) {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

function fmtClock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export default function DeskMarketMovers({
  activeSymbol,
  onSelectSymbol,
  labels,
}: {
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  labels: {
    empty: string;
    trading: string;
    filters?: Partial<Record<FilterId, string>>;
  };
}) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [rows, setRows] = useState<MoverRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{
        rows?: Array<{
          symbol: string;
          underlying?: string;
          displayName?: string | null;
          iconUrl?: string | null;
          last?: number | null;
          change24hPct?: number | null;
          high24h?: number | null;
          low24h?: number | null;
          volumeQuote?: number | null;
          sparkline?: number[];
        }>;
      }>("/toobit/market/overview", {
        params: { status: "TRADING", limit: 400 },
      });
      setRows(classifyMovers(res.data?.rows ?? []));
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(t);
  }, [load]);

  const visible = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => r.kind === filter);
  }, [rows, filter]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 overflow-x-auto border-b border-white/[0.05] scroll-thin">
        <div className="flex min-w-max items-center gap-0.5 px-1.5 py-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded px-2 py-1 text-[10px] font-semibold transition whitespace-nowrap ${
                filter === f.id
                  ? "bg-white/[0.1] text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {labels.filters?.[f.id] ?? f.fallback}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        {loading && rows.length === 0 ? (
          <p className="px-3 py-8 text-center text-[11px] text-zinc-600">…</p>
        ) : visible.length === 0 ? (
          <p className="px-3 py-8 text-center text-[11px] text-zinc-600">
            {labels.empty}
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.04]">
            {visible.map((m) => {
              const up = m.change24hPct >= 0;
              const active = m.symbol === activeSymbol;
              const tradeScore = Math.max(
                1,
                Math.round(Math.log10(Math.max(10, m.volumeQuote)) * 12),
              );
              return (
                <li key={`${m.kind}-${m.symbol}`}>
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(m.symbol)}
                    className={`flex w-full items-start gap-2 px-2.5 py-2.5 text-start transition hover:bg-white/[0.04] ${
                      active ? "bg-white/[0.05]" : ""
                    }`}
                  >
                    {m.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.iconUrl}
                        alt=""
                        className="mt-0.5 h-7 w-7 shrink-0 rounded-full bg-white/[0.04] object-cover"
                      />
                    ) : (
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[0.06] text-[9px] font-bold text-zinc-400">
                        {m.underlying.slice(0, 2)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-semibold text-white">
                            {m.underlying}
                            <span className="ms-1 font-normal text-zinc-500">
                              USDT
                            </span>
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-zinc-500">
                            <span className="font-mono tabular-nums">
                              {fmtClock(m.updatedAt)}
                            </span>
                            <span className="text-sky-400/90">
                              {tradeScore} {labels.trading}
                            </span>
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <p
                            className={`font-mono text-[12px] font-semibold tabular-nums ${
                              up ? "text-brand-400" : "text-loss-500"
                            }`}
                          >
                            {fmtPct(m.change24hPct)}
                          </p>
                          <p
                            className={`mt-0.5 text-[10px] font-medium ${kindTone(m.kind)}`}
                          >
                            {eventLabel(m.kind, {
                              pullback: labels.filters?.pullback,
                              rally: labels.filters?.rally,
                              newHigh: labels.filters?.newHigh,
                              newLow: labels.filters?.newLow,
                            })}
                          </p>
                          <p className="mt-0.5 font-mono text-[9px] tabular-nums text-zinc-600">
                            {fmtBookPrice(m.last)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
