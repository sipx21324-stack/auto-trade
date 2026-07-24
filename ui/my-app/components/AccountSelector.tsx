"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createAccount } from "@/app/(site)/account-actions";
import { deposit } from "@/app/(site)/account-transactions-actions";
import { Button, Badge } from "@/components/ui";
import { Plus, Wallet, X } from "lucide-react";
import type { Account } from "@/lib/types";

type PanelMode = "home" | "create" | "fund";

function ModalShell({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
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
          aria-label="Close"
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
}: {
  account: Account;
  onDone: () => void;
  onCancel: () => void;
  title: string;
  subtitle: string;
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
        <span className="text-xs text-muted">موجودی فعلی</span>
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
        <span className="text-sm font-medium text-foreground">مبلغ شارژ</span>
        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="مثلاً 10000"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
          autoFocus
        />
      </label>

      {error && <p className="text-xs text-loss-500">{error}</p>}

      <div className="flex gap-2">
        <Button variant="ghost" size="md" onClick={onCancel} className="flex-1">
          بعداً
        </Button>
        <Button
          variant="primary"
          size="md"
          loading={pending}
          disabled={!amount || Number(amount) <= 0}
          onClick={handleDeposit}
          className="flex-1"
        >
          شارژ حساب
        </Button>
      </div>
    </div>
  );
}

export default function AccountSelector({
  accounts,
  onAccountChange,
}: {
  accounts: Account[];
  onAccountChange?: (account: Account | null) => void;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<number | null>(
    accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? null,
  );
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

  // After create + refresh, select newest account and open fund step if needed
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
      return;
    }
    if (selectedId == null || !accounts.some((a) => a.id === selectedId)) {
      setSelectedId(accounts.find((a) => a.isActive)?.id ?? accounts[0].id);
    }
  }, [accounts, selectedId]);

  useEffect(() => {
    onAccountChange?.(active ?? null);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasDemo = accounts.some((a) => a.type === "demo");
  const hasReal = accounts.some((a) => a.type === "real");
  const canCreateMore = !hasDemo || !hasReal;

  const needsFunds =
    !!active && Number(active.balance) <= 0 && active.type === "demo";

  function handleCreate(type: "demo" | "real") {
    if (type === "demo" && hasDemo) {
      setError("شما قبلاً یک حساب دمو دارید. از همان حساب استفاده کنید.");
      return;
    }
    if (type === "real" && hasReal) {
      setError("شما قبلاً یک حساب واقعی دارید. از همان حساب استفاده کنید.");
      return;
    }
    setError(null);
    setCreatingType(type);
    expectNewId.current = true;
    setPendingFundAccountId(-1); // sentinel: open next-step modal after refresh
    const fd = new FormData();
    fd.set("label", type === "demo" ? "Demo Account" : "Real Account");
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

  return (
    <div className="space-y-3">
      {/* ── Empty: must create first ───────────────────────────── */}
      {accounts.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-brand-500/40 bg-brand-500/5 p-3">
          <div className="flex items-start gap-2">
            <Wallet size={16} className="mt-0.5 shrink-0 text-brand-400" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                هنوز حسابی ندارید
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                برای شروع ترید، یک حساب بسازید. دمو با پول مجازی؛ واقعی با واریز
                USDT.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="success"
              size="md"
              disabled={creatingType !== null || hasDemo}
              loading={creatingType === "demo"}
              onClick={() => handleCreate("demo")}
            >
              ساخت دمو
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={creatingType !== null || hasReal}
              loading={creatingType === "real"}
              onClick={() => handleCreate("real")}
            >
              ساخت واقعی
            </Button>
          </div>
          {error && <p className="text-xs text-loss-500">{error}</p>}
        </div>
      ) : (
        <>
          {/* ── Active account summary ─────────────────────────── */}
          <div className="rounded-xl border border-border-subtle bg-surface-sunken/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge tone={active?.type === "real" ? "loss" : "profit"}>
                    {active?.type === "real" ? "Real" : "Demo"}
                  </Badge>
                  <span className="truncate text-sm font-semibold text-foreground">
                    {active?.label}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-muted">حساب فعال برای ترید</p>
              </div>
              <div className="text-end">
                <p className="text-sm font-bold tabular-nums text-foreground">
                  {active
                    ? Number(active.balance).toLocaleString()
                    : "—"}
                </p>
                <p className="text-[10px] text-muted">{active?.currency}</p>
              </div>
            </div>

            {/* Zero-balance nudge — primary next step */}
            {needsFunds && (
              <div className="mt-3 space-y-2 rounded-lg border border-brand-500/35 bg-brand-500/10 p-2.5">
                <p className="text-[11px] font-medium leading-relaxed text-brand-200">
                  موجودی صفر است. برای شروع ترید، حساب دمو را شارژ کنید.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  onClick={() => {
                    if (active) setPendingFundAccountId(active.id);
                    setMode("fund");
                  }}
                >
                  شارژ حساب دمو
                </Button>
              </div>
            )}

            {/* Funded demo / real — secondary deposit actions */}
            {active && !needsFunds && (
              <div className="mt-3">
                {active.type === "demo" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      setPendingFundAccountId(active.id);
                      setMode("fund");
                    }}
                  >
                    افزایش موجودی دمو
                  </Button>
                ) : (
                  <Link
                    href={`/wallet/${active.id}`}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-profit-500 px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90"
                  >
                    واریز USDT
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* ── Switch account (if more than one) ──────────────── */}
          {accounts.length > 1 && (
            <div className="space-y-1.5">
              <p className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                تعویض حساب
              </p>
              <div className="flex flex-col gap-1">
                {accounts.map((a) => {
                  const selected = a.id === active?.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedId(a.id)}
                      className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-start transition ${
                        selected
                          ? "bg-brand-500/15 ring-1 ring-brand-500/35"
                          : "bg-surface-sunken/60 hover:bg-surface-sunken"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Badge tone={a.type === "real" ? "loss" : "profit"}>
                          {a.type === "real" ? "Real" : "Demo"}
                        </Badge>
                        <span className="text-xs font-medium text-foreground">
                          {a.label}
                        </span>
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-muted">
                        {Number(a.balance).toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Create another — only if missing demo or real ──── */}
          {canCreateMore ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("create");
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs font-medium text-muted transition hover:border-brand-500/40 hover:bg-brand-500/5 hover:text-brand-300"
            >
              <Plus size={14} />
              {!hasDemo
                ? "ساخت حساب دمو"
                : !hasReal
                  ? "ساخت حساب واقعی"
                  : "ساخت حساب جدید"}
            </button>
          ) : (
            <p className="px-1 text-center text-[10px] leading-relaxed text-muted">
              حداکثر یک حساب دمو و یک حساب واقعی دارید. از همان‌ها استفاده کنید.
            </p>
          )}
        </>
      )}

      {/* Create modal */}
      {mode === "create" && (
        <ModalShell
          onClose={() => {
            setMode("home");
            setError(null);
          }}
        >
          <div className="flex flex-col gap-4 pe-6">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                ساخت حساب جدید
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                حداکثر یک دمو و یک واقعی. دمو: پول مجازی؛ واقعی: واریز USDT.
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
                دمو
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={creatingType !== null || hasReal}
                loading={creatingType === "real"}
                onClick={() => handleCreate("real")}
              >
                واقعی
              </Button>
            </div>
            {(hasDemo || hasReal) && (
              <p className="text-[11px] text-muted">
                {hasDemo && hasReal
                  ? "هر دو نوع حساب را دارید."
                  : hasDemo
                    ? "حساب دمو دارید — فقط می‌توانید واقعی بسازید."
                    : "حساب واقعی دارید — فقط می‌توانید دمو بسازید."}
              </p>
            )}
            {error && <p className="text-xs text-loss-500">{error}</p>}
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
              انصراف
            </Button>
          </div>
        </ModalShell>
      )}

      {/* Fund modal — after create or when user taps شارژ */}
      {mode === "fund" && fundAccount?.type === "demo" && (
        <ModalShell
          onClose={() => {
            setMode("home");
            setPendingFundAccountId(null);
          }}
        >
          <FundForm
            account={fundAccount}
            title={
              Number(fundAccount.balance) <= 0
                ? "گام بعدی: شارژ حساب دمو"
                : "افزایش موجودی دمو"
            }
            subtitle={
              Number(fundAccount.balance) <= 0
                ? "حساب ساخته شد. الان مبلغ مجازی اضافه کنید تا بتوانید ترید کنید."
                : "مبلغ مجازی به موجودی حساب دمو اضافه می‌شود."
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

      {/* Real account just created — point to wallet */}
      {mode === "fund" && fundAccount?.type === "real" && (
        <ModalShell
          onClose={() => {
            setMode("home");
            setPendingFundAccountId(null);
          }}
        >
          <div className="flex flex-col gap-4 pe-6">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                گام بعدی: واریز USDT
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                حساب واقعی ساخته شد. برای ترید باید از کیف‌پول TRC20 واریز کنید.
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
              رفتن به صفحه واریز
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
              بعداً
            </Button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
