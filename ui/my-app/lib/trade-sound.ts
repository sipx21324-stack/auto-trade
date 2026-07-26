"use client";

let unlocked = false;
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  return ctx;
}

/** Call once on a user gesture so browsers allow subsequent beeps. */
export function unlockTradeSound() {
  const c = getCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  unlocked = true;
}

/**
 * Short terminal-style alert (TradingView-like ping).
 * `kind`: open = ascending dual tone; close = softer descending.
 */
export function playTradeSound(kind: "open" | "close" | "alarm" = "open") {
  const c = getCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();

  const now = c.currentTime;
  const master = c.createGain();
  master.gain.value = 0.0001;
  master.connect(c.destination);

  const tones =
    kind === "open"
      ? [
          { f: 880, t: 0, d: 0.09 },
          { f: 1175, t: 0.1, d: 0.12 },
        ]
      : kind === "close"
        ? [
            { f: 740, t: 0, d: 0.1 },
            { f: 520, t: 0.11, d: 0.14 },
          ]
        : [
            { f: 660, t: 0, d: 0.08 },
            { f: 660, t: 0.12, d: 0.08 },
            { f: 880, t: 0.24, d: 0.1 },
          ];

  for (const tone of tones) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.value = tone.f;
    g.gain.setValueAtTime(0.0001, now + tone.t);
    g.gain.exponentialRampToValueAtTime(0.18, now + tone.t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + tone.t + tone.d);
    osc.connect(g);
    g.connect(master);
    osc.start(now + tone.t);
    osc.stop(now + tone.t + tone.d + 0.02);
  }

  unlocked = true;
}

export function isTradeSoundUnlocked() {
  return unlocked;
}
