import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";

export default async function AdminDashboard() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-12">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Admin Dashboard
        </h1>
        <p className="text-sm text-zinc-400">
          Signed in as {admin.name} ({admin.email})
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-sm text-zinc-400">Role</p>
          <p className="mt-1 text-lg font-semibold text-zinc-50">
            {admin.role?.name ?? "—"}
          </p>
        </div>
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-sm text-zinc-400">User ID</p>
          <p className="mt-1 text-lg font-semibold text-zinc-50">{admin.id}</p>
        </div>
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-sm text-zinc-400">Status</p>
          <p className="mt-1 text-lg font-semibold text-emerald-400">
            Authenticated
          </p>
        </div>
      </section>

      <p className="text-sm text-zinc-500">
        Session verified server-side via the backend. This page is only
        reachable with a valid admin cookie.
      </p>
    </main>
  );
}
