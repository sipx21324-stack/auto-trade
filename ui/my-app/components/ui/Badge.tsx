import type { ReactNode } from "react";

type BadgeTone = "neutral" | "brand" | "profit" | "loss" | "warn" | "info";

const toneMap: Record<BadgeTone, string> = {
  neutral: "bg-zinc-500/10 text-muted",
  brand: "bg-brand-500/10 text-brand-600 dark:text-brand-300",
  profit: "bg-profit-500/15 text-profit-600 dark:text-profit-400",
  loss: "bg-loss-500/15 text-loss-600 dark:text-loss-400",
  warn: "bg-warn-500/15 text-warn-500",
  info: "bg-accent-500/15 text-accent-600 dark:text-accent-400",
};

export default function Badge({
  tone = "neutral",
  children,
  className = "",
  dot = false,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${toneMap[tone]} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** Small live/pulsing indicator dot, used to signal real-time activity. */
export function PulseDot({ tone = "profit" }: { tone?: "profit" | "loss" | "warn" | "info" }) {
  const colorMap: Record<string, string> = {
    profit: "bg-profit-500",
    loss: "bg-loss-500",
    warn: "bg-warn-500",
    info: "bg-accent-500",
  };
  return (
    <span className="relative flex h-2 w-2">
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${colorMap[tone]}`}
      />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${colorMap[tone]}`} />
    </span>
  );
}
