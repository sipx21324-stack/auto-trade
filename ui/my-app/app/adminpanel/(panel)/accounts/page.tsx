import { redirect } from "next/navigation";
import { Suspense } from "react";
import { verifyAdminSession, getAdminAccounts } from "@/lib/dal";
import { CreateAccountForm } from "./account-form";
import AccountsTableClient from "./accounts-table-client";

async function AccountsTable() {
  const accounts = await getAdminAccounts();
  return <AccountsTableClient accounts={accounts} />;
}

export default async function AdminAccountsPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Accounts
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Ledger report — search, filter, then open wallet log.
          </p>
        </div>
      </header>

      <details className="mb-8 rounded-xl border border-white/[.1] bg-white/[.02] open:bg-white/[.03]">
        <summary className="cursor-pointer select-none px-5 py-3 text-sm font-semibold text-zinc-200">
          Create account
        </summary>
        <div className="border-t border-white/[.06] px-5 py-4">
          <CreateAccountForm />
        </div>
      </details>

      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AccountsTable />
      </Suspense>
    </main>
  );
}
