"use client";

import { api } from "./api-client";

export type QuantAgentResult = {
  runId?: number;
  prompt: string;
  spec: {
    name: string;
    symbol: string;
    entry: { indicator: string; rsiBuyBelow?: number; emaFast?: number; emaSlow?: number };
    exit?: { takeProfitPct?: number; stopLossPct?: number };
    leverage: number;
    resolution: string;
    sideBias?: string;
    rationale?: string;
  };
  backtestMetrics: Record<string, number | string | null>;
  equityCurve?: Array<{ t: string; equity: number }>;
  leanLogic?: string;
  optimization: {
    bestScore: number;
    iterations: number;
    improved: boolean;
  };
  monteCarlo: Record<string, number>;
  walkForward: {
    robustness: string;
    avgTestPnlPct: number;
    avgTestWinRate: number;
  };
  report: string;
  review: { verdict: string; score: number; summary: string };
  paper?: { ok: boolean; positionId?: number; detail?: string };
  architecture?: { brain: string; engine: string };
};

export async function runQuantAgent(input: {
  prompt: string;
  symbol?: string;
  deployDemo?: boolean;
  locale?: string;
}) {
  const { data } = await api.post<QuantAgentResult>("/lean/quant-agent", {
    prompt: input.prompt,
    symbol: input.symbol ?? "btc_usdt",
    deployDemo: Boolean(input.deployDemo),
    locale: input.locale,
  });
  return data;
}

export async function runLeanOptimize(input: {
  prompt: string;
  symbol?: string;
}) {
  const { data } = await api.post("/lean/optimize", {
    prompt: input.prompt,
    symbol: input.symbol ?? "btc_usdt",
  });
  return data;
}

export async function deployLeanDemo(input: {
  runId?: number;
  prompt?: string;
  symbol?: string;
}) {
  const { data } = await api.post("/lean/deploy-demo", input);
  return data as { ok: boolean; positionId?: number; detail?: string };
}

export async function listMarketplace(limit = 30) {
  const { data } = await api.get("/marketplace/strategies", {
    params: { limit },
  });
  return data as Array<{
    id: number;
    title: string;
    description: string | null;
    symbol: string;
    likes: number;
    clones: number;
    metrics: Record<string, unknown> | null;
    review: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export async function publishStrategy(input: {
  title: string;
  leanRunId: number;
  description?: string;
}) {
  const { data } = await api.post("/marketplace/strategies/publish", input);
  return data;
}

export async function likeStrategy(id: number) {
  const { data } = await api.post(`/marketplace/strategies/${id}/like`);
  return data;
}

export async function cloneStrategy(id: number) {
  const { data } = await api.post(`/marketplace/strategies/${id}/clone`);
  return data;
}

export async function confirmAiTrader(input: {
  instruction: string;
  confirm: boolean;
  totpCode?: string;
  accountId?: number;
}) {
  const { data } = await api.post("/ai/trader", input);
  return data;
}

export async function totpStatus() {
  const { data } = await api.get<{ totpEnabled: boolean }>("/auth/totp/status");
  return data;
}
