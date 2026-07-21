"use client";

import { useSyncExternalStore } from "react";

export type Timeframe = "1" | "5" | "30";

let activeTimeframe: Timeframe = "5";
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getTimeframe(): Timeframe {
  return activeTimeframe;
}

export function setTimeframe(tf: Timeframe) {
  if (activeTimeframe === tf) return;
  activeTimeframe = tf;
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** React hook — re-renders the component when the timeframe changes. */
export function useTimeframe(): [Timeframe, (tf: Timeframe) => void] {
  const tf = useSyncExternalStore(subscribe, getTimeframe, getTimeframe);
  return [tf, setTimeframe];
}
