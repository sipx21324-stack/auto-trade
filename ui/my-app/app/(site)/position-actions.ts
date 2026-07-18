"use server";

import { revalidatePath } from "next/cache";
import { openPosition, closePosition } from "@/lib/positions";

export type PositionState = { error?: string; ok?: boolean } | undefined;

export async function openPositionAction(
  _prev: PositionState,
  formData: FormData,
): Promise<PositionState> {
  const accountId = Number(formData.get("accountId"));
  const side = String(formData.get("side") ?? "long") as "long" | "short";
  const orderType = String(formData.get("orderType") ?? "market") as
    | "market"
    | "limit"
    | "stop";
  const symbol = String(formData.get("symbol") ?? "BTC/USDT");
  const leverage = Number(formData.get("leverage") ?? "20");
  const quantity = Number(formData.get("quantity"));
  const triggerPriceRaw = String(formData.get("triggerPrice") ?? "").trim();
  const stopLossRaw = String(formData.get("stopLoss") ?? "").trim();
  const takeProfitRaw = String(formData.get("takeProfit") ?? "").trim();

  if (!accountId || !Number.isFinite(accountId)) {
    return { error: "Select an account first" };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { error: "Enter a valid quantity" };
  }
  if (!Number.isFinite(leverage) || leverage < 1 || leverage > 50) {
    return { error: "Leverage must be between 1 and 50" };
  }
  if (
    (orderType === "limit" || orderType === "stop") &&
    !Number.isFinite(Number(triggerPriceRaw))
  ) {
    return { error: "Trigger price is required for limit/stop orders" };
  }

  try {
    await openPosition({
      symbol,
      side,
      orderType,
      triggerPrice: triggerPriceRaw ? Number(triggerPriceRaw) : undefined,
      accountId,
      quantity,
      leverage,
      stopLoss: stopLossRaw ? Number(stopLossRaw) : undefined,
      takeProfit: takeProfitRaw ? Number(takeProfitRaw) : undefined,
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to open position" };
  }

  revalidatePath("/");
  return { ok: true };
}

export async function closePositionAction(
  _prev: PositionState,
  formData: FormData,
): Promise<PositionState> {
  const id = Number(formData.get("id"));
  if (!id) return { error: "Invalid position" };
  try {
    await closePosition(id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to close position" };
  }
  revalidatePath("/");
  return { ok: true };
}
