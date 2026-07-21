"use client";

import { useSyncExternalStore } from "react";

/** Product is locked to 30m autotrade; "1"/"5" kept for type compat only. */
export type Timeframe = "1" | "5" | "30";

/** Site product TF — Bitcoin autotrade runs on 30m only. */
export const PRODUCT_TIMEFRAME: Timeframe = "30";

let activeTimeframe: Timeframe = PRODUCT_TIMEFRAME;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getTimeframe(): Timeframe {
  return activeTimeframe;
}

export function setTimeframe(tf: Timeframe) {
  // Product lock: always 30m on the public site
  const next: Timeframe = PRODUCT_TIMEFRAME;
  void tf;
  if (activeTimeframe === next) return;
  activeTimeframe = next;
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** React hook — re-renders the component when the timeframe changes. */
export function useTimeframe(): [Timeframe, (tf: Timeframe) => void] {
  const tf = useSyncExternalStore(subscribe, getTimeframe, getTimeframe);
  return [tf, setTimeframe];
}
