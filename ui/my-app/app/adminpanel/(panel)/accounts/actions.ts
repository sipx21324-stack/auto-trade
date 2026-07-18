"use server";

import { revalidatePath } from "next/cache";
import { createAdminAccount, deleteAdminAccount } from "@/lib/dal";

export type AdminAccountState = { error?: string } | undefined;

export async function adminCreateAccount(
  _prev: AdminAccountState,
  formData: FormData,
): Promise<AdminAccountState> {
  const label = String(formData.get("label") ?? "").trim();
  const type = String(formData.get("type") ?? "demo") as "demo" | "real";
  const userIdRaw = String(formData.get("userId") ?? "").trim();
  const balanceRaw = String(formData.get("balance") ?? "").trim();
  const currency = String(formData.get("currency") ?? "USDT").trim() || "USDT";

  if (!label) return { error: "Account label is required" };
  const userId = Number(userIdRaw);
  if (!Number.isInteger(userId) || userId <= 0) {
    return { error: "A valid user id is required" };
  }

  const body: Record<string, unknown> = { label, type, userId, currency };
  if (balanceRaw) {
    const balance = Number(balanceRaw);
    if (!Number.isFinite(balance) || balance < 0) {
      return { error: "Balance must be a positive number" };
    }
    body.balance = balance;
  }

  try {
    await createAdminAccount(body);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Something went wrong" };
  }

  revalidatePath("/adminpanel/accounts");
  return undefined;
}

export async function adminDeleteAccount(id: number) {
  await deleteAdminAccount(id);
  revalidatePath("/adminpanel/accounts");
}
