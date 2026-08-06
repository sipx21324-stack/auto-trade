"use client";

import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

/** Opens the site AI Bingo copilot (`AiCopilotPanel`) via custom event. */
export default function NavAiBingo() {
  const { lang } = useLanguage();

  return (
    <button
      type="button"
      aria-label={t(lang, "nav.aiBingo")}
      title={t(lang, "nav.aiBingo")}
      onClick={() => {
        window.dispatchEvent(new CustomEvent("celorax:ai-bingo-open"));
      }}
      className="group relative grid h-9 w-9 place-items-center rounded-lg transition hover:bg-white/[0.06]"
    >
      <span
        aria-hidden
        className="relative grid h-7 w-7 place-items-center rounded-full shadow-[0_0_16px_-4px_rgba(4,172,121,0.55)] ring-1 ring-white/20 transition group-hover:scale-105"
        style={{
          background:
            "conic-gradient(from 210deg, #04ac79 0%, #38bdf8 35%, #4dcea3 60%, #0ea5e9 80%, #04ac79 100%)",
        }}
      >
        <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-[#0c0c0e]/85 text-[10px] font-bold tracking-tight text-white">
          AI
        </span>
      </span>
      <span className="pointer-events-none absolute -end-0.5 -top-0.5 h-2 w-2 rounded-full bg-brand-400 ring-2 ring-background" />
    </button>
  );
}
