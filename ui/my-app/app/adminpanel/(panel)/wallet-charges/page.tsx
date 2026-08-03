import { CreditCard } from "lucide-react";
import {
  getWalletTomanCharges,
  type WalletTomanChargeView,
} from "@/lib/dal";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("fa-IR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    paid: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/30",
    pending: "bg-amber-500/15 text-amber-400 ring-amber-500/30",
    failed: "bg-red-500/15 text-red-400 ring-red-500/30",
    cancelled: "bg-zinc-500/15 text-zinc-400 ring-zinc-500/30",
  };
  const cls = map[status] ?? map.cancelled;
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${cls}`}
    >
      {status}
    </span>
  );
}

export default async function AdminWalletChargesPage() {
  const rows: WalletTomanChargeView[] = await getWalletTomanCharges();
  const paid = rows.filter((r) => r.status === "paid");
  const sumUsdt = paid.reduce((s, r) => s + Number(r.creditUsdt || 0), 0);
  const sumToman = paid.reduce((s, r) => s + Number(r.amountToman || 0), 0);

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <CreditCard size={22} className="text-emerald-400" />
          لاگ شارژ تومانی
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          پرداخت‌های درگاه زرین‌پال برای شارژ کیف پول
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-zinc-500">کل رکوردها</p>
          <p className="mt-1 font-mono text-lg font-semibold text-white">
            {rows.length}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-zinc-500">موفق (USDT)</p>
          <p className="mt-1 font-mono text-lg font-semibold text-emerald-400">
            {sumUsdt.toLocaleString(undefined, { maximumFractionDigits: 4 })}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-zinc-500">موفق (تومان)</p>
          <p className="mt-1 font-mono text-lg font-semibold text-white">
            {sumToman.toLocaleString("fa-IR")}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
        <table className="w-full min-w-[900px] text-right text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-white/[0.03] text-[11px] uppercase tracking-wide text-zinc-500">
              <th className="px-3 py-3 font-medium">#</th>
              <th className="px-3 py-3 font-medium">وضعیت</th>
              <th className="px-3 py-3 font-medium">حساب</th>
              <th className="px-3 py-3 font-medium">کاربر</th>
              <th className="px-3 py-3 font-medium">پکیج</th>
              <th className="px-3 py-3 font-medium">تومان</th>
              <th className="px-3 py-3 font-medium">USDT</th>
              <th className="px-3 py-3 font-medium">Authority</th>
              <th className="px-3 py-3 font-medium">RefId</th>
              <th className="px-3 py-3 font-medium">زمان</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="px-3 py-10 text-center text-zinc-500"
                >
                  هنوز پرداختی ثبت نشده است.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.id}
                  className="text-zinc-300 transition hover:bg-white/[0.02]"
                >
                  <td className="px-3 py-2.5 font-mono text-zinc-500">
                    {r.id}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-mono text-white">
                      #{r.accountId}
                    </span>
                    {r.accountLabel ? (
                      <span className="mt-0.5 block text-[11px] text-zinc-500">
                        {r.accountLabel}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-[12px]">
                    {r.userEmail || r.userPhone || "—"}
                    {r.userId != null ? (
                      <span className="mt-0.5 block text-[10px] text-zinc-600">
                        uid {r.userId}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px]">
                    {r.packageId}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">
                    {Number(r.amountToman).toLocaleString("fa-IR")}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-emerald-400">
                    {Number(r.creditUsdt).toLocaleString(undefined, {
                      maximumFractionDigits: 4,
                    })}
                  </td>
                  <td className="max-w-[120px] truncate px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                    {r.authority || "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[12px]">
                    {r.refId || "—"}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-zinc-500">
                    <div>{formatDate(r.paidAt || r.createdAt)}</div>
                    {r.errorMessage ? (
                      <div className="mt-1 max-w-[160px] truncate text-red-400">
                        {r.errorMessage}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
