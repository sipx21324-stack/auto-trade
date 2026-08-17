import type { AiStrategyCard, AiStrategySpec } from "@/lib/ai-strategy";

export type StrategyCopy = {
  name: string;
  summary: string;
  howItWorks: string;
  kindLabel: string;
  sourceLabel: string;
  longTrigger?: string;
  shortTrigger?: string;
};

function underlyingOf(symbol: string) {
  return symbol.replace(/-SWAP-.*$/i, "").replace(/USDT$/i, "") || "BTC";
}

function seedKey(card: AiStrategyCard): string {
  const name = (card.name || "").toLowerCase();
  const kind = (card.kind || "").toLowerCase();
  if (card.source === "marketplace" || String(card.id).startsWith("mkt-")) {
    return "marketplace";
  }
  if (name.includes("oil") || name.includes("macro") || name.includes("ریسک")) {
    return "macro_oil";
  }
  if (kind === "technical" || name.includes("breakout") || name.includes("بریک")) {
    return "breakout";
  }
  if (kind === "price" || name.includes("momentum") || name.includes("مومنتوم")) {
    return "momentum";
  }
  if (kind === "event_reaction" || name.includes("event") || name.includes("خبر")) {
    return "event";
  }
  return "generic";
}

/** Human-readable copy for AI Strategy cards (seed / marketplace / AI). */
export function strategyCopy(
  card: AiStrategyCard,
  lang: string,
  deskSymbol: string,
): StrategyCopy {
  const isFa = lang === "fa";
  const base = underlyingOf(deskSymbol || card.symbol);
  const key = seedKey(card);
  const lev = card.leverage || 20;

  const kindLabel = (() => {
    const k = (card.kind || "").toLowerCase();
    if (isFa) {
      if (k === "event_reaction") return "واکنش به خبر";
      if (k === "technical") return "تکنیکال / بریک‌اوت";
      if (k === "price") return "حرکت قیمت";
      if (k === "time") return "زمانی";
      return "استراتژی";
    }
    if (k === "event_reaction") return "News reaction";
    if (k === "technical") return "Technical / breakout";
    if (k === "price") return "Price move";
    if (k === "time") return "Timed";
    return "Strategy";
  })();

  const sourceLabel = (() => {
    if (key === "marketplace") {
      return isFa ? "از مارکت‌پلیس" : "From marketplace";
    }
    if (card.source === "ai") {
      return isFa ? "ساخته‌شده با AI" : "Built with AI";
    }
    return isFa ? "قالب آماده CELORAX" : "CELORAX ready template";
  })();

  const packs: Record<
    string,
    { name: string; summary: string; how: string; long?: string; short?: string }
  > = isFa
    ? {
        event: {
          name: `واکنش خبری ${base}`,
          summary: `وقتی خبر مهم (مثل Fed، ETF، ترامپ) می‌آید، اگر ${base} ظرف ۵ دقیقه حدود ۰٫۵٪ حرکت کند، ربات لانگ یا شورت باز می‌کند.`,
          how: `۱) خبر با کلمات کلیدی تشخیص داده می‌شود\n۲) حرکت قیمت ±۰٫۵٪ در ۵ دقیقه چک می‌شود\n۳) پوزیشن با اهرم حدود ${lev}x و حد سود/ضرر ROI باز می‌شود`,
          long: `بعد از خبر، اگر ${base} حدود ۰٫۵٪ بالا برود → خرید (Long)`,
          short: `بعد از خبر، اگر ${base} حدود ۰٫۵٪ پایین بیاید → فروش (Short)`,
        },
        macro_oil: {
          name: `ریسک ماکرو / نفت روی ${base}`,
          summary: `خبرهای ماکرو مثل نفت، OPEC، تنش ژئوپلیتیک را دنبال می‌کند؛ بعد از خبر اگر ${base} حرکت کند وارد معامله می‌شود.`,
          how: `مناسب وقتی بازار به اخبار ریسک‌پذیر حساس است. همان منطق خبر + حرکت قیمت، با تمرکز روی کلیدواژه‌های ماکرو.`,
          long: `خبر ماکرو + رشد ۰٫۵٪ ${base} در ۵ دقیقه → Long`,
          short: `خبر ماکرو + افت ۰٫۵٪ ${base} در ۵ دقیقه → Short`,
        },
        breakout: {
          name: `بریک‌اوت ${base}`,
          summary: `از سیگنال‌های اسکنر بازار (بریک‌اوت + امتیاز) استفاده می‌کند تا ورود لانگ اسکالپ روی ${base} پیشنهاد/اجرا شود.`,
          how: `وقتی شرایط بریک‌اوت برقرار باشد ربات برای ${base} ورود لانگ می‌گیرد. حد سود/ضرر را خودت قبل از اجرا تنظیم کن.`,
          long: `سیگنال بریک‌اوت اسکنر روی ${base} → Long`,
        },
        momentum: {
          name: `مومنتوم قیمت ${base}`,
          summary: `اگر ${base} در حدود ۱۵ دقیقه حدود ۱٫۲٪ بالا یا پایین برود، در جهت همان حرکت وارد می‌شود.`,
          how: `بدون نیاز به خبر: فقط حرکت قوی قیمت. مناسب اسکالپ مومنتوم روی ${base}.`,
          long: `${base} +۱٫۲٪ در ۱۵ دقیقه → Long`,
          short: `${base} −۱٫۲٪ در ۱۵ دقیقه → Short`,
        },
        marketplace: {
          name: card.name || `استراتژی مارکت‌پلیس ${base}`,
          summary:
            card.summary ||
            `استراتژی منتشرشده در مارکت‌پلیس که برای معامله روی ${base} آماده شده است.`,
          how: `این کارت از مارکت‌پلیس آمده؛ قبل از اجرا منطق و ریسک را بخوان. روی جفت فعلی (${base}) اجرا می‌شود.`,
        },
        generic: {
          name: (card.name || `استراتژی ${base}`).replace(
            /\b(BTC|ETH|SOL)\b/gi,
            base,
          ),
          summary:
            card.summary ||
            `قالب آماده برای اجرای خودکار روی ${base}. قبل از اجرا تریگرها و حد سود/ضرر را چک کن.`,
          how: `این استراتژی از کتابخانه قالب‌های CELORAX آمده و روی نماد فعلی دسک (${base}) تطبیق داده شده است.`,
        },
      }
    : {
        event: {
          name: `${base} news reaction`,
          summary: `When a major headline hits (Fed, ETF, Trump, etc.), if ${base} moves about ±0.5% within 5 minutes the bot opens long or short.`,
          how: `1) Keyword news is detected\n2) ±0.5% move in 5m is checked\n3) Position opens near ${lev}x with ROI TP/SL`,
          long: `After news, if ${base} rises ~0.5% → Long`,
          short: `After news, if ${base} falls ~0.5% → Short`,
        },
        macro_oil: {
          name: `Macro / oil risk on ${base}`,
          summary: `Watches macro keywords (oil, OPEC, geopolitics). After a hit, trades ${base} if price reacts.`,
          how: `Same news + price-move flow, tuned for macro risk headlines.`,
          long: `Macro news + ${base} +0.5% / 5m → Long`,
          short: `Macro news + ${base} -0.5% / 5m → Short`,
        },
        breakout: {
          name: `${base} breakout scalp`,
          summary: `Uses Market Scanner breakout-style signals to enter a long scalp on ${base}.`,
          how: `When breakout conditions fire, the bot can open a long on ${base}. Set your own TP/SL before running.`,
          long: `Scanner breakout on ${base} → Long`,
        },
        momentum: {
          name: `${base} price momentum`,
          summary: `If ${base} moves about ±1.2% within ~15 minutes, enter in that direction.`,
          how: `No news required — pure momentum scalp on ${base}.`,
          long: `${base} +1.2% in 15m → Long`,
          short: `${base} -1.2% in 15m → Short`,
        },
        marketplace: {
          name: card.name || `${base} marketplace strategy`,
          summary:
            card.summary ||
            `A marketplace listing adapted to trade ${base} on this desk.`,
          how: `Comes from the public marketplace. Review risk before arming. Runs on ${base}.`,
        },
        generic: {
          name: (card.name || `${base} strategy`).replace(
            /\b(BTC|ETH|SOL)\b/gi,
            base,
          ),
          summary:
            card.summary ||
            `Ready CELORAX template adapted to ${base}. Check triggers and TP/SL before running.`,
          how: `From the CELORAX template library, remapped to the active desk pair (${base}).`,
        },
      };

  const pack = packs[key] ?? packs.generic;
  const spec = card.spec;

  return {
    name: pack.name,
    summary: pack.summary,
    howItWorks: pack.how,
    kindLabel,
    sourceLabel,
    longTrigger:
      pack.long ||
      localizeTrigger(spec?.labels?.longTrigger, base, isFa) ||
      undefined,
    shortTrigger:
      pack.short ||
      localizeTrigger(spec?.labels?.shortTrigger, base, isFa) ||
      undefined,
  };
}

function localizeTrigger(
  raw: string | undefined,
  base: string,
  isFa: boolean,
): string | undefined {
  if (!raw) return undefined;
  const s = raw.replace(/\b(BTC|ETH|SOL)\b/gi, base);
  if (!isFa) return s;
  // light touch — keep readable if already English
  return s
    .replace(/→\s*Long/gi, "→ خرید (Long)")
    .replace(/→\s*Short/gi, "→ فروش (Short)");
}

export function explainDraft(
  draft: { name: string; explanation: string; spec: AiStrategySpec },
  lang: string,
  deskSymbol: string,
): StrategyCopy {
  return strategyCopy(
    {
      id: "draft",
      name: draft.name,
      kind: draft.spec.kind,
      symbol: deskSymbol,
      leverage: draft.spec.leverage,
      heat: 0,
      winRate7d: 0,
      roi7d: 0,
      summary: draft.explanation,
      source: "ai",
      spec: draft.spec,
    },
    lang,
    deskSymbol,
  );
}
