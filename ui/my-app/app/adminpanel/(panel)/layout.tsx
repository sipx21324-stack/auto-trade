import Link from "next/link";
import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";
import AdminSidebar, { type AdminNavItem } from "./AdminSidebar";

type RoleSlug = "super_admin" | "admin" | "support";

type NavItem = AdminNavItem & {
  roles: RoleSlug[];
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
    badgeKey: "support",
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
    href: "/adminpanel/wallet-charges",
    label: "شارژ تومانی",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/withdrawals",
    label: "Withdrawals",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/funding",
    label: "Funding",
    roles: ["super_admin", "admin"],
    badgeKey: "funding",
  },
  {
    href: "/adminpanel/staking",
    label: "Staking",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/copy-trade",
    label: "Copy trade",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/news",
    label: "News",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/ai-knowledge",
    label: "AI Knowledge RAG",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/trades",
    label: "Trades",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/user-trades",
    label: "User trades",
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
  {
    href: "/adminpanel/toobit-spot",
    label: "Spot (Toobit+BingX+MEXC)",
    roles: ["super_admin", "admin"],
  },
  {
    href: "/adminpanel/toobit-futures",
    label: "Futures (Toobit+BingX+MEXC)",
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

  const slug = (admin.role?.slug ?? "") as RoleSlug;
  const visibleNav = nav
    .filter((item) => item.roles.includes(slug))
    .map(({ href, label, badgeKey }) => ({ href, label, badgeKey }));

  return (
    <div className="flex min-h-screen bg-[#0a0a0a]">
      <AdminSidebar
        items={visibleNav}
        email={admin.email}
        roleLabel={admin.role?.name ?? slug}
        canSeeFunding={slug === "super_admin" || slug === "admin"}
        canSeeSupport={
          slug === "super_admin" || slug === "admin" || slug === "support"
        }
      />
      <div className="flex flex-1 flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
