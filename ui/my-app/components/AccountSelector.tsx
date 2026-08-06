"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api-client";

function apiErr(e: unknown, fallback: string) {
  const msg = (e as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(", ") || fallback;
  if (typeof msg === "string" && msg.trim()) return msg;
  return fallback;
}
import {
  readStoredTradingAccountId,
  writeStoredTradingAccountId,
} from "@/lib/trading-account-storage";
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
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) {
      setError(lang === "fa" ? "مبلغ معتبر وارد کن" : "Enter a valid amount");
      return;
    }
    startTransition(async () => {
      try {
        await api.post(`/accounts/${account.id}/deposit`, {
          amount: n,
          currency: account.currency || "USDT",
        });
        setAmount("");
        router.refresh();
        onDone();
      } catch (e) {
        setError(apiErr(e, "Deposit failed"));
      }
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
  demoOnly = false,
}: {
  accounts: Account[];
  onAccountChange?: (account: Account | null) => void;
  /** Practice desk — only demo accounts; hide real create. */
  demoOnly?: boolean;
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

  // Keep last known account across transient empty polls so BetPanel does not
  // reset (green ready flicker / stuck "Start Auto").
  const lastActiveRef = useRef<Account | null>(null);

  const active = useMemo(() => {
    if (!accounts.length) return lastActiveRef.current;
    const hit =
      (selectedId != null
        ? accounts.find((a) => a.id === selectedId)
        : undefined) ??
      accounts.find((a) => a.isActive) ??
      accounts[0] ??
      null;
    if (hit) lastActiveRef.current = hit;
    return hit;
  }, [accounts, selectedId]);

  useEffect(() => {
    // Transient empty list (filter miss / poll) — keep prior selectedId.
    if (!accounts.length) return;
    if (expectNewId.current) {
      const newest = accounts.reduce((a, b) => (a.id > b.id ? a : b));
      setSelectedId(newest.id);
      expectNewId.current = false;
      setCreatingType(null);
      setPendingFundAccountId(newest.id);
      setMode("fund");
      setMenuOpen(false);
      writeStoredTradingAccountId(newest.userId, newest.id);
      return;
    }
    if (selectedId != null && accounts.some((a) => a.id === selectedId)) {
      return;
    }
    const ownerId = accounts[0]?.userId;
    const stored = readStoredTradingAccountId(ownerId);
    if (stored != null && accounts.some((a) => a.id === stored)) {
      setSelectedId(stored);
      return;
    }
    setSelectedId(accounts.find((a) => a.isActive)?.id ?? accounts[0].id);
  }, [accounts, selectedId]);

  useEffect(() => {
    // Never push null up just because the list briefly emptied.
    if (!active) return;
    onAccountChange?.(active);
  }, [
    active?.id,
    active?.balance,
    active?.frozenBalance,
    active?.isActive,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  function selectAccount(id: number) {
    setSelectedId(id);
    setMenuOpen(false);
    const acc = accounts.find((a) => a.id === id);
    if (acc) writeStoredTradingAccountId(acc.userId, id);
    // Sync active flag only — do not refresh the whole tree (avoids balance flash).
    void api.patch(`/accounts/${id}`, { isActive: true }).catch(() => undefined);
  }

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
  const canCreateMore = demoOnly ? !hasDemo : !hasDemo || !hasReal;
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
    startTransition(async () => {
      try {
        await api.post("/accounts", {
          label:
            type === "demo"
              ? t(lang, "account.demoLabel")
              : t(lang, "account.realLabel"),
          type,
          balance: 0,
          currency: "USDT",
        });
        startTransition(() => router.refresh());
      } catch (e) {
        setError(apiErr(e, "Failed to create account"));
        setCreatingType(null);
        expectNewId.current = false;
        setPendingFundAccountId(null);
      }
    });
  }

  const fundAccount =
    accounts.find((a) => a.id === pendingFundAccountId) ??
    (mode === "fund" ? active : undefined);

  const typeLabel = (type: string) => {
    if (type === "real") return t(lang, "account.typeReal");
    if (type === "prop" || type === "challenge")
      return t(lang, "account.typeProp");
    if (type === "autotrade") return t(lang, "account.typeAutotrade");
    return t(lang, "account.typeDemo");
  };

  function openFund(accountId: number) {
    setPendingFundAccountId(accountId);
    setMode("fund");
    setMenuOpen(false);
  }

  if (accounts.length === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-dashed border-brand-500/40 bg-gradient-to-br from-brand-500/[0.07] to-transparent p-3.5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500/15 text-brand-500">
            <Wallet size={18} strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-foreground">
              {t(lang, "account.emptyTitle")}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {t(lang, "account.emptyBody")}
            </p>
            <button
              type="button"
              disabled={creatingType !== null}
              onClick={() => handleCreate("demo")}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-2 text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-50"
            >
              <Plus size={14} strokeWidth={2.4} />
              {creatingType === "demo" ? "…" : t(lang, "account.createDemo")}
            </button>
            {error && (
              <p className="mt-2 text-[11px] text-loss-500">{error}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isReal = active?.type === "real";
  const accent = isReal
    ? "from-amber-500/20 via-amber-500/5 to-transparent"
    : "from-brand-500/20 via-brand-500/5 to-transparent";
  const typeTone = isReal
    ? "bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/25"
    : "bg-brand-500/15 text-brand-400 ring-1 ring-brand-500/25";
  const barTone = isReal ? "bg-amber-500" : "bg-brand-500";

  return (
    <div className="relative" ref={menuRef}>
      <div
        className={`relative overflow-hidden rounded-xl border border-border-subtle bg-surface bg-gradient-to-br ${accent}`}
      >
        <span
          aria-hidden
          className={`absolute inset-y-0 start-0 w-[3px] ${barTone}`}
        />

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="flex w-full items-stretch gap-3 px-3.5 py-3 text-start transition hover:bg-white/[0.02]"
          aria-expanded={menuOpen}
          aria-haspopup="listbox"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-sunken/80 text-foreground/80 ring-1 ring-border-subtle">
            <Wallet size={18} strokeWidth={1.75} />
          </span>

          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${typeTone}`}
              >
                {active ? typeLabel(active.type) : "—"}
              </span>
              <span className="truncate text-[11px] text-muted">
                {active?.label ?? t(lang, "account.switch")}
              </span>
            </span>
            <span className="mt-1 block text-[22px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
              {active
                ? `$${Number(active.balance).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : "—"}
            </span>
            {active && Number(active.frozenBalance ?? 0) > 0 && (
              <span className="mt-1.5 block text-[13px] font-semibold tabular-nums text-amber-400">
                {t(lang, "trade.frozenLabel")}: $
                {Number(active.frozenBalance).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            )}
            <span className="mt-1 block text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
              {active?.currency ?? "USDT"} · {t(lang, "account.activeForTrade")}
            </span>
          </span>

          <span className="flex shrink-0 flex-col items-end justify-between self-stretch py-0.5">
            <ChevronDown
              size={16}
              className={`text-muted transition ${menuOpen ? "rotate-180" : ""}`}
            />
            <span className="text-[10px] font-medium text-muted">
              {t(lang, "account.switch")}
            </span>
          </span>
        </button>

        {active && (
          <div className="flex gap-2 border-t border-border-subtle/80 px-3.5 py-2.5">
            {active.type === "demo" ? (
              <button
                type="button"
                onClick={() => openFund(active.id)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-semibold transition ${
                  needsFunds
                    ? "bg-brand-500 text-[#09090b] shadow-[0_0_20px_-8px_rgb(4_172_121_/_0.55)]"
                    : "bg-surface-sunken text-foreground ring-1 ring-border-subtle hover:ring-brand-500/35"
                }`}
              >
                <Plus size={14} strokeWidth={2.4} />
                {needsFunds
                  ? t(lang, "account.fund")
                  : t(lang, "account.topUpDemo")}
              </button>
            ) : (
              <Link
                href="/wallet"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500/90 py-2 text-[12px] font-semibold text-[#09090b] transition hover:bg-amber-400"
              >
                <Plus size={14} strokeWidth={2.4} />
                {t(lang, "account.depositUsdt")}
              </Link>
            )}
          </div>
        )}
      </div>

      {needsFunds && (
        <p className="mt-1.5 px-1 text-[11px] leading-snug text-amber-500">
          {t(lang, "account.zeroBalance")}
        </p>
      )}

      {active?.type === "real" && (
        <p className="mt-1.5 px-1 text-[11px] leading-snug text-muted">
          {t(lang, "trade.realCustodialNote")}
        </p>
      )}

      {menuOpen && (
        <div
          className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-floating"
          role="listbox"
        >
          <div className="border-b border-border-subtle px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              {t(lang, "account.switch")}
            </p>
          </div>
          <div className="p-1.5">
            {accounts.map((a) => {
              const selected = a.id === active?.id;
              const real = a.type === "real";
              const prop = a.type === "prop" || a.type === "challenge";
              const autotrade = a.type === "autotrade";
              const tone = real
                ? "bg-amber-500/15 text-amber-400"
                : prop
                  ? "bg-sky-500/15 text-sky-300"
                  : autotrade
                    ? "bg-violet-500/15 text-violet-300"
                    : "bg-brand-500/15 text-brand-400";
              return (
                <button
                  key={a.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    selectAccount(a.id);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-start transition ${
                    selected
                      ? "bg-brand-500/10 ring-1 ring-brand-500/25"
                      : "hover:bg-surface-sunken"
                  }`}
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tone}`}
                  >
                    <Wallet size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${tone}`}
                      >
                        {typeLabel(a.type)}
                      </span>
                      <span className="truncate text-[12px] font-medium text-foreground">
                        {a.label}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[11px] font-semibold tabular-nums text-muted">
                      $
                      {Number(a.balance).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      {a.currency}
                    </span>
                  </span>
                  {selected && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                  )}
                </button>
              );
            })}
          </div>

          {canCreateMore && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("create");
                setMenuOpen(false);
              }}
              className="flex w-full items-center gap-2 border-t border-border-subtle px-3.5 py-3 text-[12px] font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground"
            >
              <Plus size={14} />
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
            <div className={`grid gap-2 ${demoOnly ? "grid-cols-1" : "grid-cols-2"}`}>
              <Button
                variant="success"
                size="md"
                disabled={creatingType !== null || hasDemo}
                loading={creatingType === "demo"}
                onClick={() => handleCreate("demo")}
              >
                {t(lang, "account.demo")}
              </Button>
              {!demoOnly && (
                <Button
                  variant="primary"
                  size="md"
                  disabled={creatingType !== null || hasReal}
                  loading={creatingType === "real"}
                  onClick={() => handleCreate("real")}
                >
                  {t(lang, "account.real")}
                </Button>
              )}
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
              href="/wallet"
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
