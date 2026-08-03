"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CreditCard } from "lucide-react";
import { verifyWalletTomanPayment } from "@/lib/wallet-toman";

function CallbackInner() {
  const params = useSearchParams();
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  const [message, setMessage] = useState("در حال تأیید پرداخت…");
  const [balance, setBalance] = useState<number | null>(null);
  const [added, setAdded] = useState(0);
  const [accountId, setAccountId] = useState<number | null>(null);

  useEffect(() => {
    const Authority = params.get("Authority") ?? "";
    const Status = params.get("Status") ?? "";
    const paymentId = params.get("paymentId") ?? undefined;
    const accountIdParam = params.get("accountId");

    if (!Authority) {
      setState("fail");
      setMessage("پارامتر Authority از زرین‌پال دریافت نشد.");
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await verifyWalletTomanPayment({
          Authority,
          Status,
          paymentId,
        });
        if (cancelled) return;
        setAdded(res.creditUsdt);
        setBalance(res.balance);
        setAccountId(res.accountId);
        if (res.ok) {
          setState("ok");
          setMessage(
            res.creditUsdt > 0
              ? `${res.creditUsdt} USDT به کیف‌پول شما اضافه شد.`
              : res.message,
          );
        } else {
          setState("fail");
          setMessage(res.message || "پرداخت ناموفق بود.");
        }
      } catch (err) {
        if (cancelled) return;
        setState("fail");
        setMessage(
          (err as { response?: { data?: { message?: string } } })?.response
            ?.data?.message ??
            (err as Error).message ??
            "خطا در تأیید پرداخت",
        );
        if (accountIdParam) setAccountId(Number(accountIdParam) || null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params]);

  const walletHref = "/wallet";

  return (
    <div className="flex min-h-full items-center justify-center bg-[#09090b] p-6" dir="rtl">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#121214] p-6 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/15 text-brand-400">
          <CreditCard size={22} />
        </div>
        <h1 className="text-lg font-semibold text-white">
          {state === "loading"
            ? "تأیید پرداخت"
            : state === "ok"
              ? "پرداخت موفق"
              : "پرداخت ناموفق"}
        </h1>
        <p className="mt-2 text-sm text-zinc-400">{message}</p>
        {balance != null && state === "ok" && (
          <p className="mt-1 font-mono text-sm text-brand-300">
            موجودی: {balance} USDT
            {added > 0 ? ` (+${added})` : ""}
          </p>
        )}
        <Link
          href={walletHref}
          className="mt-6 inline-flex rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-semibold text-[#09090b] transition hover:bg-brand-400"
        >
          بازگشت به ولت
        </Link>
      </div>
    </div>
  );
}

export default function WalletChargeCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full items-center justify-center bg-[#09090b] p-6 text-sm text-zinc-500">
          در حال بارگذاری…
        </div>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
