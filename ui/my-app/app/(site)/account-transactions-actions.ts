"use server";

import { revalidatePath } from "next/cache";
import {
  depositIntoAccount,
  withdrawFromAccount,
} from "@/lib/account-transactions";

export type TxState = { error?: string; ok?: boolean } | undefined;

function parseAmount(raw: FormDataEntryValue | null): number {
  const n = Number(String(raw ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) throw new Error("Enter a valid amount");
  return n;
}

export async function deposit(
  _prev: TxState,
  formData: FormData,
): Promise<TxState> {
  const accountId = Number(formData.get("accountId"));
  let amount: number;
  try {
    amount = parseAmount(formData.get("amount"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid amount" };
  }

  try {
    await depositIntoAccount(accountId, amount);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Deposit failed" };
  }
  revalidatePath("/");
  return { ok: true };
}

export async function withdraw(
  _prev: TxState,
  formData: FormData,
): Promise<TxState> {
  const accountId = Number(formData.get("accountId"));
  const address = String(formData.get("address") ?? "").trim();
  const network = String(formData.get("network") ?? "").trim().toUpperCase();
  let amount: number;
  try {
    amount = parseAmount(formData.get("amount"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid amount" };
  }

  const noteParts = [
    network ? `network=${network}` : null,
    address ? `address=${address}` : null,
  ].filter(Boolean);
  const note = noteParts.length ? noteParts.join(" | ") : undefined;

  try {
    await withdrawFromAccount(accountId, amount, { note });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Withdrawal failed" };
  }
  revalidatePath("/");
  revalidatePath("/adminpanel/withdrawals");
  return { ok: true };
}
