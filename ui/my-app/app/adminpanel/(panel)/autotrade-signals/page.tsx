'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import axios from 'axios';

interface AutotradeSignal {
  id: number;
  symbol: string;
  signalType: string;
  timestamp: string;
  candleData: {
    open: number;
    high: number;
    low: number;
    close: number;
  };
  status: string;
  message: string;
  resolution: string;
  entryPrice: number | null;
  exitPrice: number | null;
  exitedAt: string | null;
  pnlPercentage: number | null;
}

interface ProfitSequenceItem {
  signalId: number;
  signalType: string;
  resolution: string;
  status: string;
  entryPrice: number | null;
  exitPrice: number | null;
  pnlPercentage: number | null;
  profitSequence: { pnl: number; price: number; time: string }[];
  sequenceLength: number;
  sequencePnlValues: number[];
}

const RESOLUTIONS = ['1', '5', '30'] as const;
const RESOLUTION_LABELS: Record<string, string> = { '1': '1m', '5': '5m', '30': '30m' };
const STATUS_FILTERS = ['ALL', 'ACTIVE', 'EXITED'] as const;
const SIGNAL_TYPES = ['ALL', 'BUY', 'SELL'] as const;

export default function AutotradeSignalsPage() {
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [profitData, setProfitData] = useState<ProfitSequenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeResolution, setActiveResolution] = useState<string>('5');
  const [activeSignalType, setActiveSignalType] = useState<string>('ALL');
  const [activeStatus, setActiveStatus] = useState<string>('ALL');
  const [expandedSignal, setExpandedSignal] = useState<number | null>(null);

  useEffect(() => {
    const fetchSignals = async () => {
      console.group('[Signals] Fetching signals + profit sequences');
      console.log('Resolution:', activeResolution);
      console.log('Status filter:', activeStatus);
      console.log('Signal type filter:', activeSignalType);

      try {
        const params = new URLSearchParams();
        params.set('resolution', activeResolution);
        if (activeSignalType !== 'ALL') params.set('signalType', activeSignalType);
        if (activeStatus !== 'ALL') params.set('status', activeStatus);

        // Fetch signals and profit data in parallel
        const [signalsRes, profitRes] = await Promise.all([
          axios.get<AutotradeSignal[]>(`/api/autotrade-signals?${params.toString()}`),
          axios.get<ProfitSequenceItem[]>(`/api/autotrade-signals/profit-history/bulk?resolution=${activeResolution}`),
        ]);

        console.log('Signals response:', signalsRes.data?.length, 'signals');
        console.log('Profit response:', profitRes.data?.length, 'entries');

        // Log each signal's profit sequence
        if (profitRes.data) {
          for (const item of profitRes.data) {
            const seq = item.sequencePnlValues;
            const minPnl = seq.length > 0 ? Math.min(...seq) : 0;
            const maxPnl = seq.length > 0 ? Math.max(...seq) : 0;
            console.log(
              `Signal #${item.signalId} (${item.signalType} ${item.resolution}m, ${item.status}): ` +
              `${item.sequenceLength} pts | ` +
              `range: [${minPnl.toFixed(3)}%, ${maxPnl.toFixed(3)}%] | ` +
              `final: ${item.pnlPercentage?.toFixed(2) ?? '—'}% | ` +
              `seq: [${seq.slice(0, 5).map(v => v.toFixed(3)).join(', ')}${seq.length > 5 ? ', ...' : ''}]`
            );
          }

          // Summary
          const withSeq = profitRes.data.filter(d => d.sequenceLength > 0);
          const withoutSeq = profitRes.data.filter(d => d.sequenceLength === 0);
          console.log(`\nSummary: ${withSeq.length} signals have profit data, ${withoutSeq.length} have NO profit data`);

          if (withoutSeq.length > 0) {
            console.warn('Signals missing profit data:', withoutSeq.map(d => `#${d.signalId} (${d.status})`));
          }
        }

        setSignals(signalsRes.data);
        setProfitData(profitRes.data || []);
      } catch (err: any) {
        console.error('[Signals] Error:', err.message);
        if (err.response) {
          console.error('Status:', err.response.status);
          console.error('Data:', err.response.data);
        }
        setError('Failed to fetch autotrade signals.');
      } finally {
        console.groupEnd();
        setLoading(false);
      }
    };

    setLoading(true);
    setError(null);
    fetchSignals();
    const interval = setInterval(fetchSignals, 15000);
    return () => clearInterval(interval);
  }, [activeResolution, activeSignalType, activeStatus]);

  // Build a map of signalId → profit data for quick lookup
  const profitMap = useMemo(() => {
    const map = new Map<number, ProfitSequenceItem>();
    for (const item of profitData) {
      map.set(item.signalId, item);
    }
    return map;
  }, [profitData]);

  const stats = useMemo(() => {
    const activeCount = signals.filter((s) => s.status === 'ACTIVE').length;
    const exitedCount = signals.filter((s) => s.status === 'EXITED').length;
    const buyCount = signals.filter((s) => s.signalType === 'BUY').length;
    const sellCount = signals.filter((s) => s.signalType === 'SELL').length;
    const latest = signals.length > 0 ? signals[0] : null;
    return { activeCount, exitedCount, buyCount, sellCount, total: signals.length, latest };
  }, [signals]);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      {/* Header */}
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Autotrade Signals
        </h1>
        <p className="text-sm text-zinc-400">
          Heikin Ashi color-change signals — one active signal per timeframe.
          5m entries only follow the last-closed 30m Heikin Ashi color.
        </p>
      </header>

      {/* Stats Cards */}
      <section className="grid gap-4 sm:grid-cols-5">
        <StatCard label="Total Signals" value={stats.total} color="text-zinc-50" />
        <StatCard
          label="Active"
          value={stats.activeCount}
          color="text-blue-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          }
        />
        <StatCard label="Exited" value={stats.exitedCount} color="text-zinc-400" />
        <StatCard
          label="Buy Signals"
          value={stats.buyCount}
          color="text-emerald-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
            </svg>
          }
        />
        <StatCard
          label="Sell Signals"
          value={stats.sellCount}
          color="text-rose-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          }
        />
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-xl border border-white/[.08] bg-white/[.03] p-1">
          {RESOLUTIONS.map((res) => (
            <button
              key={res}
              onClick={() => setActiveResolution(res)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeResolution === res
                  ? 'bg-gradient-to-r from-amber-400 to-orange-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200'
              }`}
            >
              {RESOLUTION_LABELS[res]}
            </button>
          ))}
        </div>

        <div className="h-6 w-px bg-white/[.08]" />

        <div className="flex items-center rounded-xl border border-white/[.08] bg-white/[.03] p-1">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              onClick={() => setActiveStatus(status)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeStatus === status
                  ? status === 'ACTIVE'
                    ? 'bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30'
                    : status === 'EXITED'
                      ? 'bg-zinc-500/20 text-zinc-400 ring-1 ring-zinc-500/30'
                      : 'bg-white/[.08] text-zinc-200'
                  : 'text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="h-6 w-px bg-white/[.08]" />

        <div className="flex items-center rounded-xl border border-white/[.08] bg-white/[.03] p-1">
          {SIGNAL_TYPES.map((type) => (
            <button
              key={type}
              onClick={() => setActiveSignalType(type)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeSignalType === type
                  ? type === 'BUY'
                    ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30'
                    : type === 'SELL'
                      ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30'
                      : 'bg-white/[.08] text-zinc-200'
                  : 'text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </section>

      {/* Content */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <div className="flex items-center gap-3 text-zinc-400">
            <svg className="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span className="text-sm">Loading signals...</span>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      ) : signals.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-zinc-500">
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20.618 5.984A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <p className="text-sm">No signals found for {RESOLUTION_LABELS[activeResolution]} timeframe</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[.08] bg-white/[.02]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.08] text-xs uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-3 font-medium">Signal</th>
                <th className="px-4 py-3 font-medium">Timeframe</th>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Entry</th>
                <th className="px-4 py-3 font-medium">Exit</th>
                <th className="px-4 py-3 font-medium">P&L</th>
                <th className="px-4 py-3 font-medium">Profit Sequence</th>
                <th className="px-4 py-3 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[.05]">
              {signals.map((signal) => {
                const profit = profitMap.get(signal.id);
                const seq = profit?.sequencePnlValues ?? [];
                const isExpanded = expandedSignal === signal.id;

                return (
                  <tr
                    key={signal.id}
                    className="transition-colors hover:bg-white/[.03] cursor-pointer"
                    onClick={() => setExpandedSignal(isExpanded ? null : signal.id)}
                  >
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          signal.signalType === 'BUY'
                            ? 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 ring-1 ring-rose-500/20'
                        }`}
                      >
                        {signal.signalType === 'BUY' ? (
                          <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                          </svg>
                        ) : (
                          <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                          </svg>
                        )}
                        {signal.signalType}
                      </span>
                      <span className="ml-2 text-xs text-zinc-500">#{signal.id}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-md bg-white/[.06] px-2 py-0.5 text-xs font-medium text-zinc-300">
                        {RESOLUTION_LABELS[signal.resolution] ?? signal.resolution}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      <div className="flex flex-col">
                        <span>{formatDate(signal.timestamp)}</span>
                        <span className="text-xs text-zinc-500">{formatTime(signal.timestamp)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          signal.status === 'ACTIVE'
                            ? 'bg-blue-500/10 text-blue-400'
                            : signal.status === 'EXITED'
                              ? 'bg-zinc-500/10 text-zinc-400'
                              : 'bg-amber-500/10 text-amber-400'
                        }`}
                      >
                        {signal.status === 'ACTIVE' && (
                          <span className="mr-1 h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
                        )}
                        {signal.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-300 font-mono text-xs">
                      {signal.entryPrice ? `$${Number(signal.entryPrice).toLocaleString()}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-400 font-mono text-xs">
                      {signal.exitPrice ? `$${Number(signal.exitPrice).toLocaleString()}` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {signal.pnlPercentage != null ? (
                        <span className={`font-medium ${Number(signal.pnlPercentage) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {Number(signal.pnlPercentage) >= 0 ? '+' : ''}
                          {Number(signal.pnlPercentage).toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {seq.length > 0 ? (
                        <div className="flex items-center gap-2">
                          <ProfitMiniSparkline data={seq} />
                          <span className="text-[10px] text-zinc-500">{seq.length}pts</span>
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-600">No data</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-500 max-w-[200px] truncate">
                      {signal.message || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Expanded detail panel */}
          {expandedSignal && (() => {
            const profit = profitMap.get(expandedSignal);
            const signal = signals.find(s => s.id === expandedSignal);
            if (!profit || !signal) return null;

            return (
              <div className="border-t border-white/[.08] bg-white/[.01] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-zinc-200">
                    Signal #{signal.id} — Profit Sequence Detail
                  </h3>
                  <button
                    onClick={(e) => { e.stopPropagation(); setExpandedSignal(null); }}
                    className="text-xs text-zinc-500 hover:text-zinc-300"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-4 mb-3 text-xs">
                  <div>
                    <span className="text-zinc-500">Points recorded</span>
                    <p className="font-mono text-zinc-200">{profit.sequenceLength}</p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Sequence range</span>
                    <p className="font-mono text-zinc-200">
                      {profit.sequencePnlValues.length > 0
                        ? `${Math.min(...profit.sequencePnlValues).toFixed(3)}% → ${Math.max(...profit.sequencePnlValues).toFixed(3)}%`
                        : '—'
                      }
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Final P&L (signal)</span>
                    <p className={`font-mono ${Number(signal.pnlPercentage) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {signal.pnlPercentage != null ? `${Number(signal.pnlPercentage).toFixed(2)}%` : '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Final P&L (sequence)</span>
                    <p className={`font-mono ${profit.sequencePnlValues.length > 0 && profit.sequencePnlValues[profit.sequencePnlValues.length - 1] >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {profit.sequencePnlValues.length > 0
                        ? `${profit.sequencePnlValues[profit.sequencePnlValues.length - 1].toFixed(4)}%`
                        : '—'
                      }
                    </p>
                  </div>
                </div>

                <ProfitSequenceChart data={profit.sequencePnlValues} />

                <div className="mt-2 max-h-32 overflow-y-auto">
                  <pre className="whitespace-pre-wrap font-mono text-[10px] text-zinc-500">
                    {profit.profitSequence.map((p, i) => (
                      <div key={i} className={i === profit.profitSequence.length - 1 ? 'text-zinc-300 font-semibold' : ''}>
                        [{String(i).padStart(2, '0')}] {new Date(p.time).toLocaleTimeString('en-US', { hour12: false })} — ${p.price.toLocaleString()} — {p.pnl >= 0 ? '+' : ''}{p.pnl.toFixed(4)}%
                      </div>
                    ))}
                  </pre>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </main>
  );
}

/** Tiny sparkline for table cell */
function ProfitMiniSparkline({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 80;
    const h = 20;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const pad = Math.max((dataMax - dataMin) * 0.15, 0.001);
    const min = dataMin > 0 ? -pad * 0.3 : dataMin - pad;
    const max = dataMax < 0 ? pad * 0.3 : dataMax + pad;
    const range = max - min || 0.002;

    const xScale = (i: number) => (i / (data.length - 1)) * w;
    const yScale = (v: number) => h - ((v - min) / range) * h;

    ctx.clearRect(0, 0, w, h);

    // Zero line
    const zeroY = yScale(0);
    ctx.strokeStyle = 'rgba(113, 113, 122, 0.2)';
    ctx.lineWidth = 0.5;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(0, zeroY);
    ctx.lineTo(w, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Line
    const lastVal = data[data.length - 1];
    ctx.strokeStyle = lastVal >= 0 ? '#10b981' : '#f43f5e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(xScale(i), yScale(data[i]));
    }
    ctx.stroke();
  }, [data]);

  if (data.length < 2) {
    return <span className="text-[10px] text-zinc-600">{data.length}pt</span>;
  }

  const last = data[data.length - 1];
  return (
    <div className="flex items-center gap-1">
      <canvas ref={canvasRef} style={{ width: 80, height: 20 }} />
      <span className={`text-[10px] font-mono ${last >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
        {last >= 0 ? '+' : ''}{last.toFixed(2)}%
      </span>
    </div>
  );
}

/** Larger chart for expanded detail */
function ProfitSequenceChart({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padding = { top: 8, right: 8, bottom: 16, left: 40 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;

    ctx.clearRect(0, 0, w, h);

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const pad = Math.max((dataMax - dataMin) * 0.15, 0.001);
    const min = dataMin > 0 ? -pad * 0.3 : dataMin - pad;
    const max = dataMax < 0 ? pad * 0.3 : dataMax + pad;
    const range = max - min || 0.002;

    const xScale = (i: number) => padding.left + (i / (data.length - 1)) * chartW;
    const yScale = (v: number) => padding.top + chartH - ((v - min) / range) * chartH;

    // Grid lines
    const steps = 3;
    for (let i = 0; i <= steps; i++) {
      const val = min + (range * i) / steps;
      const y = yScale(val);
      ctx.strokeStyle = 'rgba(113, 113, 122, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(113, 113, 122, 0.4)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${val >= 0 ? '+' : ''}${range < 0.1 ? val.toFixed(3) : val.toFixed(2)}%`, padding.left - 4, y + 3);
    }

    // Zero line
    const zeroY = yScale(0);
    ctx.strokeStyle = 'rgba(113, 113, 122, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padding.left, zeroY);
    ctx.lineTo(w - padding.right, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Area fill
    const lastVal = data[data.length - 1];
    const isPositive = lastVal >= 0;
    const lineColor = isPositive ? '#10b981' : '#f43f5e';
    const gradient = ctx.createLinearGradient(0, padding.top, 0, h - padding.bottom);
    gradient.addColorStop(0, isPositive ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)');
    gradient.addColorStop(1, isPositive ? 'rgba(16, 185, 129, 0.01)' : 'rgba(244, 63, 94, 0.01)');

    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(xScale(i), yScale(data[i]));
    }
    ctx.lineTo(xScale(data.length - 1), h - padding.bottom);
    ctx.lineTo(xScale(0), h - padding.bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    // Line
    ctx.beginPath();
    ctx.moveTo(xScale(0), yScale(data[0]));
    for (let i = 1; i < data.length; i++) {
      ctx.lineTo(xScale(i), yScale(data[i]));
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // End dot
    const lastX = xScale(data.length - 1);
    const lastY = yScale(lastVal);
    ctx.beginPath();
    ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
  }, [data]);

  return <canvas ref={canvasRef} style={{ width: '100%', height: 80 }} />;
}

function StatCard({
  label,
  value,
  color,
  icon,
  sub,
}: {
  label: string;
  value: string | number;
  color: string;
  icon?: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-5">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <div className="mt-2 flex items-center gap-2">
        {icon && <span className={color}>{icon}</span>}
        <span className={`text-2xl font-bold ${color}`}>{value}</span>
      </div>
      {sub && <p className="mt-1 text-xs text-zinc-500">{sub}</p>}
    </div>
  );
}

function formatDate(ts: string) {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
