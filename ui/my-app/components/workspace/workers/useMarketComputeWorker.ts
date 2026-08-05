"use client";

import { useEffect, useRef } from "react";
import type { WorkerRequest, WorkerResponse } from "./market-compute.worker";

/**
 * Hook to talk to the market compute worker. No-op if Workers unavailable.
 */
export function useMarketComputeWorker(
  onMessage?: (msg: WorkerResponse) => void,
) {
  const workerRef = useRef<Worker | null>(null);
  const cbRef = useRef(onMessage);
  cbRef.current = onMessage;

  useEffect(() => {
    if (typeof Worker === "undefined") return;
    try {
      const worker = new Worker(
        new URL("./market-compute.worker.ts", import.meta.url),
      );
      workerRef.current = worker;
      worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        cbRef.current?.(ev.data);
      };
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
    }
  }, []);

  return {
    post: (msg: WorkerRequest) => {
      workerRef.current?.postMessage(msg);
    },
    ready: () => workerRef.current != null,
  };
}
