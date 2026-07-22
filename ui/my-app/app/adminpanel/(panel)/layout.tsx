import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";
import { LogoutButton } from "../logout-button";

const nav = [
  { href: "/adminpanel", label: "Dashboard" },
  { href: "/adminpanel/support", label: "Support" },
  { href: "/adminpanel/users", label: "Users" },
  { href: "/adminpanel/accounts", label: "Accounts" },
  { href: "/adminpanel/wallets", label: "Wallets" },
  { href: "/adminpanel/trades", label: "Open Trades" },
  { href: "/adminpanel/autotrade-signals", label: "Autotrade Signals" },
  { href: "/adminpanel/auto-trade-bet", label: "Auto Trade Bet" },
  { href: "/adminpanel/auto-subscriptions", label: "Auto Subscriptions" },
];

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const admin = await verifyAdminSession();
  if (!admin) {
    redirect("/adminpanel/login");
  }

  return (
    <div className="flex min-h-screen bg-[#0a0a0a]">
      <aside className="flex w-60 flex-col border-r border-white/[.08] bg-white/[.02] p-4">
        <Link
          href="/adminpanel"
          className="mb-8 flex items-center gap-2 px-2 text-lg font-bold text-zinc-50"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-sm font-black text-white">
            A
          </span>
          Admin
        </Link>

        <nav className="flex flex-col gap-1">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-400 transition-colors hover:bg-white/[.06] hover:text-zinc-50"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mt-auto pt-4">
          <p className="px-3 text-xs text-zinc-500">{admin.email}</p>
          <div className="mt-3 px-1">
            <LogoutButton />
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
