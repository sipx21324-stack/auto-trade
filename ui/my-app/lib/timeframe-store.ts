"use client";

import { useSyncExternalStore } from "react";

/** Product is locked to 30m autotrade. */
export type Timeframe = "30";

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

export function setTimeframe(_tf: Timeframe) {
  // Product lock: always 30m
  if (activeTimeframe === PRODUCT_TIMEFRAME) return;
  activeTimeframe = PRODUCT_TIMEFRAME;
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
