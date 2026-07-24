"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { withdraw } from "@/app/(site)/account-transactions-actions";
import type { Account } from "@/lib/types";

export default function WithdrawClient({ accounts }: { accounts: Account[] }) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(String(accounts[0]?.id ?? ""));
  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [network, setNetwork] = useState<"trc20" | "bep20" | "erc20">("trc20");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selected = accounts.find((a) => String(a.id) === accountId) ?? accounts[0];
  const available = selected ? Number(selected.balance) : 0;

  function submit() {
    setError(null);
    setOk(null);
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) {
      setError("مبلغ معتبر وارد کنید.");
      return;
    }
    if (n > available) {
      setError("موجودی کافی نیست.");
      return;
    }
    if (address.trim().length < 10) {
      setError("آدرس کیف‌پول مقصد را وارد کنید.");
      return;
    }

    const fd = new FormData();
    fd.set("accountId", accountId);
    fd.set("amount", String(n));
    // Backend withdraw currently only needs accountId+amount; address is kept for ops note UX
    startTransition(async () => {
      const res = await withdraw(undefined, fd);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setOk(
        `درخواست برداشت $${n.toLocaleString()} ثبت شد (${network.toUpperCase()}).`,
      );
      setAmount("");
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">
            حساب واقعی
          </label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="w-full rounded-xl border border-border-subtle bg-surface-sunken px-3 py-2.5 text-sm text-foreground outline-none focus:border-brand-500/50"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} — {Number(a.balance).toLocaleString()} {a.currency}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-muted">
            موجودی قابل برداشت:{" "}
            <span className="font-semibold text-foreground">
              ${available.toLocaleString()}
            </span>
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">
            شبکه
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(["trc20", "bep20", "erc20"] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setNetwork(n)}
                className={`rounded-xl border px-2 py-2.5 text-xs font-bold uppercase transition ${
                  network === n
                    ? "border-brand-500/50 bg-brand-500/15 text-brand-300"
                    : "border-border-subtle bg-surface-sunken text-muted hover:text-foreground"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">
            آدرس مقصد
          </label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={
              network === "trc20" ? "T…" : "0x…"
            }
            dir="ltr"
            className="w-full rounded-xl border border-border-subtle bg-surface-sunken px-3 py-2.5 font-mono text-sm text-foreground outline-none focus:border-brand-500/50"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">
            مبلغ (USDT)
          </label>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            dir="ltr"
            className="w-full rounded-xl border border-border-subtle bg-surface-sunken px-3 py-2.5 text-sm tabular-nums text-foreground outline-none focus:border-brand-500/50"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-loss-500/30 bg-loss-500/10 px-3 py-2 text-xs text-loss-500">
            {error}
          </p>
        )}
        {ok && (
          <p className="rounded-lg border border-profit-500/30 bg-profit-500/10 px-3 py-2 text-xs text-profit-500">
            {ok}
          </p>
        )}

        <Button fullWidth size="md" loading={pending} onClick={submit}>
          ثبت درخواست برداشت
        </Button>

        <p className="text-[11px] leading-relaxed text-muted">
          برداشت فقط از حساب واقعی انجام می‌شود. شبکه آدرس باید با شبکه انتخابی
          یکی باشد؛ اشتباه بودن شبکه ممکن است باعث از دست رفتن دارایی شود.
        </p>
      </div>
    </section>
  );
}
