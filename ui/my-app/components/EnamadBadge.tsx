"use client";

import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const ENAMAD_HREF =
  "https://trustseal.enamad.ir/?id=763218&Code=41QQetJZIH3ER4dftKNgalLqknYNCaTk";
const ENAMAD_SRC =
  "https://trustseal.enamad.ir/logo.aspx?id=763218&Code=41QQetJZIH3ER4dftKNgalLqknYNCaTk";
const ENAMAD_CODE = "41QQetJZIH3ER4dftKNgalLqknYNCaTk";

export default function EnamadBadge() {
  const { lang } = useLanguage();
  const label = t(lang, "enamad.label");

  return (
    <a
      referrerPolicy="origin"
      target="_blank"
      rel="noopener noreferrer"
      href={ENAMAD_HREF}
      className="fixed bottom-20 start-3 z-30 opacity-90 transition hover:opacity-100 lg:bottom-4 lg:start-4"
      aria-label={label}
      title={label}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        referrerPolicy="origin"
        src={ENAMAD_SRC}
        alt={label}
        width={80}
        height={80}
        className="h-16 w-16 cursor-pointer object-contain sm:h-20 sm:w-20"
        {...{ code: ENAMAD_CODE }}
      />
    </a>
  );
}
