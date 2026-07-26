"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createAccount } from "@/app/(site)/account-actions";
import { deposit } from "@/app/(site)/account-transactions-actions";
import { Button } from "@/components/ui";
import { ChevronDown, Plus, Wallet, X } from "lucide-react";
import type { Account } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { t, type Lang } from "@/lib/i18n/register";

type PanelMode = "home" | "create" | "fund";

function ModalShell({
  children,
  onClose,
  closeLabel,
}: {
  children: React.ReactNode;
  onClose: () => void;
  closeLabel: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090b]/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-5 shadow-floating"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute end-3 top-3 rounded-md p-1 text-muted transition hover:bg-surface-sunken hover:text-foreground"
          aria-label={closeLabel}
        >
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  );
}

function FundForm({
  account,
  onDone,
  onCancel,
  title,
  subtitle,
  lang,
}: {
  account: Account;
  onDone: () => void;
  onCancel: () => void;
  title: string;
  subtitle: string;
  lang: Lang;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleDeposit() {
    setError(null);
    const fd = new FormData();
    fd.set("accountId", String(account.id));
    fd.set("amount", amount);
    startTransition(async () => {
      const res = await deposit(undefined, fd);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setAmount("");
      router.refresh();
      onDone();
    });
  }

  const presets = account.type === "demo" ? [1_000, 5_000, 10_000] : [];

  return (
    <div className="flex flex-col gap-4 pe-6">
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">{subtitle}</p>
      </div>

      <div className="flex items-center justify-between rounded-lg bg-surface-sunken px-3 py-2.5">
        <span className="text-xs text-muted">{t(lang, "account.currentBalance")}</span>
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {Number(account.balance).toLocaleString()} {account.currency}
        </span>
      </div>

      {presets.length > 0 && (
        <div className="flex gap-1.5">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setAmount(String(p))}
              className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold tabular-nums transition ${
                amount === String(p)
                  ? "bg-brand-500 text-[#09090b]"
                  : "bg-surface-sunken text-muted hover:text-foreground"
              }`}
            >
              {p.toLocaleString()}
            </button>
          ))}
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-foreground">
          {t(lang, "account.fundAmount")}
        </span>
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder={t(lang, "account.fundPlaceholder")}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
          autoFocus
        />
      </label>

      {error && <p className="text-xs text-loss-500">{error}</p>}

      <div className="flex gap-2">
        <Button variant="ghost" size="md" onClick={onCancel} className="flex-1">
          {t(lang, "account.later")}
        </Button>
        <Button
          variant="primary"
          size="md"
          loading={pending}
          disabled={!amount || Number(amount) <= 0}
          onClick={handleDeposit}
          className="flex-1"
        >
          {t(lang, "account.fund")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Compact terminal-style account strip:
 * [Demo ▾]  $12,450.00  [Deposit]
 * Switch / create live in a small popover — not stacked cards.
 */
export default function AccountSelector({
  accounts,
  onAccountChange,
}: {
  accounts: Account[];
  onAccountChange?: (account: Account | null) => void;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<number | null>(
    accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode, setMode] = useState<PanelMode>("home");
  const [creatingType, setCreatingType] = useState<"demo" | "real" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingFundAccountId, setPendingFundAccountId] = useState<number | null>(
    null,
  );
  const [, startTransition] = useTransition();
  const expectNewId = useRef(false);

  const active = useMemo(
    () => accounts.find((a) => a.id === selectedId) ?? accounts[0],
    [accounts, selectedId],
  );

  useEffect(() => {
    if (!accounts.length) {
      setSelectedId(null);
      return;
    }
    if (expectNewId.current) {
      const newest = accounts.reduce((a, b) => (a.id > b.id ? a : b));
      setSelectedId(newest.id);
      expectNewId.current = false;
      setCreatingType(null);
      setPendingFundAccountId(newest.id);
      setMode("fund");
      setMenuOpen(false);
      return;
    }
    if (selectedId == null || !accounts.some((a) => a.id === selectedId)) {
      setSelectedId(accounts.find((a) => a.isActive)?.id ?? accounts[0].id);
    }
  }, [accounts, selectedId]);

  useEffect(() => {
    onAccountChange?.(active ?? null);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuOpen]);

  const hasDemo = accounts.some((a) => a.type === "demo");
  const hasReal = accounts.some((a) => a.type === "real");
  const canCreateMore = !hasDemo || !hasReal;
  const needsFunds =
    !!active && Number(active.balance) <= 0 && active.type === "demo";

  function handleCreate(type: "demo" | "real") {
    if (type === "demo" && hasDemo) {
      setError(t(lang, "account.errDemoExists"));
      return;
    }
    if (type === "real" && hasReal) {
      setError(t(lang, "account.errRealExists"));
      return;
    }
    setError(null);
    setCreatingType(type);
    expectNewId.current = true;
    setPendingFundAccountId(-1);
    const fd = new FormData();
    fd.set(
      "label",
      type === "demo" ? t(lang, "account.demoLabel") : t(lang, "account.realLabel"),
    );
    fd.set("type", type);
    fd.set("balance", "0");
    startTransition(async () => {
      const res = await createAccount(undefined, fd);
      if (res?.error) {
        setError(res.error);
        setCreatingType(null);
        expectNewId.current = false;
        setPendingFundAccountId(null);
        return;
      }
      startTransition(() => router.refresh());
    });
  }

  const fundAccount =
    accounts.find((a) => a.id === pendingFundAccountId) ??
    (mode === "fund" ? active : undefined);

  const typeLabel = (type: string) =>
    type === "real" ? t(lang, "account.typeReal") : t(lang, "account.typeDemo");

  function openFund(accountId: number) {
    setPendingFundAccountId(accountId);
    setMode("fund");
    setMenuOpen(false);
  }

  if (accounts.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-brand-500/35 bg-brand-500/5 px-2.5 py-2">
        <Wallet size={14} className="shrink-0 text-brand-400" />
        <p className="min-w-0 flex-1 text-[11px] leading-snug text-muted">
          {t(lang, "account.emptyTitle")}
        </p>
        <button
          type="button"
          disabled={creatingType !== null}
          onClick={() => handleCreate("demo")}
          className="shrink-0 rounded-md bg-brand-500 px-2.5 py-1 text-[11px] font-semibold text-[#09090b] disabled:opacity-50"
        >
          {creatingType === "demo" ? "…" : t(lang, "account.demo")}
        </button>
        {error && <p className="basis-full text-[10px] text-loss-500">{error}</p>}
      </div>
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      {/* One compact strip — exchange-standard */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border-subtle bg-surface-sunken/50 px-2.5 py-1.5 text-start transition hover:border-brand-500/30 hover:bg-surface-sunken"
          aria-expanded={menuOpen}
          aria-haspopup="listbox"
        >
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
              active?.type === "real"
                ? "bg-loss-500/15 text-loss-500"
                : "bg-profit-500/15 text-profit-500"
            }`}
          >
            {active ? typeLabel(active.type) : "—"}
          </span>
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold tabular-nums text-foreground">
            {active
              ? `$${Number(active.balance).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`
              : "—"}
          </span>
          <ChevronDown
            size={14}
            className={`shrink-0 text-muted transition ${menuOpen ? "rotate-180" : ""}`}
          />
        </button>

        {active && (
          active.type === "demo" ? (
            <button
              type="button"
              onClick={() => openFund(active.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                needsFunds
                  ? "bg-brand-500 text-[#09090b]"
                  : "border border-border-subtle text-muted hover:border-brand-500/40 hover:text-foreground"
              }`}
              title={t(lang, "account.topUpDemo")}
            >
              {needsFunds ? t(lang, "account.fund") : "+"}
            </button>
          ) : (
            <Link
              href={`/wallet/${active.id}`}
              className="shrink-0 rounded-lg border border-border-subtle px-2.5 py-1.5 text-[11px] font-semibold text-muted transition hover:border-profit-500/40 hover:text-profit-500"
              title={t(lang, "account.depositUsdt")}
            >
              +
            </Link>
          )
        )}
      </div>

      {needsFunds && (
        <p className="mt-1 px-0.5 text-[10px] text-amber-500">
          {t(lang, "account.zeroBalance")}
        </p>
      )}

      {/* Popover: switch + create */}
      {menuOpen && (
        <div
          className="absolute inset-x-0 top-[calc(100%+4px)] z-30 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-floating"
          role="listbox"
        >
          {accounts.map((a) => {
            const selected = a.id === active?.id;
            return (
              <button
                key={a.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setSelectedId(a.id);
                  setMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-start transition ${
                  selected
                    ? "bg-brand-500/10"
                    : "hover:bg-surface-sunken"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      a.type === "real"
                        ? "bg-loss-500/15 text-loss-500"
                        : "bg-profit-500/15 text-profit-500"
                    }`}
                  >
                    {typeLabel(a.type)}
                  </span>
                  <span className="text-xs text-foreground">{a.label}</span>
                </span>
                <span className="text-[11px] font-semibold tabular-nums text-muted">
                  ${Number(a.balance).toLocaleString()}
                </span>
              </button>
            );
          })}

          {canCreateMore && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("create");
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-1.5 border-t border-border-subtle px-3 py-2.5 text-[11px] font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground"
            >
              <Plus size={13} />
              {!hasDemo
                ? t(lang, "account.createDemoAccount")
                : t(lang, "account.createRealAccount")}
            </button>
          )}
        </div>
      )}

      {mode === "create" && (
        <ModalShell
          closeLabel={t(lang, "account.close")}
          onClose={() => {
            setMode("home");
            setError(null);
          }}
        >
          <div className="flex flex-col gap-4 pe-6">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                {t(lang, "account.createTitle")}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t(lang, "account.createBody")}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="success"
                size="md"
                disabled={creatingType !== null || hasDemo}
                loading={creatingType === "demo"}
                onClick={() => handleCreate("demo")}
              >
                {t(lang, "account.demo")}
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={creatingType !== null || hasReal}
                loading={creatingType === "real"}
                onClick={() => handleCreate("real")}
              >
                {t(lang, "account.real")}
              </Button>
            </div>
            {error && <p className="text-xs text-loss-500">{error}</p>}
            <Button
              variant="ghost"
              size="sm"
              fullWidth
              onClick={() => {
                setMode("home");
                setError(null);
              }}
            >
              {t(lang, "account.cancel")}
            </Button>
          </div>
        </ModalShell>
      )}

      {mode === "fund" && fundAccount?.type === "demo" && (
        <ModalShell
          closeLabel={t(lang, "account.close")}
          onClose={() => {
            setMode("home");
            setPendingFundAccountId(null);
          }}
        >
          <FundForm
            account={fundAccount}
            lang={lang}
            title={
              Number(fundAccount.balance) <= 0
                ? t(lang, "account.fundNextTitle")
                : t(lang, "account.fundNextTopUp")
            }
            subtitle={
              Number(fundAccount.balance) <= 0
                ? t(lang, "account.fundNextSubtitleZero")
                : t(lang, "account.fundNextSubtitle")
            }
            onCancel={() => {
              setMode("home");
              setPendingFundAccountId(null);
            }}
            onDone={() => {
              setMode("home");
              setPendingFundAccountId(null);
            }}
          />
        </ModalShell>
      )}

      {mode === "fund" && fundAccount?.type === "real" && (
        <ModalShell
          closeLabel={t(lang, "account.close")}
          onClose={() => {
            setMode("home");
            setPendingFundAccountId(null);
          }}
        >
          <div className="flex flex-col gap-4 pe-6">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                {t(lang, "account.realNextTitle")}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {t(lang, "account.realNextBody")}
              </p>
            </div>
            <Link
              href={`/wallet/${fundAccount.id}`}
              className="inline-flex w-full items-center justify-center rounded-lg bg-profit-500 px-3 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
              onClick={() => {
                setMode("home");
                setPendingFundAccountId(null);
              }}
            >
              {t(lang, "account.goDeposit")}
            </Link>
            <Button
              variant="ghost"
              size="sm"
              fullWidth
              onClick={() => {
                setMode("home");
                setPendingFundAccountId(null);
              }}
            >
              {t(lang, "account.later")}
            </Button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
