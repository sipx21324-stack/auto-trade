"use client";

import { useEffect, useMemo, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtUsd } from "@/lib/intelligence/format";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function CalendarClient() {
  const { lang } = useLanguage();
  const [days, setDays] = useState<Array<{ date: string; pnl: number }> | null>(
    null,
  );

  useEffect(() => {
    void intelligenceApi
      .calendar(3)
      .then((d) => setDays(d.days))
      .catch(() => setDays([]));
  }, []);

  const months = useMemo(() => {
    if (!days) return [];
    const map = new Map<string, Array<{ date: string; pnl: number }>>();
    for (const d of days) {
      const m = d.date.slice(0, 7);
      const arr = map.get(m) ?? [];
      arr.push(d);
      map.set(m, arr);
    }
    return [...map.entries()].reverse();
  }, [days]);

  return (
    <IntelligenceShell
      title={t(lang, "intel.calendar.title")}
      subtitle={t(lang, "intel.calendar.sub")}
    >
      {!days ? (
        <SkeletonWidget className="h-64" />
      ) : (
        <div className="space-y-6">
          {months.map(([month, list]) => (
            <div key={month}>
              <h2 className="mb-2 text-[13px] font-semibold text-white">
                {month}
              </h2>
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {list.map((d) => {
                  const tone =
                    d.pnl > 0
                      ? "bg-brand-500/80"
                      : d.pnl < 0
                        ? "bg-rose-500/80"
                        : "bg-white/[0.06]";
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${fmtUsd(d.pnl)}`}
                      className={`aspect-square rounded-md ${tone}`}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </IntelligenceShell>
  );
}
