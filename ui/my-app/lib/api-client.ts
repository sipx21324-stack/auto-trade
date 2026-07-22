"use client";

import axios from "axios";

/**
 * Single axios instance for client-side calls. Requests go through the
 * Next.js `/api/*` rewrite (see next.config.ts) which proxies to the
 * backend, so no base URL is needed here — every component used to repeat
 * `axios.get("/api/...")` with its own inline types; this file is the one
 * place that owns the HTTP client itself.
 */
export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
  // OpenRouter Hy3 analyses often take 20–60s
  timeout: 120_000,
});

export default api;
