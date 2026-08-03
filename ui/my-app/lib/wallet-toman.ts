import { api } from "@/lib/api-client";

export type ChargeAssetId = "USDT" | "EUR" | "GBP";

export type FxAssetQuote = {
  id: ChargeAssetId;
  label: string;
  labelFa: string;
  toman: number;
  usd: number;
  source: string;
  field: string;
};

export type FxBoard = {
  usdt: FxAssetQuote;
  eur: FxAssetQuote;
  gbp: FxAssetQuote;
  fetchedAt: string;
  stale: boolean;
};

export type WalletTomanPackage = {
  id: string;
  amountToman: number;
  amountRial: number;
  creditUsdt: number;
  credits: Record<ChargeAssetId, number>;
  label: string;
  usdtTomanRate: number;
};

export type UsdtTomanRateInfo = {
  usdtToman: number;
  usdtRial: number;
  source: "bitpin" | "nobitex" | "fallback" | string;
  field: string;
  fetchedAt: string;
  stale: boolean;
};

export type WalletTomanPackagesResponse = {
  packages: WalletTomanPackage[];
  assets: FxAssetQuote[];
  board: FxBoard;
  rate: UsdtTomanRateInfo;
  gateway: string;
};

export async function fetchWalletTomanPackages(): Promise<WalletTomanPackagesResponse> {
  const { data } = await api.get<WalletTomanPackagesResponse>(
    "/wallet/toman/packages",
  );
  const usdtRate = data.rate?.usdtToman ?? data.board?.usdt?.toman ?? 100_000;
  const packages = (data.packages ?? []).map((p) => ({
    ...p,
    credits: p.credits ?? {
      USDT: p.creditUsdt,
      EUR: p.creditUsdt / (data.board?.eur?.usd ?? 1.15),
      GBP: p.creditUsdt / (data.board?.gbp?.usd ?? 1.34),
    },
  }));
  return {
    packages,
    assets: data.assets ?? [
      data.board?.usdt,
      data.board?.eur,
      data.board?.gbp,
    ].filter(Boolean) as FxAssetQuote[],
    board: data.board ?? {
      usdt: {
        id: "USDT",
        label: "USDT",
        labelFa: "تتر",
        toman: usdtRate,
        usd: 1,
        source: "fallback",
        field: "fallback",
      },
      eur: {
        id: "EUR",
        label: "EUR",
        labelFa: "یورو",
        toman: Math.round(usdtRate * 1.15),
        usd: 1.15,
        source: "fallback",
        field: "fallback",
      },
      gbp: {
        id: "GBP",
        label: "GBP",
        labelFa: "پوند",
        toman: Math.round(usdtRate * 1.34),
        usd: 1.34,
        source: "fallback",
        field: "fallback",
      },
      fetchedAt: new Date().toISOString(),
      stale: true,
    },
    rate: data.rate ?? {
      usdtToman: usdtRate,
      usdtRial: usdtRate * 10,
      source: "fallback",
      field: "fallback",
      fetchedAt: new Date().toISOString(),
      stale: true,
    },
    gateway: data.gateway ?? "zarinpal",
  };
}

export async function fetchBitpinFxBoard(force = false): Promise<FxBoard> {
  const { data } = await api.get<FxBoard>("/bitpin/fx-board", {
    params: force ? { force: 1 } : undefined,
  });
  return data;
}

export async function startWalletTomanCharge(input: {
  accountId: number;
  packageId?: string;
  amountToman?: number;
  asset?: ChargeAssetId;
}): Promise<{
  paymentUrl: string;
  paymentId: number;
  creditUsdt: number;
  creditAsset: ChargeAssetId;
  creditAmount: number;
}> {
  const { data } = await api.post<{
    paymentUrl: string;
    paymentId: number;
    creditUsdt: number;
    creditAsset: ChargeAssetId;
    creditAmount: number;
  }>("/wallet/toman/charge", input);
  if (!data.paymentUrl) throw new Error("Payment URL missing");
  return data;
}

export async function verifyWalletTomanPayment(params: {
  Authority: string;
  Status: string;
  paymentId?: string;
}): Promise<{
  ok: boolean;
  creditUsdt: number;
  balance: number;
  accountId: number;
  message: string;
}> {
  const { data } = await api.get("/wallet/toman/verify", { params });
  return data;
}

export function formatToman(n: number) {
  return new Intl.NumberFormat("fa-IR").format(n);
}

export function formatAssetCredit(n: number, asset: ChargeAssetId) {
  const digits = asset === "USDT" ? 4 : 4;
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  });
}

export function formatUsdtCredit(n: number) {
  return formatAssetCredit(n, "USDT");
}
