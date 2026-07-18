"use server";

import { revalidatePath } from "next/cache";
import { createUserAccount } from "@/lib/accounts";

export type CreateAccountState = { error?: string } | undefined;

export async function createAccount(
  _prev: CreateAccountState,
  formData: FormData,
): Promise<CreateAccountState> {
  const label = String(formData.get("label") ?? "").trim();
  const type = String(formData.get("type") ?? "demo") as "demo" | "real";
  const balanceRaw = String(formData.get("balance") ?? "").trim();

  if (!label) {
    return { error: "Account name is required" };
  }

  let balance: number | undefined;
  if (balanceRaw) {
    balance = Number(balanceRaw);
    if (!Number.isFinite(balance) || balance < 0) {
      return { error: "Balance must be a positive number" };
    }
  }

  try {
    await createUserAccount({ label, type, balance });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Something went wrong" };
  }

  revalidatePath("/");
  return undefined;
}
