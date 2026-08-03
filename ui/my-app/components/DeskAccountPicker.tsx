"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Wallet } from "lucide-react";
import {
  isCopyAccount,
  isPropAccount,
} from "@/lib/account-types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import type { Account } from "@/lib/types";

function typeMeta(
  type: string | null | undefined,
  lang: Parameters<typeof t>[0],
) {
  if (type === "real") {
    return {
      label: t(lang, "account.typeReal"),
      tone: "text-amber-300",
      bg: "bg-[#2a2210]",
      ring: "ring-amber-500/40",
      dot: "bg-amber-400",
    };
  }
  if (isCopyAccount(type)) {
    return {
      label: t(lang, "account.typeCopy"),
      tone: "text-fuchsia-300",
      bg: "bg-[#241528]",
      ring: "ring-fuchsia-500/40",
      dot: "bg-fuchsia-400",
    };
  }
  if (isPropAccount(type)) {
    return {
      label: t(lang, "account.typeProp"),
      tone: "text-sky-300",
      bg: "bg-[#102028]",
      ring: "ring-sky-500/40",
      dot: "bg-sky-400",
    };
  }
  if (type === "autotrade") {
    return {
      label: t(lang, "account.typeAutotrade"),
      tone: "text-violet-300",
      bg: "bg-[#1a1528]",
      ring: "ring-violet-500/40",
      dot: "bg-violet-400",
    };
  }
  return {
    label: t(lang, "account.typeDemo"),
    tone: "text-brand-400",
    bg: "bg-[#0f1f1a]",
    ring: "ring-brand-500/40",
    dot: "bg-brand-400",
  };
}

function fmtBal(n: number) {
  return n.toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

type Props = {
  accounts: Account[];
  value: number | null;
  onChange: (accountId: number) => void;
};

export default function DeskAccountPicker({
  accounts,
  value,
  onChange,
}: Props) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    right: number;
    width: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const active =
    accounts.find((a) => a.id === value) ?? accounts[0] ?? null;
  const meta = typeMeta(active?.type, lang);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const width = Math.max(280, Math.min(340, r.width + 40));
      const right = Math.max(8, window.innerWidth - r.right);
      setCoords({ top: r.bottom + 6, right, width });
    };
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t)) return;
      if (menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  if (!active) return null;

  const menu =
    open && mounted && coords
      ? createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label="Accounts"
            className="fixed z-[90] overflow-hidden rounded-xl border border-white/15 bg-[#0c0c10] shadow-2xl shadow-black/80"
            style={{
              top: coords.top,
              right: coords.right,
              width: coords.width,
            }}
          >
            <div className="border-b border-white/10 bg-[#0c0c10] px-3.5 py-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                {t(lang, "account.switch")}
              </p>
            </div>
            <ul className="max-h-[min(360px,50vh)] overflow-y-auto bg-[#0c0c10] p-1.5">
              {accounts.map((a) => {
                const m = typeMeta(a.type, lang);
                const selected = a.id === active.id;
                const bal = Number(a.balance);
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(a.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-start transition ${
                        selected
                          ? "bg-[#1a1a22]"
                          : "bg-[#0c0c10] hover:bg-[#16161c]"
                      }`}
                    >
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ring-1 ${m.bg} ${m.ring}`}
                      >
                        <Wallet size={16} className={m.tone} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${m.bg} ${m.tone}`}
                          >
                            {m.label}
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            #{a.id}
                          </span>
                        </span>
                        <span className="mt-1 block font-mono text-[13px] font-semibold tabular-nums text-white">
                          {fmtBal(bal)}{" "}
                          <span className="text-[11px] font-normal text-zinc-500">
                            {a.currency || "USDT"}
                          </span>
                        </span>
                      </span>
                      {selected ? (
                        <Check size={16} className="shrink-0 text-brand-400" />
                      ) : (
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${m.dot} opacity-40`}
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`group flex h-10 min-w-[148px] items-center gap-2.5 rounded-lg border px-2.5 transition ${
          open
            ? "border-brand-500/50 bg-[#0f1a16]"
            : "border-white/15 bg-[#121216] hover:border-white/25 hover:bg-[#17171c]"
        }`}
      >
        <span
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-md ring-1 ${meta.bg} ${meta.ring}`}
        >
          <Wallet size={14} className={meta.tone} />
        </span>
        <span className="min-w-0 flex-1 text-start">
          <span className="flex items-center gap-1.5">
            <span
              className={`truncate text-[11px] font-bold uppercase tracking-wide ${meta.tone}`}
            >
              {meta.label}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              #{active.id}
            </span>
          </span>
          <span className="mt-0.5 block truncate font-mono text-[12px] font-semibold tabular-nums leading-none text-white">
            {fmtBal(Number(active.balance))}{" "}
            <span className="text-[10px] font-normal text-zinc-500">
              {active.currency || "USDT"}
            </span>
          </span>
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-zinc-500 transition group-hover:text-zinc-300 ${
            open ? "rotate-180 text-brand-400" : ""
          }`}
        />
      </button>
      {menu}
    </>
  );
}
