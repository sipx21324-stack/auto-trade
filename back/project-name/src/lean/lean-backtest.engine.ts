import type {
  LeanBacktestResult,
  LeanStrategySpec,
  LeanTrade,
} from './lean.types';

export type OhlcvBar = {
  time: string | number | Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
};

function ema(values: number[], period: number): number[] {
  const out: number[] = [];
  const k = 2 / (period + 1);
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i]! : values[i]! * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function sma(values: number[], period: number): number[] {
  const out = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function rsi(closes: number[], period = 14): number[] {
  const out = new Array(closes.length).fill(50);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function macdHist(closes: number[]): number[] {
  const fast = ema(closes, 12);
  const slow = ema(closes, 26);
  const line = closes.map((_, i) => fast[i]! - slow[i]!);
  const signal = ema(line, 9);
  return line.map((v, i) => v - signal[i]!);
}

function heikinAshi(bars: OhlcvBar[]) {
  const haClose: number[] = [];
  const haOpen: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]!;
    const c = (b.open + b.high + b.low + b.close) / 4;
    const o =
      i === 0
        ? (b.open + b.close) / 2
        : (haOpen[i - 1]! + haClose[i - 1]!) / 2;
    haClose.push(c);
    haOpen.push(o);
  }
  return { haOpen, haClose };
}

function ichimoku(highs: number[], lows: number[], closes: number[]) {
  const tenkan = highs.map((_, i) => {
    if (i < 8) return NaN;
    const h = Math.max(...highs.slice(i - 8, i + 1));
    const l = Math.min(...lows.slice(i - 8, i + 1));
    return (h + l) / 2;
  });
  const kijun = highs.map((_, i) => {
    if (i < 25) return NaN;
    const h = Math.max(...highs.slice(i - 25, i + 1));
    const l = Math.min(...lows.slice(i - 25, i + 1));
    return (h + l) / 2;
  });
  const spanA = tenkan.map((t, i) =>
    Number.isFinite(t) && Number.isFinite(kijun[i]!)
      ? (t + kijun[i]!) / 2
      : NaN,
  );
  const spanB = highs.map((_, i) => {
    if (i < 51) return NaN;
    const h = Math.max(...highs.slice(i - 51, i + 1));
    const l = Math.min(...lows.slice(i - 51, i + 1));
    return (h + l) / 2;
  });
  return { tenkan, kijun, spanA, spanB, closes };
}

function toIso(t: string | number | Date): string {
  if (t instanceof Date) return t.toISOString();
  if (typeof t === 'number') {
    const ms = t < 1e12 ? t * 1000 : t;
    return new Date(ms).toISOString();
  }
  return String(t);
}

function sharpe(returns: number[]): number | null {
  if (returns.length < 2) return null;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const var_ =
    returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1);
  const std = Math.sqrt(var_);
  if (!(std > 0)) return null;
  return Number(((mean / std) * Math.sqrt(Math.min(252, returns.length))).toFixed(3));
}

/**
 * CELORAX Lean Engine v2 — richer indicators + risk metrics.
 * Still not QuantConnect binary; same pipeline contract.
 */
export function runLeanBacktest(
  bars: OhlcvBar[],
  spec: LeanStrategySpec,
): LeanBacktestResult {
  const closes = bars.map((b) => Number(b.close));
  const highs = bars.map((b) => Number(b.high));
  const lows = bars.map((b) => Number(b.low));
  const rsiBuy = spec.entry.rsiBuyBelow ?? 30;
  const rsiSell = spec.entry.rsiSellAbove ?? 70;
  const fast = spec.entry.emaFast ?? 9;
  const slow = spec.entry.emaSlow ?? 21;
  const rsiArr = rsi(closes, 14);
  const emaFast = ema(closes, fast);
  const emaSlow = ema(closes, slow);
  const macd = macdHist(closes);
  const { haOpen, haClose } = heikinAshi(bars);
  const ichi = ichimoku(highs, lows, closes);
  const volSma = sma(
    bars.map((b) => Number(b.volume ?? 0)),
    20,
  );

  const trades: LeanTrade[] = [];
  let equity = 1;
  let peak = 1;
  let maxDd = 0;
  const equityCurve: Array<{ t: string; equity: number }> = [];
  let pos: {
    side: 'long' | 'short';
    entry: number;
    i: number;
  } | null = null;

  const allowLong = spec.sideBias !== 'short';
  const allowShort = spec.sideBias !== 'long';
  const warmup = Math.max(slow, 55, 26);

  for (let i = warmup; i < bars.length; i++) {
    const price = closes[i]!;
    const t = toIso(bars[i]!.time);

    if (pos) {
      const dir = pos.side === 'long' ? 1 : -1;
      const hiMove =
        ((highs[i]! - pos.entry) / pos.entry) * 100 * (pos.side === 'long' ? 1 : -1);
      const loMove =
        ((lows[i]! - pos.entry) / pos.entry) * 100 * (pos.side === 'long' ? 1 : -1);

      let exitReason: string | null = null;
      let exitPrice = price;

      if (hiMove >= spec.exit.takeProfitPct) {
        exitReason = 'take_profit';
        exitPrice =
          pos.side === 'long'
            ? pos.entry * (1 + spec.exit.takeProfitPct / 100)
            : pos.entry * (1 - spec.exit.takeProfitPct / 100);
      } else if (loMove <= -spec.exit.stopLossPct) {
        exitReason = 'stop_loss';
        exitPrice =
          pos.side === 'long'
            ? pos.entry * (1 - spec.exit.stopLossPct / 100)
            : pos.entry * (1 + spec.exit.stopLossPct / 100);
      } else if (
        pos.side === 'long' &&
        (rsiArr[i]! >= (spec.exit.rsiExitLongAbove ?? 70) ||
          (spec.entry.indicator === 'ema_cross' &&
            emaFast[i]! < emaSlow[i]!) ||
          (spec.entry.indicator === 'macd' &&
            macd[i - 1]! >= 0 &&
            macd[i]! < 0) ||
          (spec.entry.indicator === 'ichimoku_cloud' &&
            Number.isFinite(ichi.kijun[i]!) &&
            price < ichi.kijun[i]!))
      ) {
        exitReason = 'signal_exit';
      } else if (
        pos.side === 'short' &&
        (rsiArr[i]! <= (spec.exit.rsiExitShortBelow ?? 30) ||
          (spec.entry.indicator === 'ema_cross' &&
            emaFast[i]! > emaSlow[i]!) ||
          (spec.entry.indicator === 'macd' &&
            macd[i - 1]! <= 0 &&
            macd[i]! > 0) ||
          (spec.entry.indicator === 'ichimoku_cloud' &&
            Number.isFinite(ichi.kijun[i]!) &&
            price > ichi.kijun[i]!))
      ) {
        exitReason = 'signal_exit';
      }

      if (exitReason) {
        const pnlPct =
          ((exitPrice - pos.entry) / pos.entry) *
          100 *
          dir *
          (spec.leverage || 1);
        equity *= 1 + pnlPct / 100;
        trades.push({
          side: pos.side,
          entryTime: toIso(bars[pos.i]!.time),
          exitTime: t,
          entryPrice: pos.entry,
          exitPrice,
          pnlPct,
          reason: exitReason,
        });
        pos = null;
      }
    }

    if (!pos) {
      let side: 'long' | 'short' | null = null;
      const ind = spec.entry.indicator;
      const volOk =
        !Number.isFinite(volSma[i]!) ||
        Number(bars[i]!.volume ?? 0) >= volSma[i]! * 0.6;

      if (ind === 'rsi') {
        if (allowLong && rsiArr[i]! <= rsiBuy && volOk) side = 'long';
        else if (allowShort && rsiArr[i]! >= rsiSell && volOk) side = 'short';
      } else if (ind === 'ema_cross') {
        const crossUp =
          emaFast[i - 1]! <= emaSlow[i - 1]! && emaFast[i]! > emaSlow[i]!;
        const crossDn =
          emaFast[i - 1]! >= emaSlow[i - 1]! && emaFast[i]! < emaSlow[i]!;
        if (allowLong && crossUp) side = 'long';
        else if (allowShort && crossDn) side = 'short';
      } else if (ind === 'macd') {
        const up = macd[i - 1]! <= 0 && macd[i]! > 0;
        const dn = macd[i - 1]! >= 0 && macd[i]! < 0;
        if (allowLong && up) side = 'long';
        else if (allowShort && dn) side = 'short';
      } else if (ind === 'ha_trend') {
        const bull =
          haClose[i]! > haOpen[i]! && haClose[i - 1]! > haOpen[i - 1]!;
        const bear =
          haClose[i]! < haOpen[i]! && haClose[i - 1]! < haOpen[i - 1]!;
        if (allowLong && bull && rsiArr[i]! < 65) side = 'long';
        else if (allowShort && bear && rsiArr[i]! > 35) side = 'short';
      } else if (ind === 'ichimoku_cloud') {
        const cloudTop = Math.max(ichi.spanA[i] || 0, ichi.spanB[i] || 0);
        const cloudBot = Math.min(ichi.spanA[i] || 0, ichi.spanB[i] || 0);
        const tk = ichi.tenkan[i]!;
        const kj = ichi.kijun[i]!;
        if (
          allowLong &&
          Number.isFinite(tk) &&
          Number.isFinite(kj) &&
          Number.isFinite(cloudTop) &&
          price > cloudTop &&
          tk > kj &&
          rsiArr[i]! < 70
        ) {
          side = 'long';
        } else if (
          allowShort &&
          Number.isFinite(tk) &&
          Number.isFinite(kj) &&
          Number.isFinite(cloudBot) &&
          price < cloudBot &&
          tk < kj &&
          rsiArr[i]! > 30
        ) {
          side = 'short';
        }
      }
      if (side) pos = { side, entry: price, i };
    }

    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, ((peak - equity) / peak) * 100);
    if (i % 5 === 0 || i === bars.length - 1) {
      equityCurve.push({ t, equity: Number(equity.toFixed(6)) });
    }
  }

  if (pos) {
    const last = bars[bars.length - 1]!;
    const exitPrice = Number(last.close);
    const pnlPct =
      ((exitPrice - pos.entry) / pos.entry) *
      100 *
      (pos.side === 'long' ? 1 : -1) *
      (spec.leverage || 1);
    equity *= 1 + pnlPct / 100;
    trades.push({
      side: pos.side,
      entryTime: toIso(bars[pos.i]!.time),
      exitTime: toIso(last.time),
      entryPrice: pos.entry,
      exitPrice,
      pnlPct,
      reason: 'eod_close',
    });
  }

  const wins = trades.filter((t) => t.pnlPct > 0);
  const losses = trades.filter((t) => t.pnlPct <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnlPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0));
  const avgWinPct = wins.length ? grossWin / wins.length : 0;
  const avgLossPct = losses.length
    ? losses.reduce((s, t) => s + t.pnlPct, 0) / losses.length
    : 0;
  const avgTradePct = trades.length
    ? trades.reduce((s, t) => s + t.pnlPct, 0) / trades.length
    : 0;
  const winRate = trades.length ? wins.length / trades.length : 0;
  const expectancyPct = winRate * avgWinPct + (1 - winRate) * avgLossPct;

  return {
    spec,
    metrics: {
      trades: trades.length,
      wins: wins.length,
      losses: losses.length,
      winRate: winRate * 100,
      totalPnlPct: (equity - 1) * 100,
      maxDrawdownPct: maxDd,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
      avgTradePct,
      avgWinPct,
      avgLossPct,
      expectancyPct,
      sharpeApprox: sharpe(trades.map((t) => t.pnlPct / 100)),
      bars: bars.length,
      start: bars[0] ? toIso(bars[0].time) : null,
      end: bars.length ? toIso(bars[bars.length - 1]!.time) : null,
    },
    equityCurve,
    sampleTrades: trades.slice(-12),
  };
}

export function defaultStrategyFromPrompt(
  prompt: string,
  symbol = 'btc_usdt',
): LeanStrategySpec {
  const p = prompt.toLowerCase();
  let indicator: LeanStrategySpec['entry']['indicator'] = 'rsi';
  if (p.includes('ema') || p.includes('کراس')) indicator = 'ema_cross';
  if (p.includes('ichimoku') || p.includes('ایچیموکو')) indicator = 'ichimoku_cloud';
  if (p.includes('macd')) indicator = 'macd';
  if (p.includes('heikin') || p.includes('ha ') || p.includes('هاکین'))
    indicator = 'ha_trend';
  return {
    name: `AI ${indicator} ${symbol}`,
    symbol,
    resolution: p.includes('1h') || p.includes('60') ? '60' : '15',
    bars: 300,
    sideBias: 'both',
    entry: {
      indicator,
      rsiBuyBelow: 30,
      rsiSellAbove: 70,
      emaFast: 9,
      emaSlow: 21,
    },
    exit: {
      takeProfitPct: 2.2,
      stopLossPct: 1.2,
      rsiExitLongAbove: 70,
      rsiExitShortBelow: 30,
    },
    leverage: 5,
    rationale: 'Fallback template before AI refinement (Lean Engine v2)',
  };
}
