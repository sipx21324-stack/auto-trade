"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  isLang,
  langMeta,
  type DisplayCurrency,
  type Lang,
} from "./register";

const LANG_KEY = "celorax-lang";
const CURRENCY_KEY = "celorax-display-currency";

interface LanguageContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  dir: "rtl" | "ltr";
  currency: DisplayCurrency;
  setCurrency: (c: DisplayCurrency) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "fa",
  setLang: () => {},
  dir: "rtl",
  currency: "USDT",
  setCurrency: () => {},
});

function isCurrency(value: string | null): value is DisplayCurrency {
  return (
    value === "USDT" ||
    value === "USD" ||
    value === "EUR" ||
    value === "GBP" ||
    value === "IRT"
  );
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("fa");
  const [currency, setCurrencyState] = useState<DisplayCurrency>("USDT");

  useEffect(() => {
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (isLang(stored)) setLangState(stored);
      const cur = localStorage.getItem(CURRENCY_KEY);
      if (isCurrency(cur)) setCurrencyState(cur);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const meta = langMeta[lang];
    document.documentElement.lang = lang === "zht" ? "zh-Hant" : lang;
    document.documentElement.dir = meta.dir;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(CURRENCY_KEY, currency);
    } catch {
      /* ignore */
    }
  }, [currency]);

  return (
    <LanguageContext.Provider
      value={{
        lang,
        setLang: setLangState,
        dir: langMeta[lang].dir,
        currency,
        setCurrency: setCurrencyState,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
