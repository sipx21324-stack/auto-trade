import { redirect } from "next/navigation";
import Link from "next/link";
import { getUserToken } from "@/lib/session";
import { getUserAccounts } from "@/lib/accounts";
import WithdrawClient from "./WithdrawClient";

export default async function WithdrawPage() {
  const token = await getUserToken();
  if (!token) redirect("/login");

  const accounts = await getUserAccounts();
  const realAccounts = accounts.filter((a) => a.type === "real");

  return (
    <main className="min-h-full bg-background" dir="rtl">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-400">
              Withdraw
            </p>
            <h1 className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              درخواست برداشت
            </h1>
            <p className="mt-1 text-sm text-muted">
              فقط از حساب واقعی می‌توانید برداشت کنید.
            </p>
          </div>
          <Link
            href="/profile"
            className="rounded-lg bg-surface-sunken px-3 py-2 text-xs font-medium text-foreground hover:bg-brand-500/10"
          >
            پروفایل
          </Link>
        </div>

        {realAccounts.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-border-subtle bg-surface p-6 text-center">
            <p className="text-sm text-muted">
              حساب واقعی ندارید. ابتدا یک حساب واقعی بسازید و واریز کنید.
            </p>
            <Link
              href="/dashboard"
              className="mt-4 inline-flex rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"
            >
              ساخت / مدیریت حساب
            </Link>
          </section>
        ) : (
          <WithdrawClient accounts={realAccounts} />
        )}
      </div>
    </main>
  );
}
