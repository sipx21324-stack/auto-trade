"use client";

import { useState, useEffect, useCallback } from "react";
import { fetchActiveBets, fetchOpenBets } from "@/lib/bets";
import { LoadingState, PulseDot } from "@/components/ui";
import type { Bet } from "@/lib/types";

export default function OrderBookPanel({ signalId }: { signalId: number | null }) {
  const [pendingBets, setPendingBets] = useState<Bet[]>([]);
  const [openBets, setOpenBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [pending, open] = await Promise.all([
          fetchActiveBets(),
          fetchOpenBets(),
        ]);
        setPendingBets(pending);
        setOpenBets(open);
      } catch (err) {
        console.error("Failed to fetch order book data:", err);
      } finally {
        setLoading(false);
      }
    };

    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, [signalId]);

  const pendingVolume = pendingBets.reduce((sum, b) => sum + Number(b.amount), 0);
  const openVolume = openBets.reduce((sum, b) => sum + Number(b.amount), 0);

  if (loading) return <LoadingState label="Loading order book…" />;

  return (
    <div className="flex flex-col gap-3">
      {openBets.length > 0 && (
        <BetListSection
          title="Open Positions"
          count={openBets.length}
          volume={openVolume}
          volumeTone="text-brand-600 dark:text-brand-400"
          live
        >
          {openBets.map((bet) => (
            <CopyableBetRow key={bet.id} bet={bet} />
          ))}
        </BetListSection>
      )}

      <BetListSection
        title="Bet on Next"
        count={pendingBets.length}
        volume={pendingVolume}
        volumeTone="text-warn-500"
        pending
        emptyLabel="No pending bets"
      >
        {pendingBets.map((bet) => (
          <CopyableBetRow key={bet.id} bet={bet} />
        ))}
      </BetListSection>
    </div>
  );
}

function BetListSection({
  title,
  count,
  volume,
  volumeTone,
  live,
  pending,
  emptyLabel,
  children,
}: {
  title: string;
  count: number;
  volume: number;
  volumeTone: string;
  live?: boolean;
  pending?: boolean;
  emptyLabel?: string;
  children: React.ReactNode;
}) {
  const hasChildren = count > 0;
  return (
    <div className="rounded-xl bg-surface-sunken overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-foreground">{title}</span>
          {(live || pending) && <PulseDot tone={live ? "info" : "warn"} />}
          <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
            {count}
          </span>
        </div>
        <span className={`text-[11px] font-semibold tabular ${volumeTone}`}>
          ${volume.toLocaleString()}
        </span>
      </div>
      <div className="max-h-[200px] overflow-y-auto scroll-thin">
        {hasChildren ? (
          <div>{children}</div>
        ) : (
          <div className="px-3 pb-3 text-center text-xs text-muted">{emptyLabel}</div>
        )}
      </div>
    </div>
  );
}

function CopyableBetRow({ bet }: { bet: Bet }) {
  const [copied, setCopied] = useState(false);

  const summary = [
    `Bet #${bet.id}`,
    bet.betDirection,
    `$${Number(bet.amount).toLocaleString()}`,
    bet.entryPrice ? `@ $${Number(bet.entryPrice).toLocaleString()}` : "",
    bet.status,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [summary]);

  const isBuy = bet.betDirection === "BUY";
  const isOpen = bet.status === "OPEN";
  const isPending = bet.status === "PENDING";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleCopy}
      onKeyDown={(e) => e.key === "Enter" && handleCopy()}
      className="flex items-center gap-2 px-3 py-1.5 transition-colors hover:bg-white/[.04] cursor-pointer"
    >
      <span
        className={`rounded px-1 py-0.5 text-[8px] font-bold ${
          isBuy
            ? "bg-profit-500/15 text-profit-600 dark:text-profit-400"
            : "bg-loss-500/15 text-loss-600 dark:text-loss-400"
        }`}
      >
        {bet.betDirection}
      </span>

      <span className="text-[10px] font-bold text-foreground tabular">
        ${Number(bet.amount).toLocaleString()}
      </span>

      {bet.entryPrice && (
        <span className="text-[9px] text-muted tabular">
          @${Number(bet.entryPrice).toLocaleString()}
        </span>
      )}

      <span className="flex-1" />

      {isPending && <PulseDot tone="warn" />}
      {isOpen && <PulseDot tone="info" />}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleCopy();
        }}
        className="rounded px-1.5 py-0.5 text-[9px] font-medium text-muted transition-colors hover:bg-white/[.08] hover:text-foreground"
        title="Copy bet details"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
