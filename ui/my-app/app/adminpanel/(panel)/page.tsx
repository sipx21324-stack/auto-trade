import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";
import AdminDashboardClient from "./AdminDashboardClient";

export default async function AdminDashboard() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  const slug = admin.role?.slug ?? "";
  const canFunding = slug === "super_admin" || slug === "admin";
  const canSupport =
    slug === "super_admin" || slug === "admin" || slug === "support";

  return (
    <AdminDashboardClient
      adminName={admin.name}
      adminEmail={admin.email}
      roleName={admin.role?.name ?? slug}
      canFunding={canFunding}
      canSupport={canSupport}
    />
  );
}
