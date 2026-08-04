"use client";

export default function SkeletonWidget({
  className = "h-28",
}: {
  className?: string;
}) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03] ${className}`}
    />
  );
}
