"use client";

import { useEffect, useState } from "react";
import { PulseDot } from "@/components/ui";

type HealthState = "loading" | "online" | "offline";

export default function HealthStatus({ compact = false }: { compact?: boolean }) {
  const [health, setHealth] = useState<HealthState>("loading");

  useEffect(() => {
    let active = true;

    const check = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) throw new Error("bad status");
        if (!active) return;
        setHealth("online");
      } catch {
        if (!active) return;
        setHealth("offline");
      }
    };

    check();
    const id = setInterval(check, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const label =
    health === "online" ? "Live" : health === "offline" ? "Offline" : "…";

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-muted">
        {health === "loading" ? (
          <span className="h-1.5 w-1.5 rounded-full bg-warn-500 animate-pulse" />
        ) : (
          <PulseDot tone={health === "online" ? "profit" : "loss"} />
        )}
        <span className={health === "online" ? "text-foreground" : undefined}>
          {label}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 rounded-full border border-border-subtle bg-surface-sunken px-4 py-2">
      {health === "loading" ? (
        <span className="h-2 w-2 rounded-full bg-warn-500 animate-pulse" />
      ) : (
        <PulseDot tone={health === "online" ? "profit" : "loss"} />
      )}
      <span className="text-sm font-medium text-foreground">{label}</span>
    </div>
  );
}
