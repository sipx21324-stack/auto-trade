"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";
import { verifyAiCreditPayment } from "@/lib/ai-credits";

function CallbackInner() {
  const params = useSearchParams();
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  const [message, setMessage] = useState("در حال تأیید پرداخت…");
  const [balance, setBalance] = useState<number | null>(null);
  const [added, setAdded] = useState(0);

  useEffect(() => {
    const Authority = params.get("Authority") ?? "";
    const Status = params.get("Status") ?? "";
    const paymentId = params.get("paymentId") ?? undefined;

    if (!Authority) {
      setState("fail");
      setMessage("پارامتر Authority از زرین‌پال دریافت نشد.");
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await verifyAiCreditPayment({
          Authority,
          Status,
          paymentId,
        });
        if (cancelled) return;
        setAdded(res.credits);
        setBalance(res.balance);
        if (res.ok) {
          setState("ok");
          setMessage(
            res.credits > 0
              ? `${res.credits} توکن به حساب شما اضافه شد.`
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
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params]);

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 text-center shadow-floating">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/15 text-brand-400">
          <Sparkles size={22} />
        </div>
        <h1 className="text-lg font-semibold text-foreground">
          {state === "loading"
            ? "تأیید پرداخت"
            : state === "ok"
              ? "پرداخت موفق"
              : "پرداخت ناموفق"}
        </h1>
        <p className="mt-2 text-sm text-muted">{message}</p>
        {balance != null && state === "ok" && (
          <p className="mt-1 text-sm text-brand-300">
            موجودی: {balance} توکن
            {added > 0 ? ` (+${added})` : ""}
          </p>
        )}
        <Link
          href="/dashboard"
          className="mt-6 inline-flex rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:opacity-90"
        >
          بازگشت به داشبورد
        </Link>
      </div>
    </div>
  );
}

export default function AiCreditsCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-full items-center justify-center p-6 text-sm text-muted">
          در حال بارگذاری…
        </div>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
