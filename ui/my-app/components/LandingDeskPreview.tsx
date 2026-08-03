"use client";

import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

/**
 * Product visual anchor — futures desk wireframe with live-feel chart rail.
 */
export default function LandingDeskPreview() {
  const { lang } = useLanguage();

  return (
    <div
      className="landing-desk relative w-full overflow-hidden border border-white/[0.09] bg-[#0a0a0c]"
      aria-hidden
    >
      {/* Title bar */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="font-[family-name:var(--font-display)] text-sm font-semibold tracking-wide text-white">
            {t(lang, "landing.deskPair")}
          </span>
          <span className="font-mono text-[12px] tabular-nums text-zinc-300">
            68,420.50
          </span>
          <span className="bg-brand-500/18 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-brand-400">
            BUY
          </span>
          <span className="hidden font-mono text-[11px] tabular-nums text-brand-400 sm:inline">
            +1.24%
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            <span className="landing-board-live h-1.5 w-1.5 rounded-full bg-brand-400" />
            LIVE
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brand-400">
            30m
          </span>
        </div>
      </div>

      <div className="grid min-h-[300px] grid-cols-1 lg:grid-cols-[1fr_232px]">
        {/* Chart rail */}
        <div className="relative min-h-[240px] border-b border-white/[0.07] lg:min-h-[340px] lg:border-b-0 lg:border-e">
          <div
            className="absolute inset-0 opacity-[0.4]"
            style={{
              backgroundImage:
                "linear-gradient(rgb(255 255 255 / 0.03) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.03) 1px, transparent 1px)",
              backgroundSize: "32px 32px",
            }}
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_40%_60%,rgb(4_172_121_/_0.12),transparent_65%)]" />

          {/* Candlesticks */}
          <svg
            className="absolute inset-x-5 inset-y-8 h-[calc(100%-4rem)] w-[calc(100%-2.5rem)]"
            viewBox="0 0 400 140"
            preserveAspectRatio="none"
            fill="none"
          >
            {[
              [18, 95, 78, 18],
              [48, 88, 70, 22],
              [78, 72, 55, 28],
              [108, 80, 62, 20],
              [138, 58, 42, 30],
              [168, 64, 48, 24],
              [198, 90, 68, 26],
              [228, 76, 52, 28],
              [258, 48, 36, 32],
              [288, 42, 30, 28],
              [318, 54, 40, 22],
              [348, 38, 28, 26],
              [378, 32, 22, 24],
            ].map(([x, y, h, w], i) => {
              const up = i % 3 !== 1;
              const color = up ? "rgb(4 172 121)" : "rgb(244 63 94)";
              const wickTop = y - 8;
              const wickBot = y + h + 8;
              return (
                <g key={x} opacity={0.55 + (i / 13) * 0.45}>
                  <line
                    x1={x}
                    y1={wickTop}
                    x2={x}
                    y2={wickBot}
                    stroke={color}
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={x - w / 2}
                    y={y}
                    width={w}
                    height={h}
                    fill={color}
                    fillOpacity={up ? 0.85 : 0.7}
                  />
                </g>
              );
            })}
          </svg>

          {/* Trend line overlay */}
          <svg
            className="landing-desk-line absolute inset-x-5 inset-y-8 h-[calc(100%-4rem)] w-[calc(100%-2.5rem)]"
            viewBox="0 0 400 140"
            preserveAspectRatio="none"
            fill="none"
          >
            <path
              d="M8 108 C40 104, 60 88, 90 90 C120 92, 140 55, 170 58 C200 62, 220 95, 250 86 C280 76, 300 40, 330 44 C360 48, 380 30, 396 34"
              stroke="rgb(4 172 121 / 0.95)"
              strokeWidth="1.8"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M8 108 C40 104, 60 88, 90 90 C120 92, 140 55, 170 58 C200 62, 220 95, 250 86 C280 76, 300 40, 330 44 C360 48, 380 30, 396 34 L396 140 L8 140 Z"
              fill="url(#landingDeskFill)"
              opacity="0.4"
            />
            <defs>
              <linearGradient id="landingDeskFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(4 172 121)" stopOpacity="0.4" />
                <stop offset="100%" stopColor="rgb(4 172 121)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="58"
              x2="400"
              y2="58"
              stroke="rgb(4 172 121 / 0.4)"
              strokeWidth="1"
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <span className="absolute start-5 top-[28%] text-[10px] font-medium tracking-wide text-sky-300/85">
            {t(lang, "landing.deskEntry")} · 68,210
          </span>
          <span className="absolute start-5 top-[14%] text-[10px] font-semibold tracking-wide text-brand-400">
            1R · 1:1
          </span>
        </div>

        {/* Signal panel */}
        <div className="flex flex-col gap-3.5 p-4 sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-brand-400">
            {t(lang, "landing.deskSignal")}
          </p>
          <div className="space-y-2.5 text-[12px]">
            <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-2">
              <span className="text-zinc-500">{t(lang, "landing.deskEntry")}</span>
              <span className="font-mono tabular-nums text-zinc-200">68,210.00</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-2">
              <span className="text-zinc-500">{t(lang, "landing.deskRr")}</span>
              <span className="font-mono tabular-nums text-brand-400">+1.02R</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-2">
              <span className="text-zinc-500">ROE</span>
              <span className="font-mono tabular-nums text-brand-400">+4.8%</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500">Lev</span>
              <span className="font-mono tabular-nums text-zinc-300">10×</span>
            </div>
          </div>
          <div className="mt-auto pt-3">
            <div className="landing-desk-close flex w-full items-center justify-center bg-brand-500 px-3 py-2.5 text-[12px] font-semibold tracking-wide text-[#09090b]">
              {t(lang, "landing.deskClose")}
            </div>
            <p className="mt-2.5 text-center text-[10px] leading-snug text-zinc-500">
              {t(lang, "landing.deskCloseHint")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
