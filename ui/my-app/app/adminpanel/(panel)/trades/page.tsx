import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/dal";
import TradesPanel from "./trades-panel";

export default async function AdminTradesPage() {
  const admin = await verifyAdminSession();
  if (!admin) redirect("/adminpanel/login");

  return <TradesPanel />;
}
