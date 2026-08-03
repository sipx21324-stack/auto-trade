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
 * Exchange-style terminal ping (Bybit/Binance-like fill alert).
 * `kind`: open = crisp ascending dual chirp; close = softer descending;
 * alarm = triple tick.
 */
export function playTradeSound(kind: "open" | "close" | "alarm" = "open") {
  const c = getCtx();
  if (!c) return;
  if (c.state === "suspended") void c.resume();

  const now = c.currentTime;
  const master = c.createGain();
  master.gain.value = 0.0001;
  master.connect(c.destination);

  // Soft high-shelf feel via short noise burst under the tones
  const noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.04), c.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
  const noise = c.createBufferSource();
  noise.buffer = noiseBuf;
  const noiseGain = c.createGain();
  const noiseFilter = c.createBiquadFilter();
  noiseFilter.type = "highpass";
  noiseFilter.frequency.value = 1800;
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.exponentialRampToValueAtTime(
    kind === "open" ? 0.07 : 0.04,
    now + 0.008,
  );
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(master);
  noise.start(now);
  noise.stop(now + 0.05);

  const tones =
    kind === "open"
      ? [
          { f: 988, t: 0, d: 0.07, type: "triangle" as const },
          { f: 1319, t: 0.07, d: 0.11, type: "sine" as const },
        ]
      : kind === "close"
        ? [
            { f: 784, t: 0, d: 0.08, type: "triangle" as const },
            { f: 523, t: 0.09, d: 0.12, type: "sine" as const },
          ]
        : [
            { f: 660, t: 0, d: 0.07, type: "sine" as const },
            { f: 660, t: 0.11, d: 0.07, type: "sine" as const },
            { f: 880, t: 0.22, d: 0.09, type: "triangle" as const },
          ];

  for (const tone of tones) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = tone.type;
    osc.frequency.value = tone.f;
    g.gain.setValueAtTime(0.0001, now + tone.t);
    g.gain.exponentialRampToValueAtTime(0.22, now + tone.t + 0.012);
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
