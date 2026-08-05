"use client";

import { api } from "./api-client";

// ─── Types ──────────────────────────────────────────────────────────────

export type Signal = "BUY" | "SELL" | "HOLD" | "STRONG_BUY" | "STRONG_SELL";
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "EXTREME";

export interface AiTradingAnalysis {
  signal: Signal;
  confidence: number;
  /** Overall signal quality 1–10 */
  signalScore: number;
  /** Absolute BTC price target */
  priceTarget: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit1: number | null;
  takeProfit2: number | null;
  takeProfit3: number | null;
  riskRewardRatio: number | null;
  timeframe: string;
  reasoning: string;
  keyFactors: string[];
  riskLevel: RiskLevel;
  departureScore: number;
  trendStrength: number;
  continuationProbability: number;
  fakeSignalProbability: number;
  expectedMove: string;
  stopLossQuality: number;
  marketStructure: string;
  momentumAnalysis: string;
  volumeAnalysis: string;
  indicatorConfluence: string;
  warnings: string[];
}

export interface AiAnalysisRecord {
  id: number;
  symbol: string;
  resolution: string;
  signalId: number | null;
  candleTime: string | null;
  signalType: string | null;
  model: string;
  quantSnapshot: Record<string, unknown>;
  prompt: string;
  rawResponse: string;
  analysis: AiTradingAnalysis | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  parsed: boolean;
  error: string | null;
  createdAt: string;
}

export interface AiChatResponse {
  response: string;
  reply?: string;
  model: string;
  tokens: number;
  sessionId?: string;
  suggestions?: string[];
  cards?: AiCopilotCard[];
  symbol?: string;
  toolsUsed?: string[];
  ragHits?: number;
  routedTask?: string;
  pendingAction?: {
    type: "ai_trader" | "place_order" | "cancel_order";
    instruction?: string;
    preview: Record<string, unknown>;
    totpRequired?: boolean;
  } | null;
}

export type AiCopilotCard =
  | {
      type: "insight";
      id: string;
      symbol: string;
      title: string;
      summary: string;
      price?: number | null;
      changePct?: number | null;
      cta?: { label: string; href: string };
    }
  | {
      type: "guide";
      id: string;
      title: string;
      summary: string;
      href?: string;
    };

export type AiCopilotBootstrap = {
  sessionId: string;
  greeting: string;
  suggestions: string[];
  cards: AiCopilotCard[];
  symbol: string;
  configured: boolean;
};

export interface AiStatus {
  configured: boolean;
  model: string;
  provider: string;
  knowledge?: {
    qdrantReady?: boolean;
    collection?: string;
    vectorSize?: number;
    embeddingModel?: string;
    usingFallbackEmbed?: boolean;
  };
  mcpTools?: string[];
}

export type EnsureAiAnalysisInput = {
  symbol?: string;
  resolution: string;
  signalType?: string;
  price?: number;
  signalId?: number;
  candleTime?: string;
  model?: string;
};

// ─── API Functions ──────────────────────────────────────────────────────

/**
 * Run a full AI trading analysis.
 * The AI receives all quant data and returns a structured trading assessment.
 */
export async function runAiAnalysis(
  symbol = "btc_usdt",
  resolution = "5",
  model?: string,
): Promise<AiAnalysisRecord> {
  const res = await api.post<AiAnalysisRecord>("/ai/analyze", {
    symbol,
    resolution,
    model,
  });
  return res.data;
}

/**
 * Ensure a shared AI analysis exists for an ACTIVE signal or forming alarm.
 * Hits DB first; on miss calls OpenRouter once (server-side lock).
 */
export async function ensureAiAnalysis(
  input: EnsureAiAnalysisInput,
): Promise<AiAnalysisRecord> {
  const res = await api.post<AiAnalysisRecord>("/ai/ensure", {
    symbol: input.symbol ?? "btc_usdt",
    resolution: input.resolution,
    signalType: input.signalType,
    price: input.price,
    signalId: input.signalId,
    candleTime: input.candleTime,
    model: input.model,
  });
  return res.data;
}

/**
 * Chat with AI Copilot (multi-turn session + live context + cards).
 */
export async function aiChat(
  message: string,
  opts?: {
    symbol?: string;
    resolution?: string;
    model?: string;
    maxTokens?: number;
    sessionId?: string;
    locale?: string;
    reset?: boolean;
  },
): Promise<AiChatResponse> {
  const res = await api.post<AiChatResponse>("/ai/chat", {
    message,
    symbol: opts?.symbol ?? "btc_usdt",
    resolution: opts?.resolution ?? "5",
    model: opts?.model,
    maxTokens: opts?.maxTokens,
    sessionId: opts?.sessionId,
    locale: opts?.locale,
    reset: opts?.reset,
  });
  return res.data;
}

export async function fetchAiCopilotBootstrap(opts?: {
  symbol?: string;
  resolution?: string;
  locale?: string;
  sessionId?: string;
}): Promise<AiCopilotBootstrap> {
  const res = await api.get<AiCopilotBootstrap>("/ai/copilot/bootstrap", {
    params: {
      symbol: opts?.symbol ?? "btc_usdt",
      resolution: opts?.resolution ?? "5",
      locale: opts?.locale,
      sessionId: opts?.sessionId,
    },
  });
  return res.data;
}

/**
 * Get the latest AI analysis from DB.
 */
export async function fetchLatestAiAnalysis(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<AiAnalysisRecord> {
  const res = await api.get<AiAnalysisRecord>("/ai/latest", {
    params: { symbol, resolution },
  });
  return res.data;
}

/**
 * Get AI analysis history (paginated).
 */
export async function fetchAiAnalysisHistory(
  symbol = "btc_usdt",
  resolution = "5",
  limit = 20,
): Promise<AiAnalysisRecord[]> {
  const res = await api.get<AiAnalysisRecord[]>("/ai/history", {
    params: { symbol, resolution, limit },
  });
  return res.data;
}

/**
 * Check if AI module is configured and ready.
 */
export async function fetchAiStatus(): Promise<AiStatus> {
  const res = await api.get<AiStatus>("/ai/status");
  return res.data;
}

/**
 * List available OpenRouter models.
 */
export async function fetchAiModels(): Promise<
  Array<{ id: string; name: string; contextLength: number; pricing: Record<string, string> }>
> {
  const res = await api.get("/ai/models");
  return res.data;
}

export type DeskStrategyPack = {
  popular: {
    name: string;
    pair: string;
    leverage: number;
    winRate7d: number;
    pnl7d: number;
    summary: string;
    side: "long" | "short";
    stopLossPct: number;
    takeProfitPct: number;
  };
  strategies: Array<{
    id: string;
    name: string;
    blurb: string;
    heat: number;
    side: "long" | "short";
    leverage: number;
    stopLossPct: number;
    takeProfitPct: number;
  }>;
  insight: string;
  model: string;
  source: "ai" | "fallback";
};

/** Futures desk AI Strategy pack (OpenRouter / DeepSeek). */
export async function fetchDeskStrategies(input: {
  symbol: string;
  markPrice?: number;
  change24hPct?: number;
  high24h?: number;
  low24h?: number;
}): Promise<DeskStrategyPack> {
  const res = await api.post<DeskStrategyPack>("/ai/desk-strategy", input);
  return res.data;
}
