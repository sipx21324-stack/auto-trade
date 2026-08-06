import { api } from "@/lib/api-client";

export type AiStrategySpec = {
  kind: "event_reaction" | "technical" | "price" | "time";
  symbol: string;
  leverage: number;
  open: {
    logic: "OR" | "AND";
    conditions: Array<{
      type: string;
      params: Record<string, unknown>;
    }>;
  };
  close: { tpRoiPct: number; slRoiPct: number };
  sideMode: "both" | "long" | "short";
  labels?: {
    title?: string;
    longTrigger?: string;
    shortTrigger?: string;
  };
};

export type AiStrategyCard = {
  id: number | string;
  name: string;
  kind: string;
  symbol: string;
  leverage: number;
  heat: number;
  winRate7d: number;
  roi7d: number;
  summary?: string | null;
  source?: string;
  spec?: AiStrategySpec;
  marketplaceId?: number;
};

export type AiStrategyInstance = {
  id: number;
  name: string;
  symbol: string;
  status: string;
  marginUsdt: number;
  tpRoiPct: number;
  slRoiPct: number;
  timezone: string;
  addOnRepeat: boolean;
  explanation?: string | null;
  lastError?: string | null;
  positionId?: number | null;
  spec: AiStrategySpec;
  armedAt?: string | null;
  lastTriggeredAt?: string | null;
};

export async function fetchAiStrategyFeed(params?: {
  tab?: "hot" | "roi" | "wr";
  symbol?: string;
  limit?: number;
}) {
  const res = await api.get<{
    tab: string;
    live: boolean;
    count: number;
    cards: AiStrategyCard[];
  }>("/ai-strategy/feed", { params });
  return res.data;
}

export async function generateAiStrategy(body: {
  prompt: string;
  symbol?: string;
  lang?: "fa" | "en";
}) {
  const res = await api.post<{
    name: string;
    explanation: string;
    spec: AiStrategySpec;
    source: string;
  }>("/ai-strategy/generate", body);
  return res.data;
}

export type AiStrategyPackChip = {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
};

export type AiStrategyComposeResult = {
  packSummary: AiStrategyPackChip[];
  base: string;
  leanSymbol: string;
  name: string;
  explanation: string;
  spec: AiStrategySpec;
  lean: {
    runId: number;
    metrics: {
      trades?: number;
      winRate?: number;
      totalPnlPct?: number;
      maxDrawdownPct?: number;
      expectancyPct?: number;
      sharpeApprox?: number | null;
      profitFactor?: number | null;
    };
    review: {
      verdict?: string;
      score?: number;
      summary?: string;
      strengths?: string[];
      weaknesses?: string[];
    };
  } | null;
  leanError: string | null;
  gate: "arm_allowed" | "draft_only";
  source: string;
};

export async function composeAiStrategy(body: {
  symbol?: string;
  prompt?: string;
  lang?: "fa" | "en";
  runLean?: boolean;
}) {
  const res = await api.post<AiStrategyComposeResult>(
    "/ai-strategy/compose",
    body,
    { timeout: 180_000 },
  );
  return res.data;
}

export async function chatAiStrategy(body: {
  message: string;
  spec: AiStrategySpec;
  lang?: "fa" | "en";
}) {
  const res = await api.post<{
    reply: string;
    spec: AiStrategySpec;
    source: string;
  }>("/ai-strategy/chat", body);
  return res.data;
}

export async function createAiStrategyInstance(body: {
  accountId: number;
  name?: string;
  symbol?: string;
  templateId?: number;
  spec?: AiStrategySpec;
  explanation?: string;
  marginUsdt?: number;
  tpRoiPct?: number;
  slRoiPct?: number;
  timezone?: string;
  addOnRepeat?: boolean;
}) {
  const res = await api.post<AiStrategyInstance>("/ai-strategy/instances", body);
  return res.data;
}

export async function armAiStrategy(
  id: number,
  body: {
    marginUsdt: number;
    tpRoiPct?: number;
    slRoiPct?: number;
    timezone?: string;
    addOnRepeat?: boolean;
    agreed?: boolean;
  },
) {
  const res = await api.post<AiStrategyInstance>(
    `/ai-strategy/instances/${id}/arm`,
    body,
  );
  return res.data;
}

export async function pauseAiStrategy(id: number) {
  const res = await api.post<AiStrategyInstance>(
    `/ai-strategy/instances/${id}/pause`,
  );
  return res.data;
}

export async function resumeAiStrategy(id: number) {
  const res = await api.post<AiStrategyInstance>(
    `/ai-strategy/instances/${id}/resume`,
  );
  return res.data;
}

export async function stopAiStrategy(id: number) {
  const res = await api.post<AiStrategyInstance>(
    `/ai-strategy/instances/${id}/stop`,
  );
  return res.data;
}

export async function mineAiStrategies(status?: string) {
  const res = await api.get<AiStrategyInstance[]>("/ai-strategy/instances/mine", {
    params: status ? { status } : undefined,
  });
  return res.data;
}
