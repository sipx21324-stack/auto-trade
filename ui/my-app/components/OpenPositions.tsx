"use client";

import { useState, useTransition } from "react";
import { closePositionAction } from "@/app/(site)/position-actions";
import { useLivePrice } from "@/lib/useLivePrice";
import type { Position } from "@/lib/types";

function pnl(pos: Position, price: number | null): number | null {
  if (pos.status !== "open" || price == null) return null;
  const dir = pos.side === "long" ? 1 : -1;
  return dir * Number(pos.quantity) * (price - Number(pos.entryPrice));
}

export default function OpenPositions({ positions }: { positions: Position[] }) {
  const price = useLivePrice();
  const open = positions.filter((p) => p.status === "open");

  if (open.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-200 bg-white p-4 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/40 dark:text-zinc-400">
        No open positions.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-400 dark:bg-white/[.03]">
          <tr>
            <th className="px-3 py-2 font-medium">Side</th>
            <th className="px-3 py-2 font-medium">Size</th>
            <th className="px-3 py-2 font-medium">Entry</th>
            <th className="px-3 py-2 font-medium">PnL</th>
            <th className="px-3 py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {open.map((pos) => {
            const value = pnl(pos, price);
            const positive = (value ?? 0) >= 0;
            return (
              <PositionRow
                key={pos.id}
                pos={pos}
                value={value}
                positive={positive}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PositionRow({
  pos,
  value,
  positive,
}: {
  pos: Position;
  value: number | null;
  positive: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [pending, startTransition] = useTransition();

  function handleClose(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.set("id", String(pos.id));
    startTransition(async () => {
      const res = await closePositionAction(undefined, fd);
      if (res?.error) setError(res.error);
      else setClosed(true);
    });
  }

  return (
    <tr className="border-t border-zinc-100 text-zinc-700 dark:border-white/[.06] dark:text-zinc-200">
      <td className="px-3 py-2">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            pos.side === "long"
              ? "bg-emerald-500/15 text-emerald-500"
              : "bg-rose-500/15 text-rose-500"
          }`}
        >
          {pos.side.toUpperCase()} {pos.leverage}x
        </span>
      </td>
      <td className="px-3 py-2 font-medium">{Number(pos.quantity)}</td>
      <td className="px-3 py-2">${Number(pos.entryPrice).toLocaleString()}</td>
      <td
        className={`px-3 py-2 font-semibold ${
          positive ? "text-emerald-500" : "text-rose-500"
        }`}
      >
        {value == null
          ? "—"
          : `${positive ? "+" : ""}$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
      </td>
      <td className="px-3 py-2 text-right">
        {closed ? (
          <span className="text-xs text-emerald-500">closed</span>
        ) : (
          <form onSubmit={handleClose} className="inline">
            <button
              type="submit"
              disabled={pending}
              className="rounded-md border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-600 transition-colors hover:bg-rose-500/10 hover:text-rose-500 dark:border-zinc-700 dark:text-zinc-300 disabled:opacity-60"
            >
              Close
            </button>
          </form>
        )}
        {error && <p className="mt-1 text-xs text-rose-500">{error}</p>}
      </td>
    </tr>
  );
}
