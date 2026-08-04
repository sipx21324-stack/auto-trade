import { api } from "@/lib/api-client";
import type {
  IntelAgent,
  IntelAnalytics,
  IntelAsset,
  IntelInsight,
  IntelPerformance,
  IntelPosition,
  IntelRisk,
  IntelStatistics,
  IntelSummary,
} from "./types";

const BASE = "/intelligence/me";

export const intelligenceApi = {
  summary: () => api.get<IntelSummary>(`${BASE}/summary`).then((r) => r.data),
  performance: () =>
    api.get<IntelPerformance>(`${BASE}/performance`).then((r) => r.data),
  assets: () =>
    api
      .get<{ totalValue: number; assets: IntelAsset[] }>(`${BASE}/assets`)
      .then((r) => r.data),
  positions: (params?: { status?: string; symbol?: string; limit?: number }) =>
    api
      .get<{ items: IntelPosition[]; total: number }>(`${BASE}/positions`, {
        params,
      })
      .then((r) => r.data),
  risk: () => api.get<IntelRisk>(`${BASE}/risk`).then((r) => r.data),
  analytics: () =>
    api.get<IntelAnalytics>(`${BASE}/analytics`).then((r) => r.data),
  agents: () =>
    api
      .get<{ agents: IntelAgent[] }>(`${BASE}/agents`)
      .then((r) => r.data),
  insights: () =>
    api
      .get<{ insights: IntelInsight[]; generatedAt: string }>(
        `${BASE}/insights`,
      )
      .then((r) => r.data),
  calendar: (months = 3) =>
    api
      .get<{ days: Array<{ date: string; pnl: number }> }>(`${BASE}/calendar`, {
        params: { months },
      })
      .then((r) => r.data),
  statistics: () =>
    api.get<IntelStatistics>(`${BASE}/statistics`).then((r) => r.data),
};
