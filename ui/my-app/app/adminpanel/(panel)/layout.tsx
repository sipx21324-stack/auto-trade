import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";
import { LogoutButton } from "../logout-button";

type NavItem = {
  href: string;
  label: string;
  /** Roles that can see this nav item */
  roles: Array<"super_admin" | "admin" | "support">;
};

const nav: NavItem[] = [
  {
    href: "/adminpanel",
    label: "Dashboard",
    roles: ["super_admin", "admin", "support"],
  },
  {
    href: "/adminpanel/support",
    label: "Support",
    roles: ["super_admin", "admin", "support"],
  },
  {
    href: "/adminpanel/users",
    label: "Users",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/kyc",
    label: "KYC",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/accounts",
    label: "Accounts",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/wallets",
    label: "Wallets",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/trades",
    label: "Open Trades",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/autotrade-signals",
    label: "Autotrade Signals",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/auto-trade-bet",
    label: "Auto Trade Bet",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/auto-subscriptions",
    label: "Auto Subscriptions",
    roles: ["super_admin", "admin"],
  },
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

  const slug = (admin.role?.slug ?? "") as NavItem["roles"][number];
  const visibleNav = nav.filter((item) =>
    item.roles.includes(slug as NavItem["roles"][number]),
  );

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
          {visibleNav.map((item) => (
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
          <p className="mt-0.5 px-3 text-[11px] text-zinc-600">
            {admin.role?.name ?? slug}
          </p>
          <div className="mt-3 px-1">
            <LogoutButton />
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
