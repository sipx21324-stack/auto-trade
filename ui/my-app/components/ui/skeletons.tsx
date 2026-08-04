"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

type SkeletonProps = {
  className?: string;
  style?: CSSProperties;
};

/** Base shimmer block — size must match final UI to avoid layout shift. */
export function Skeleton({ className, style }: SkeletonProps) {
  return (
    <div
      aria-hidden
      style={style}
      className={cn(
        "relative overflow-hidden rounded-lg bg-white/[0.06]",
        "before:absolute before:inset-0 before:-translate-x-full",
        "before:animate-[skeleton-shimmer_1.6s_ease-in-out_infinite]",
        "before:bg-gradient-to-r before:from-transparent before:via-white/[0.08] before:to-transparent",
        className,
      )}
    />
  );
}

export function CardSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.07] bg-surface p-4",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
      <Skeleton className="mt-4 h-8 w-40" />
      <Skeleton className="mt-3 h-3 w-full" />
      <Skeleton className="mt-2 h-3 w-[80%]" />
    </div>
  );
}

export function BalanceSkeleton({ className }: SkeletonProps) {
  return (
    <div className={cn("space-y-2", className)}>
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-8 w-36" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

export function WalletSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.07] bg-surface p-4",
        className,
      )}
    >
      <BalanceSkeleton />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
    </div>
  );
}

export function TableSkeleton({
  rows = 6,
  cols = 4,
  className,
}: SkeletonProps & { rows?: number; cols?: number }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-white/[0.07]",
        className,
      )}
    >
      <div className="grid gap-2 border-b border-white/[0.06] bg-surface-raised px-3 py-2.5"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={`h-${i}`} className="h-3 w-16" />
        ))}
      </div>
      <div className="divide-y divide-white/[0.05] bg-surface">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={`r-${r}`}
            className="grid gap-2 px-3 py-3"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton
                key={`c-${r}-${c}`}
                className={cn("h-3", c === 0 ? "w-24" : "w-14")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-white/[0.07] bg-surface p-3",
        className,
      )}
    >
      <div className="mb-3 flex items-center gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-14" />
      </div>
      <div className="flex h-48 items-end gap-1.5 px-1">
        {[40, 55, 35, 70, 48, 82, 60, 75, 45, 68, 52, 90, 58, 72].map((h, i) => (
          <Skeleton
            key={i}
            className="flex-1 rounded-sm"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function OrderBookSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.07] bg-surface p-3",
        className,
      )}
    >
      <Skeleton className="mb-3 h-3 w-24" />
      <div className="space-y-1.5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={`ask-${i}`} className="flex gap-2">
            <Skeleton className="h-3 flex-1" />
            <Skeleton className="h-3 w-14" />
          </div>
        ))}
      </div>
      <Skeleton className="my-3 h-6 w-28 mx-auto" />
      <div className="space-y-1.5">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={`bid-${i}`} className="flex gap-2">
            <Skeleton className="h-3 flex-1" />
            <Skeleton className="h-3 w-14" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PortfolioSkeleton({ className }: SkeletonProps) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
      {Array.from({ length: 4 }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

export function TradeHistorySkeleton({ className }: SkeletonProps) {
  return <TableSkeleton rows={8} cols={5} className={className} />;
}

export function AssetListSkeleton({
  className,
  rows = 8,
}: SkeletonProps & { rows?: number }) {
  return (
    <div className={cn("divide-y divide-white/[0.05]", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-1 py-3.5 sm:px-2">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-2.5 w-16" />
          </div>
          <div className="space-y-1.5 text-end">
            <Skeleton className="ms-auto h-3.5 w-16" />
            <Skeleton className="ms-auto h-2.5 w-10" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Matches home FX buy cards (3-up). */
export function FxBoardSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-3",
        className,
      )}
    >
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="bg-[#0c0c0e] px-5 py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-md" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-2.5 w-14" />
              </div>
            </div>
            <Skeleton className="h-8 w-8 rounded-md" />
          </div>
          <Skeleton className="mt-6 h-7 w-32" />
          <Skeleton className="mt-4 h-3 w-12" />
        </div>
      ))}
    </div>
  );
}

export function ProfileSkeleton({ className }: SkeletonProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.07] bg-surface p-5",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-12 w-12 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
      </div>
      <div className="mt-5 space-y-3">
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
    </div>
  );
}
