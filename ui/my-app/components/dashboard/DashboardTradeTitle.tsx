"use client";

import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function DashboardTradeTitle() {
  const { lang } = useLanguage();
  return (
    <h1 className="mb-2 text-lg font-semibold lg:hidden">
      {t(lang, "dashNav.trade")}
    </h1>
  );
}
