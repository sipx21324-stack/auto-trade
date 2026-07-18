"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createAccount, type CreateAccountState } from "@/app/(site)/account-actions";
import {
  deposit,
  type TxState,
} from "@/app/(site)/account-transactions-actions";
import { Button, Badge } from "@/components/ui";
import { X } from "lucide-react";
import type { Account } from "@/lib/types";

function DemoFundControls({ account }: { account: Account }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: (p: TxState, fd: FormData) => Promise<TxState>) {
    setError(null);
    const fd = new FormData();
    fd.set("accountId", String(account.id));
    fd.set("amount", amount);
    startTransition(async () => {
      const res = await action(undefined, fd);
      if (res?.error) setError(res.error);
      else {
        setOpen(false);
        setAmount("");
        router.refresh();
      }
    });
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-xs font-medium text-brand-600 transition-colors hover:text-brand-500 dark:text-brand-300"
      >
        {open ? "Close" : "Add demo funds"}
      </button>

      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-lg  bg-surface-sunken px-3 py-2 text-sm text-foreground border  placeholder:text-muted outline-none focus:ring-2 focus:ring-brand-500/30"
          />
          <Button size="sm" fullWidth loading={pending} onClick={() => run(deposit)}>
            Add demo funds
          </Button>
          {error && <p className="text-xs text-loss-500">{error}</p>}
        </div>
      )}
    </div>
  );
}

function DemoFundPopup({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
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
      if (res?.error) setError(res.error);
      else {
        setAmount("");
        router.refresh();
        onClose();
      }
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgb(127 127 127 / 73%)" , width: "100vw" , height: "100vh" ,top: "0" , left: "0" , right: "0" , bottom: "0" , zIndex: "50" }}>
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-6 shadow-floating"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className=" right-3 top-3 float-right text-muted transition-colors hover:text-foreground"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col gap-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Fund your demo account</h3>
            <p className="mt-1 text-xs text-muted">
              Add virtual funds to start placing bets.
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-surface-sunken px-3 py-2">
            <span className="text-xs text-muted">Current balance</span>
            <span className="text-sm font-semibold text-foreground tabular">
              {Number(account.balance).toLocaleString()} {account.currency}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-foreground">Deposit amount</span>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="e.g. 10000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
              autoFocus
            />
          </div>

          {error && (
            <p className="text-xs text-loss-500">{error}</p>
          )}

          <div className="flex gap-2">
            <Button variant="ghost" size="md" onClick={onClose} className="flex-1">
              Skip
            </Button>
            <Button
              variant="primary"
              size="md"
              loading={pending}
              disabled={!amount || Number(amount) <= 0}
              onClick={handleDeposit}
              className="flex-1"
            >
              Add funds
            </Button>
          </div>
        </div>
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
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(
    accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? null,
  );
  const [creatingType, setCreatingType] = useState<"demo" | "real" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFundPopup, setShowFundPopup] = useState(false);
  const [showAccountsPopup, setShowAccountsPopup] = useState(false);
  const [, startTransition] = useTransition();
  const freshReset = useRef(false);

  useEffect(() => {
    if (freshReset.current) {
      freshReset.current = false;
      setCreatingType(null);
      setOpen(false);
      startTransition(() => router.refresh());
    }
  }, [router, startTransition]);

  const active = accounts.find((a) => a.id === selectedId) ?? accounts[0];

  useEffect(() => {
    onAccountChange?.(active ?? null);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleCreate(type: "demo" | "real") {
    setError(null);
    setCreatingType(type);
    freshReset.current = true;
    const fd = new FormData();
    fd.set("label", type === "demo" ? "Demo Account" : "Real Account");
    fd.set("type", type);
    fd.set("balance", "0");
    startTransition(async () => {
      const res = await createAccount(undefined, fd);
      if (res?.error) {
        setError(res.error);
        setCreatingType(null);
        freshReset.current = false;
      } else if (type === "demo") {
        setShowFundPopup(true);
      }
    });
  }

  const createButtons = (
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant="success"
        size="md"
        disabled={creatingType !== null}
        loading={creatingType === "demo"}
        onClick={() => handleCreate("demo")}
      >
        + Demo
      </Button>
      <Button
        variant="danger"
        size="md"
        disabled={creatingType !== null}
        loading={creatingType === "real"}
        onClick={() => handleCreate("real")}
      >
        + Real
      </Button>
    </div>
  );

  return (
    <div>
      {/* Compact header that opens the accounts popup */}
      <button
        type="button"
        onClick={() => {
          freshReset.current = false;
          setCreatingType(null);
          setError(null);
          setOpen(false);
          setShowAccountsPopup(true);
        }}
        className="flex w-full items-center justify-between rounded-lg bg-surface-sunken px-3 py-2.5 transition-colors hover:bg-brand-500/5"
      >
        <div className="flex items-center gap-2">
          <Badge tone={active?.type === "real" ? "loss" : "profit"}>
            {active ? (active.type === "real" ? "Real" : "Demo") : "—"}
          </Badge>
          <span className="text-sm font-medium text-foreground">
            {active ? active.label : "No account"}
          </span>
        </div>
        <span className="text-xs font-semibold text-foreground tabular">
          {active ? `${Number(active.balance).toLocaleString()} ${active.currency}` : ""}
        </span>
      </button>

      {/* Accounts popup */}
      {showAccountsPopup && (
        <AccountsPopup
          accounts={accounts}
          active={active}
          open={open}
          creatingType={creatingType}
          error={error}
          createButtons={createButtons}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId(id)}
          onClose={() => setShowAccountsPopup(false)}
          onCreate={(type) => {
            handleCreate(type);
            setShowAccountsPopup(false);
          }}
          onClearError={() => setError(null)}
          onSetOpen={(v) => setOpen(v)}
        />
      )}

      {/* Fund popup after demo account creation */}
      {showFundPopup && active?.type === "demo" && (
        <DemoFundPopup
          account={active}
          onClose={() => setShowFundPopup(false)}
        />
      )}
    </div>
  );
}

function AccountsPopup({
  accounts,
  active,
  open,
  creatingType,
  error,
  createButtons,
  selectedId,
  onSelect,
  onClose,
  onCreate,
  onClearError,
  onSetOpen,
}: {
  accounts: Account[];
  active: Account | undefined;
  open: boolean;
  creatingType: "demo" | "real" | null;
  error: string | null;
  createButtons: React.ReactNode;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onClose: () => void;
  onCreate: (type: "demo" | "real") => void;
  onClearError: () => void;
  onSetOpen: (v: boolean) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(250, 235, 215, 0.3)" , width: "100vw" , height: "100vh" ,top: "0" , left: "0" , right: "0" , bottom: "0" , zIndex: "50" }}>
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-6 shadow-floating"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="right-3 top-3 float-right text-muted transition-colors hover:text-foreground"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <h3 className="text-base font-semibold text-foreground">Trading account</h3>

        {accounts.length === 0 ? (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-muted">No accounts yet. Create one to get started.</p>
            {createButtons}
            {error && <p className="text-xs text-loss-500">{error}</p>}
          </div>
        ) : !open ? (
          <div className="mt-4 flex flex-col gap-3">
            <label className="sr-only" htmlFor="account-select-popup">
              Select account
            </label>
            <select
              id="account-select-popup"
              value={selectedId ?? active?.id ?? ""}
              onChange={(e) => onSelect(Number(e.target.value))}
              className="w-full rounded-lg bg-surface-sunken px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-brand-500/30"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} · {a.type === "real" ? "Real" : "Demo"}
                </option>
              ))}
            </select>

            {active && (
              <div className="flex flex-col gap-3 rounded-lg bg-surface-sunken px-3 py-3 text-sm">
                <div className="flex items-center justify-between">
                  <Badge tone={active.type === "real" ? "loss" : "profit"}>
                    {active.type === "real" ? "Real" : "Demo"}
                  </Badge>
                  <span className="font-semibold text-foreground tabular">
                    {Number(active.balance).toLocaleString()} {active.currency}
                  </span>
                </div>

                {active.type === "real" ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-muted">
                      This balance is backed by the TRC20 wallet.
                    </p>
                    <Link
                      href={`/wallet/${active.id}`}
                      onClick={onClose}
                      className="inline-flex w-full items-center justify-center rounded-lg bg-profit-500 px-3 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                    >
                      Deposit USDT
                    </Link>
                  </div>
                ) : (
                  <DemoFundControls account={active} />
                )}
              </div>
            )}

            <Button variant="outline" size="md" fullWidth onClick={() => { onClearError(); onSetOpen(true); }}>
              + New account
            </Button>
          </div>
        ) : (
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-xs text-muted">Choose account type</p>
            {createButtons}
            {error && <p className="text-xs text-loss-500">{error}</p>}
            <Button variant="ghost" size="md" fullWidth onClick={() => onSetOpen(false)}>
              Back
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
