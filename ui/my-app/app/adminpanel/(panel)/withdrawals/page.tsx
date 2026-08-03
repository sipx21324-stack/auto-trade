import { Suspense } from "react";
import Link from "next/link";
import {
  getAdminWithdrawals,
  type AdminWithdrawalView,
} from "@/lib/dal";

function parseNote(note: string | null): {
  network: string | null;
  address: string | null;
  rest: string | null;
} {
  if (!note) return { network: null, address: null, rest: null };
  const network = note.match(/network=([A-Za-z0-9_-]+)/i)?.[1] ?? null;
  const address = note.match(/address=([^\s|]+)/i)?.[1] ?? null;
  const cleaned = note
    .replace(/network=[A-Za-z0-9_-]+/gi, "")
    .replace(/address=[^\s|]+/gi, "")
    .replace(/\|\s*/g, " ")
    .trim();
  return { network, address, rest: cleaned || null };
}

function fmtUsd(n: number | string) {
  return `$${Number(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function WithdrawalsTable({ rows }: { rows: AdminWithdrawalView[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/[.1]">
      <table className="w-full text-left text-sm">
        <thead className="bg-white/[.04] text-[11px] uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="px-4 py-3 font-medium">#</th>
            <th className="px-4 py-3 font-medium">User</th>
            <th className="px-4 py-3 font-medium">Account</th>
            <th className="px-4 py-3 font-medium">Amount</th>
            <th className="px-4 py-3 font-medium">Network / Destination address</th>
            <th className="px-4 py-3 font-medium">Note</th>
            <th className="px-4 py-3 font-medium">Requested</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">
                No withdrawal requests yet.
              </td>
            </tr>
          )}
          {rows.map((r) => {
            const { network, address, rest } = parseNote(r.note);
            return (
              <tr
                key={r.id}
                className="border-t border-white/[.06] text-zinc-200 hover:bg-white/[.02]"
              >
                <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                  #{r.id}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-0.5">
                    {r.userEmail ? (
                      <a
                        href={`mailto:${r.userEmail}`}
                        className="text-sm font-medium text-zinc-100 hover:text-sky-300"
                      >
                        {r.userEmail}
                      </a>
                    ) : (
                      <span className="text-zinc-500">no email</span>
                    )}
                    <span className="text-[11px] text-zinc-500">
                      {r.userName ? `${r.userName} · ` : ""}u:{r.userId}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/adminpanel/accounts/${r.accountId}/wallet-log`}
                    className="text-sm text-amber-300/90 hover:text-amber-200"
                  >
                    #{r.accountId}
                    {r.accountLabel ? ` · ${r.accountLabel}` : ""}
                  </Link>
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums text-rose-300">
                  −{fmtUsd(r.amount)}
                  <span className="ms-1 text-[10px] font-normal text-zinc-500">
                    {r.currency}
                  </span>
                </td>
                <td className="px-4 py-3 align-top">
                  {network || address ? (
                    <div className="flex min-w-[280px] max-w-md flex-col gap-1.5">
                      {network && (
                        <span className="w-fit rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-indigo-300">
                          {network}
                        </span>
                      )}
                      {address ? (
                        <code
                          className="block break-all font-mono text-[12px] leading-relaxed text-zinc-100"
                          dir="ltr"
                        >
                          {address}
                        </code>
                      ) : (
                        <span className="text-zinc-600">آدرس ثبت نشده</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-zinc-600">
                      — (درخواست قدیمی · بدون آدرس)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-[11px] text-zinc-500">
                  {rest ?? "—"}
                </td>
                <td className="px-4 py-3 text-xs text-zinc-500 whitespace-nowrap">
                  {new Date(r.createdAt).toLocaleString()}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

async function WithdrawalsContent() {
  const rows = await getAdminWithdrawals();
  const totalUsd = rows.reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="flex flex-col gap-6">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            Requests
          </p>
          <p className="mt-2 text-2xl font-bold text-zinc-50">{rows.length}</p>
        </div>
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            Total withdrawn (logged)
          </p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-rose-300">
            {fmtUsd(totalUsd)}
          </p>
        </div>
      </section>

      <div>
        <h2 className="mb-3 text-sm font-semibold text-zinc-200">
          Withdrawal log
        </h2>
        <WithdrawalsTable rows={rows} />
      </div>
    </div>
  );
}

export default function AdminWithdrawalsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Withdrawals
        </h1>
        <p className="text-sm text-zinc-400">
          لاگ درخواست‌های برداشت کاربران. شبکه و{" "}
          <span className="text-zinc-200">آدرس مقصد کامل</span> در هر درخواست
          جدید ذخیره و اینجا نمایش داده می‌شود.
        </p>
      </header>

      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <WithdrawalsContent />
      </Suspense>
    </main>
  );
}
