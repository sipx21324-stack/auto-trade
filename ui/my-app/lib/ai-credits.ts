import { api } from "@/lib/api-client";

export type AiCreditPackage = {
  id: string;
  credits: number;
  amountRial: number;
  label: string;
};

export async function fetchAiCredits(): Promise<number> {
  const { data } = await api.get<{ credits: number }>("/ai/credits");
  return data.credits ?? 0;
}

export async function fetchAiCreditPackages(): Promise<AiCreditPackage[]> {
  const { data } = await api.get<{ packages: AiCreditPackage[] }>(
    "/ai/credits/packages",
  );
  return data.packages ?? [];
}

export async function startAiCreditCharge(packageId: string): Promise<string> {
  const { data } = await api.post<{ paymentUrl: string }>(
    "/ai/credits/charge",
    { packageId },
  );
  if (!data.paymentUrl) throw new Error("Payment URL missing");
  return data.paymentUrl;
}

export async function verifyAiCreditPayment(params: {
  Authority: string;
  Status: string;
  paymentId?: string;
}): Promise<{ ok: boolean; credits: number; balance: number; message: string }> {
  const { data } = await api.get("/ai/credits/verify", { params });
  return data;
}

export function formatRial(amount: number): string {
  return new Intl.NumberFormat("fa-IR").format(amount) + " ریال";
}
