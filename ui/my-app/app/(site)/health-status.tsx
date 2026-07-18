"use client";

import { useEffect, useState } from "react";
import { PulseDot } from "@/components/ui";

type HealthState = "loading" | "online" | "offline";

export default function HealthStatus() {
  const [health, setHealth] = useState<HealthState>("loading");
  const [timestamp, setTimestamp] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const check = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) throw new Error("bad status");
        const data = (await res.json()) as { timestamp?: string };
        if (!active) return;
        setHealth("online");
        setTimestamp(data.timestamp ?? null);
      } catch {
        if (!active) return;
        setHealth("offline");
        setTimestamp(null);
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
    health === "online" ? "Live" : health === "offline" ? "Offline" : "Connecting…";

  return (
    <div className="flex items-center gap-2.5 rounded-full border border-border-subtle bg-surface-sunken px-4 py-2">
      {health === "loading" ? (
        <span className="h-2 w-2 rounded-full bg-warn-500 animate-pulse" />
      ) : (
        <PulseDot tone={health === "online" ? "profit" : "loss"} />
      )}
      <span className="text-sm font-medium text-foreground">{label}</span>
      {timestamp && (
        <span className="hidden text-xs text-muted sm:inline tabular">
          · {new Date(timestamp).toLocaleTimeString()}
        </span>
      )}
    </div>
  );
}
