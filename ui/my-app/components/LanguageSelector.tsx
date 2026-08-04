"use client";

import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Globe, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import {
  DISPLAY_CURRENCIES,
  LANGS,
  langMeta,
  t,
  type DisplayCurrency,
  type Lang,
} from "@/lib/i18n/register";
import { cn } from "@/lib/utils";

type Tab = "language" | "currency";

export default function LanguageSelector() {
  const { lang, setLang, currency, setCurrency, dir } = useLanguage();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("language");
  const [mounted, setMounted] = useState(false);
  const titleId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = langMeta[lang];

  const modal =
    open && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[320] overflow-hidden" dir={dir}>
            <button
              type="button"
              aria-label={t(lang, "symbolSearch.close")}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="pointer-events-auto relative w-full max-w-[720px] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121214] shadow-2xl shadow-black/60"
              >
                <div className="flex items-center justify-between border-b border-white/[0.06] px-5 pt-4">
                  <div className="flex items-center gap-5">
                    <button
                      type="button"
                      id={titleId}
                      onClick={() => setTab("language")}
                      className={cn(
                        "pb-3 text-[14px] font-semibold transition",
                        tab === "language"
                          ? "border-b-2 border-white text-white"
                          : "border-b-2 border-transparent text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {t(lang, "lang.tabLanguage")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("currency")}
                      className={cn(
                        "pb-3 text-[14px] font-semibold transition",
                        tab === "currency"
                          ? "border-b-2 border-white text-white"
                          : "border-b-2 border-transparent text-zinc-500 hover:text-zinc-300",
                      )}
                    >
                      {t(lang, "lang.tabCurrency")}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="mb-3 grid h-8 w-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
                    aria-label={t(lang, "symbolSearch.close")}
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="max-h-[min(420px,70vh)] overflow-y-auto p-4 scroll-thin sm:p-5">
                  {tab === "language" ? (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {LANGS.map((code: Lang) => {
                        const meta = langMeta[code];
                        const active = code === lang;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => {
                              setLang(code);
                              setOpen(false);
                            }}
                            className={cn(
                              "flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-start text-[14px] transition",
                              active
                                ? "bg-white/[0.1] text-white"
                                : "text-zinc-300 hover:bg-white/[0.05] hover:text-white",
                            )}
                          >
                            <span className="text-[18px] leading-none">
                              {meta.flag}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {meta.label}
                            </span>
                            {active ? (
                              <Check
                                size={16}
                                className="shrink-0 text-brand-400"
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div>
                      <p className="mb-3 text-[12px] text-zinc-500">
                        {t(lang, "lang.currencyHint")}
                      </p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {DISPLAY_CURRENCIES.map((c) => {
                          const active = c.id === currency;
                          const label =
                            lang === "fa" || lang === "ar" ? c.labelFa : c.label;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setCurrency(c.id as DisplayCurrency);
                                setOpen(false);
                              }}
                              className={cn(
                                "flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-start text-[14px] transition",
                                active
                                  ? "bg-white/[0.1] text-white"
                                  : "text-zinc-300 hover:bg-white/[0.05] hover:text-white",
                              )}
                            >
                              <span className="font-mono text-[13px] font-semibold text-brand-400">
                                {c.id}
                              </span>
                              <span className="min-w-0 flex-1 truncate font-medium">
                                {label}
                              </span>
                              {active ? (
                                <Check
                                  size={16}
                                  className="shrink-0 text-brand-400"
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setTab("language");
          setOpen(true);
        }}
        aria-label={t(lang, "lang.label")}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-muted/20"
      >
        <Globe size={14} />
        <span>{current.flag}</span>
        <span className="hidden max-w-[7rem] truncate sm:inline">
          {current.label}
        </span>
        <span className="hidden font-mono text-[10px] text-zinc-500 lg:inline">
          {currency}
        </span>
      </button>
      {modal}
    </>
  );
}
