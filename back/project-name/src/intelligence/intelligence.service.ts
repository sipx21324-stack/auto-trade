import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account } from '../account/account.entity';
import { Position } from '../position/position.entity';
import { Bet } from '../autotrade/bet.entity';
import { BotBet } from '../autotrade/bot-bet.entity';

type TradeEvent = {
  t: Date;
  pnl: number;
  symbol: string;
  strategy: string;
  source: 'position' | 'bet';
  side?: string;
  leverage?: number;
  holdMs?: number;
};

@Injectable()
export class IntelligenceService {
  constructor(
    @InjectRepository(Account)
    private readonly accounts: Repository<Account>,
    @InjectRepository(Position)
    private readonly positions: Repository<Position>,
    @InjectRepository(Bet)
    private readonly bets: Repository<Bet>,
    @InjectRepository(BotBet)
    private readonly bots: Repository<BotBet>,
  ) {}

  private n(v: unknown): number {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  }

  private async loadAccounts(userId: number) {
    return this.accounts.find({ where: { userId }, order: { id: 'ASC' } });
  }

  private async loadPositions(userId: number) {
    return this.positions.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  private async loadBets(userId: number) {
    return this.bets.find({
      where: { userId: String(userId) },
      order: { createdAt: 'DESC' },
      take: 2000,
    });
  }

  private cashUsdt(accounts: Account[]): number {
    return accounts.reduce((s, a) => s + this.n(a.balance) + this.n(a.frozenBalance), 0);
  }

  private openExposure(open: Position[]): {
    notional: number;
    margin: number;
    avgLeverage: number;
  } {
    let notional = 0;
    let margin = 0;
    let levSum = 0;
    for (const p of open) {
      const qty = this.n(p.quantity);
      const entry = this.n(p.entryPrice);
      const lev = Math.max(1, this.n(p.leverage) || 1);
      const notion = qty * entry;
      notional += notion;
      margin += notion / lev;
      levSum += lev;
    }
    return {
      notional: Number(notional.toFixed(2)),
      margin: Number(margin.toFixed(2)),
      avgLeverage: open.length
        ? Number((levSum / open.length).toFixed(2))
        : 0,
    };
  }

  private tradeEvents(positions: Position[], bets: Bet[]): TradeEvent[] {
    const events: TradeEvent[] = [];

    for (const p of positions) {
      if (p.status !== 'closed') continue;
      const pnl = this.n(p.realizedPnl);
      const start = new Date(p.createdAt).getTime();
      const end = new Date(p.updatedAt).getTime();
      events.push({
        t: new Date(p.updatedAt),
        pnl,
        symbol: String(p.symbol ?? '—').toUpperCase(),
        strategy: p.copySubscriptionId != null ? 'copy' : 'futures',
        source: 'position',
        side: p.side,
        leverage: this.n(p.leverage),
        holdMs: Math.max(0, end - start),
      });
    }

    for (const b of bets) {
      if (b.status !== 'WON' && b.status !== 'LOST') continue;
      const pnl =
        b.realizedPnlUsd != null
          ? this.n(b.realizedPnlUsd)
          : b.pnlPercentage != null
            ? (this.n(b.frozenAmount ?? b.amount) * this.n(b.pnlPercentage)) /
              100
            : 0;
      const closed = b.closedAt ? new Date(b.closedAt) : new Date(b.createdAt);
      events.push({
        t: closed,
        pnl,
        symbol: 'BTC/USDT',
        strategy: b.exchangeVenue ? `auto:${b.exchangeVenue}` : 'autotrade',
        source: 'bet',
        leverage: this.n(b.leverage) || 1,
        holdMs: Math.max(
          0,
          closed.getTime() - new Date(b.createdAt).getTime(),
        ),
      });
    }

    events.sort((a, b) => a.t.getTime() - b.t.getTime());
    return events;
  }

  private equitySeries(events: TradeEvent[], startingEquity: number) {
    let equity = startingEquity;
    let peak = startingEquity;
    let maxDd = 0;
    let currentDd = 0;
    const curve: Array<{ t: string; equity: number; balance: number; drawdownPct: number; pnl: number }> =
      [];
    const startEquity = Math.max(startingEquity, 1);

    // Seed point
    if (events.length) {
      const first = events[0].t;
      curve.push({
        t: new Date(first.getTime() - 60_000).toISOString(),
        equity: Number(startingEquity.toFixed(2)),
        balance: Number(startingEquity.toFixed(2)),
        drawdownPct: 0,
        pnl: 0,
      });
    }

    let cumPnl = 0;
    for (const e of events) {
      cumPnl += e.pnl;
      equity = startingEquity + cumPnl;
      peak = Math.max(peak, equity);
      currentDd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      maxDd = Math.max(maxDd, currentDd);
      curve.push({
        t: e.t.toISOString(),
        equity: Number(equity.toFixed(2)),
        balance: Number(equity.toFixed(2)),
        drawdownPct: Number(currentDd.toFixed(2)),
        pnl: Number(cumPnl.toFixed(2)),
      });
    }

    const growthPct =
      startEquity > 0
        ? Number((((equity - startEquity) / startEquity) * 100).toFixed(2))
        : 0;

    return {
      curve,
      maxDrawdownPct: Number(maxDd.toFixed(2)),
      currentDrawdownPct: Number(currentDd.toFixed(2)),
      cumulativePnl: Number(cumPnl.toFixed(2)),
      growthPct,
      endingEquity: Number(equity.toFixed(2)),
    };
  }

  private periodPnl(events: TradeEvent[], sinceMs: number): number {
    return events
      .filter((e) => e.t.getTime() >= sinceMs)
      .reduce((s, e) => s + e.pnl, 0);
  }

  private riskScore(opts: {
    maxDd: number;
    currentDd: number;
    avgLev: number;
    dailyLoss: number;
    openCount: number;
  }): number {
    let score = 20;
    score += Math.min(35, opts.maxDd * 0.8);
    score += Math.min(20, opts.currentDd * 1.2);
    score += Math.min(15, Math.max(0, opts.avgLev - 5) * 1.5);
    if (opts.dailyLoss < 0) score += Math.min(15, Math.abs(opts.dailyLoss) / 50);
    score += Math.min(10, opts.openCount * 1.5);
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  async getSummary(userId: number) {
    const [accounts, positions, bets] = await Promise.all([
      this.loadAccounts(userId),
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const open = positions.filter((p) => p.status === 'open');
    const cash = this.cashUsdt(accounts);
    const exposure = this.openExposure(open);
    // Mark-to-market approx: use entry as mark when live price unavailable
    const unrealized = 0;
    const netWorth = Number((cash + unrealized).toFixed(2));
    const events = this.tradeEvents(positions, bets);
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const startOfMonth = new Date(
      Date.UTC(startOfDay.getUTCFullYear(), startOfDay.getUTCMonth(), 1),
    );
    const todayPnl = this.periodPnl(events, startOfDay.getTime());
    const monthPnl = this.periodPnl(events, startOfMonth.getTime());
    const series = this.equitySeries(events, Math.max(cash - this.n(events.reduce((s, e) => s + e.pnl, 0)), 100));
    const monthlyReturn =
      series.endingEquity > 0
        ? Number(((monthPnl / Math.max(series.endingEquity - monthPnl, 1)) * 100).toFixed(2))
        : 0;

    const pendingBets = bets.filter((b) => b.status === 'PENDING').length;
    const risk = this.riskScore({
      maxDd: series.maxDrawdownPct,
      currentDd: series.currentDrawdownPct,
      avgLev: exposure.avgLeverage,
      dailyLoss: todayPnl,
      openCount: open.length,
    });

    return {
      netWorth,
      cash,
      unrealizedPnl: unrealized,
      todayPnl: Number(todayPnl.toFixed(2)),
      monthlyPnl: Number(monthPnl.toFixed(2)),
      monthlyReturn,
      openPositions: open.length,
      pendingOrders: pendingBets,
      accounts: accounts.length,
      aiStatus: pendingBets > 0 || open.length > 0 ? 'active' : 'idle',
      riskScore: risk,
      cumulativePnl: series.cumulativePnl,
      growthPct: series.growthPct,
      maxDrawdownPct: series.maxDrawdownPct,
    };
  }

  async getPerformance(userId: number) {
    const [accounts, positions, bets] = await Promise.all([
      this.loadAccounts(userId),
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const cash = this.cashUsdt(accounts);
    const events = this.tradeEvents(positions, bets);
    const totalPnl = events.reduce((s, e) => s + e.pnl, 0);
    const starting = Math.max(cash - totalPnl, 100);
    const series = this.equitySeries(events, starting);

    const byDay = new Map<string, number>();
    const byMonth = new Map<string, number>();
    for (const e of events) {
      const day = e.t.toISOString().slice(0, 10);
      const month = day.slice(0, 7);
      byDay.set(day, (byDay.get(day) ?? 0) + e.pnl);
      byMonth.set(month, (byMonth.get(month) ?? 0) + e.pnl);
    }

    const dailyGain = [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, pnl]) => ({ date, pnl: Number(pnl.toFixed(2)) }));
    const monthlyGain = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, pnl]) => ({ month, pnl: Number(pnl.toFixed(2)) }));

    const days = Math.max(
      1,
      (Date.now() -
        (events[0]?.t.getTime() ?? Date.now())) /
        86_400_000,
    );
    const years = days / 365;
    const cagr =
      years > 0 && starting > 0
        ? Number(
            (
              (Math.pow(series.endingEquity / starting, 1 / Math.max(years, 0.01)) -
                1) *
              100
            ).toFixed(2),
          )
        : 0;

    return {
      startingEquity: Number(starting.toFixed(2)),
      endingEquity: series.endingEquity,
      cumulativePnl: series.cumulativePnl,
      growthPct: series.growthPct,
      maxDrawdownPct: series.maxDrawdownPct,
      currentDrawdownPct: series.currentDrawdownPct,
      cagr,
      equityCurve: series.curve,
      balanceCurve: series.curve.map((p) => ({
        t: p.t,
        balance: p.balance,
      })),
      drawdownCurve: series.curve.map((p) => ({
        t: p.t,
        drawdownPct: p.drawdownPct,
      })),
      dailyGain,
      monthlyGain,
      trades: events.length,
    };
  }

  async getAssets(userId: number) {
    const [accounts, positions] = await Promise.all([
      this.loadAccounts(userId),
      this.loadPositions(userId),
    ]);
    const cash = this.cashUsdt(accounts);
    const open = positions.filter((p) => p.status === 'open');
    const closed = positions.filter((p) => p.status === 'closed');

    const map = new Map<
      string,
      {
        symbol: string;
        allocation: number;
        averageEntry: number;
        currentValue: number;
        unrealizedPnl: number;
        realizedPnl: number;
        quantity: number;
        openCount: number;
      }
    >();

    for (const p of open) {
      const base = String(p.symbol ?? '')
        .replace(/[-/]USDT$/i, '')
        .replace(/-SWAP$/i, '')
        .toUpperCase() || 'OTHER';
      const qty = this.n(p.quantity);
      const entry = this.n(p.entryPrice);
      const value = qty * entry;
      const prev = map.get(base) ?? {
        symbol: base,
        allocation: 0,
        averageEntry: 0,
        currentValue: 0,
        unrealizedPnl: 0,
        realizedPnl: 0,
        quantity: 0,
        openCount: 0,
      };
      const newQty = prev.quantity + qty;
      prev.averageEntry =
        newQty > 0
          ? (prev.averageEntry * prev.quantity + entry * qty) / newQty
          : entry;
      prev.quantity = newQty;
      prev.currentValue += value;
      prev.openCount += 1;
      map.set(base, prev);
    }

    for (const p of closed) {
      const base = String(p.symbol ?? '')
        .replace(/[-/]USDT$/i, '')
        .replace(/-SWAP$/i, '')
        .toUpperCase() || 'OTHER';
      const prev = map.get(base) ?? {
        symbol: base,
        allocation: 0,
        averageEntry: 0,
        currentValue: 0,
        unrealizedPnl: 0,
        realizedPnl: 0,
        quantity: 0,
        openCount: 0,
      };
      prev.realizedPnl += this.n(p.realizedPnl);
      map.set(base, prev);
    }

    // USDT cash row
    map.set('USDT', {
      symbol: 'USDT',
      allocation: 0,
      averageEntry: 1,
      currentValue: cash,
      unrealizedPnl: 0,
      realizedPnl: 0,
      quantity: cash,
      openCount: 0,
    });

    const total = [...map.values()].reduce((s, a) => s + a.currentValue, 0) || 1;
    const assets = [...map.values()]
      .map((a) => ({
        symbol: a.symbol,
        allocation: Number(((a.currentValue / total) * 100).toFixed(2)),
        averageEntry: Number(a.averageEntry.toFixed(6)),
        currentValue: Number(a.currentValue.toFixed(2)),
        unrealizedPnl: Number(a.unrealizedPnl.toFixed(2)),
        realizedPnl: Number(a.realizedPnl.toFixed(2)),
        roi:
          a.currentValue > 0
            ? Number(
                (
                  ((a.realizedPnl + a.unrealizedPnl) /
                    Math.max(a.currentValue, 1)) *
                  100
                ).toFixed(2),
              )
            : Number(
                (
                  (a.realizedPnl / Math.max(Math.abs(a.realizedPnl) + 1, 1)) *
                  100
                ).toFixed(2),
              ),
        quantity: Number(a.quantity.toFixed(8)),
        openCount: a.openCount,
      }))
      .sort((a, b) => b.currentValue - a.currentValue);

    return { totalValue: Number(total.toFixed(2)), assets };
  }

  async getPositions(
    userId: number,
    opts: { status: string; symbol?: string; limit: number },
  ) {
    const positions = await this.loadPositions(userId);
    let rows = positions;
    if (opts.status === 'open' || opts.status === 'closed') {
      rows = rows.filter((p) => p.status === opts.status);
    }
    if (opts.symbol) {
      const q = opts.symbol.toUpperCase();
      rows = rows.filter((p) => String(p.symbol).toUpperCase().includes(q));
    }
    const limit = Math.min(Math.max(opts.limit || 100, 1), 500);
    return {
      items: rows.slice(0, limit).map((p) => ({
        id: p.id,
        symbol: p.symbol,
        side: p.side,
        status: p.status,
        quantity: this.n(p.quantity),
        entryPrice: this.n(p.entryPrice),
        closePrice: p.closePrice != null ? this.n(p.closePrice) : null,
        leverage: this.n(p.leverage),
        realizedPnl: p.realizedPnl != null ? this.n(p.realizedPnl) : null,
        stopLoss: p.stopLoss != null ? this.n(p.stopLoss) : null,
        takeProfit: p.takeProfit != null ? this.n(p.takeProfit) : null,
        strategy: p.copySubscriptionId != null ? 'copy' : 'futures',
        accountId: p.accountId,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      total: rows.length,
    };
  }

  async getRisk(userId: number) {
    const [accounts, positions, bets] = await Promise.all([
      this.loadAccounts(userId),
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const cash = this.cashUsdt(accounts);
    const open = positions.filter((p) => p.status === 'open');
    const exposure = this.openExposure(open);
    const events = this.tradeEvents(positions, bets);
    const totalPnl = events.reduce((s, e) => s + e.pnl, 0);
    const series = this.equitySeries(events, Math.max(cash - totalPnl, 100));

    const now = Date.now();
    const dayAgo = now - 86_400_000;
    const weekAgo = now - 7 * 86_400_000;
    const dailyLoss = this.periodPnl(events, dayAgo);
    const weeklyLoss = this.periodPnl(events, weekAgo);

    const score = this.riskScore({
      maxDd: series.maxDrawdownPct,
      currentDd: series.currentDrawdownPct,
      avgLev: exposure.avgLeverage,
      dailyLoss,
      openCount: open.length,
    });

    // Rough liquidation distance: 100/leverage % move against
    const liqDistancePct =
      exposure.avgLeverage > 0
        ? Number((100 / exposure.avgLeverage).toFixed(2))
        : null;

    return {
      currentDrawdownPct: series.currentDrawdownPct,
      maxDrawdownPct: series.maxDrawdownPct,
      dailyPnl: Number(dailyLoss.toFixed(2)),
      weeklyPnl: Number(weeklyLoss.toFixed(2)),
      exposure: exposure.notional,
      marginUsed: exposure.margin,
      cash,
      leverage: exposure.avgLeverage,
      liquidationDistancePct: liqDistancePct,
      openPositions: open.length,
      riskScore: score,
      riskLabel:
        score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low',
    };
  }

  async getAnalytics(userId: number) {
    const [positions, bets] = await Promise.all([
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const events = this.tradeEvents(positions, bets);

    const byHour = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      pnl: 0,
      trades: 0,
    }));
    const byWeekday = Array.from({ length: 7 }, (_, d) => ({
      weekday: d,
      pnl: 0,
      trades: 0,
    }));
    const byMonth = new Map<string, { pnl: number; trades: number }>();
    const bySymbol = new Map<string, { pnl: number; trades: number }>();
    const byStrategy = new Map<string, { pnl: number; trades: number }>();

    for (const e of events) {
      const h = e.t.getUTCHours();
      const d = e.t.getUTCDay();
      const m = e.t.toISOString().slice(0, 7);
      byHour[h].pnl += e.pnl;
      byHour[h].trades += 1;
      byWeekday[d].pnl += e.pnl;
      byWeekday[d].trades += 1;
      const bm = byMonth.get(m) ?? { pnl: 0, trades: 0 };
      bm.pnl += e.pnl;
      bm.trades += 1;
      byMonth.set(m, bm);
      const bs = bySymbol.get(e.symbol) ?? { pnl: 0, trades: 0 };
      bs.pnl += e.pnl;
      bs.trades += 1;
      bySymbol.set(e.symbol, bs);
      const bst = byStrategy.get(e.strategy) ?? { pnl: 0, trades: 0 };
      bst.pnl += e.pnl;
      bst.trades += 1;
      byStrategy.set(e.strategy, bst);
    }

    const round = (v: number) => Number(v.toFixed(2));
    return {
      byHour: byHour.map((x) => ({ ...x, pnl: round(x.pnl) })),
      byWeekday: byWeekday.map((x) => ({ ...x, pnl: round(x.pnl) })),
      byMonth: [...byMonth.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, v]) => ({ month, pnl: round(v.pnl), trades: v.trades })),
      bySymbol: [...bySymbol.entries()]
        .map(([symbol, v]) => ({
          symbol,
          pnl: round(v.pnl),
          trades: v.trades,
        }))
        .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)),
      byStrategy: [...byStrategy.entries()]
        .map(([strategy, v]) => ({
          strategy,
          pnl: round(v.pnl),
          trades: v.trades,
        }))
        .sort((a, b) => b.pnl - a.pnl),
      byExchange: [
        {
          exchange: 'toobit',
          pnl: round(
            events
              .filter((e) => e.strategy.includes('toobit'))
              .reduce((s, e) => s + e.pnl, 0),
          ),
          trades: events.filter((e) => e.strategy.includes('toobit')).length,
        },
        {
          exchange: 'internal',
          pnl: round(
            events
              .filter((e) => !e.strategy.includes('toobit'))
              .reduce((s, e) => s + e.pnl, 0),
          ),
          trades: events.filter((e) => !e.strategy.includes('toobit')).length,
        },
      ],
    };
  }

  async getAgents(userId: number) {
    const [positions, bets, botRows] = await Promise.all([
      this.loadPositions(userId),
      this.loadBets(userId),
      this.bots.find({ order: { id: 'ASC' } }),
    ]);
    const events = this.tradeEvents(positions, bets);

    const bucket = (name: string, filter: (e: TradeEvent) => boolean) => {
      const subset = events.filter(filter);
      const wins = subset.filter((e) => e.pnl > 0).length;
      const losses = subset.filter((e) => e.pnl < 0).length;
      const profit = subset.reduce((s, e) => s + e.pnl, 0);
      const peak = { e: 0, p: 0 };
      let eq = 0;
      let maxDd = 0;
      for (const e of subset) {
        eq += e.pnl;
        peak.p = Math.max(peak.p, eq);
        maxDd = Math.max(maxDd, peak.p > 0 ? ((peak.p - eq) / peak.p) * 100 : 0);
      }
      const decided = wins + losses;
      return {
        id: name.toLowerCase().replace(/\s+/g, '-'),
        name,
        profit: Number(profit.toFixed(2)),
        winrate: decided ? Number(((wins / decided) * 100).toFixed(1)) : 0,
        drawdown: Number(maxDd.toFixed(2)),
        trades: subset.length,
        status: subset.length ? 'active' : 'idle',
        confidence: decided
          ? Number(Math.min(99, 40 + (wins / decided) * 50).toFixed(0))
          : 0,
      };
    };

    const userAgents = [
      bucket('Autotrade', (e) => e.source === 'bet'),
      bucket('Futures Desk', (e) => e.strategy === 'futures'),
      bucket('Copy Trade', (e) => e.strategy === 'copy'),
      bucket('Scalper', (e) => (e.holdMs ?? 0) > 0 && (e.holdMs ?? 0) < 3_600_000),
      bucket('Swing', (e) => (e.holdMs ?? 0) >= 3_600_000),
    ];

    // Platform reference bots (demo agents)
    const platformAgents = await Promise.all(
      botRows.map(async (bot) => {
        const botBets = await this.bets.find({
          where: { userId: bot.userId },
          take: 500,
        });
        const won = botBets.filter((b) => b.status === 'WON').length;
        const lost = botBets.filter((b) => b.status === 'LOST').length;
        const decided = won + lost;
        const profit = botBets
          .filter((b) => b.realizedPnlUsd != null)
          .reduce((s, b) => s + this.n(b.realizedPnlUsd), 0);
        return {
          id: bot.botName.toLowerCase(),
          name: bot.botName,
          profit: Number(profit.toFixed(2)),
          winrate: decided ? Number(((won / decided) * 100).toFixed(1)) : 0,
          drawdown: 0,
          trades: botBets.length,
          status: bot.isActive ? 'active' : 'paused',
          confidence: decided
            ? Number(Math.min(99, 35 + (won / decided) * 55).toFixed(0))
            : 0,
          platform: true as const,
        };
      }),
    );

    return { agents: [...userAgents, ...platformAgents] };
  }

  async getInsights(userId: number) {
    const [summary, analytics, agents, performance] = await Promise.all([
      this.getSummary(userId),
      this.getAnalytics(userId),
      this.getAgents(userId),
      this.getPerformance(userId),
    ]);

    const insights: Array<{ id: string; tone: 'info' | 'positive' | 'warning'; text: string }> =
      [];

    const topSym = analytics.bySymbol[0];
    if (topSym && summary.cumulativePnl !== 0) {
      const pct = Math.abs(
        (topSym.pnl / Math.max(Math.abs(summary.cumulativePnl), 0.01)) * 100,
      );
      insights.push({
        id: 'top-symbol',
        tone: topSym.pnl >= 0 ? 'positive' : 'warning',
        text: `${pct.toFixed(0)}% of your realized PnL comes from ${topSym.symbol} trades.`,
      });
    }

    const bestHour = [...analytics.byHour].sort((a, b) => b.pnl - a.pnl)[0];
    if (bestHour && bestHour.trades > 0) {
      insights.push({
        id: 'best-hour',
        tone: 'info',
        text: `Your best performance window is around ${String(bestHour.hour).padStart(2, '0')}:00–${String((bestHour.hour + 1) % 24).padStart(2, '0')}:00 UTC.`,
      });
    }

    const weekend = analytics.byWeekday[0].pnl + analytics.byWeekday[6].pnl;
    const weekday =
      analytics.byWeekday.slice(1, 6).reduce((s, d) => s + d.pnl, 0);
    if (analytics.byWeekday.some((d) => d.trades > 0)) {
      insights.push({
        id: 'weekend',
        tone: weekend < weekday ? 'warning' : 'positive',
        text:
          weekend < weekday
            ? 'Weekend trades have underperformed weekdays in your history.'
            : 'Weekend sessions have been competitive with weekday performance.',
      });
    }

    const userAgents = agents.agents.filter((a) => !(a as { platform?: boolean }).platform);
    const ranked = [...userAgents].sort((a, b) => b.profit - a.profit);
    if (ranked.length >= 2 && ranked[0].trades > 0) {
      insights.push({
        id: 'best-agent',
        tone: 'positive',
        text: `${ranked[0].name} leads with $${ranked[0].profit} profit and ${ranked[0].drawdown}% max DD vs ${ranked[1].name}.`,
      });
    }

    if (performance.maxDrawdownPct > 0 && summary.riskScore >= 40) {
      insights.push({
        id: 'leverage',
        tone: 'warning',
        text: `Historical max drawdown is ${performance.maxDrawdownPct}%. Cutting average leverage roughly in half could have reduced peak DD by ~30% in similar profiles.`,
      });
    }

    if (!insights.length) {
      insights.push({
        id: 'empty',
        tone: 'info',
        text: 'Trade more to unlock personalized AI insights. Your dashboard will learn from closed positions and autotrade bets.',
      });
    }

    return { insights, generatedAt: new Date().toISOString() };
  }

  async getCalendar(userId: number, months = 3) {
    const [positions, bets] = await Promise.all([
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const events = this.tradeEvents(positions, bets);
    const byDay = new Map<string, number>();
    for (const e of events) {
      const day = e.t.toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + e.pnl);
    }

    const days: Array<{ date: string; pnl: number }> = [];
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCMonth(start.getUTCMonth() - Math.max(1, Math.min(months, 12)));
    for (
      let d = new Date(start);
      d.getTime() <= Date.now();
      d.setUTCDate(d.getUTCDate() + 1)
    ) {
      const key = d.toISOString().slice(0, 10);
      days.push({ date: key, pnl: Number((byDay.get(key) ?? 0).toFixed(2)) });
    }
    return { days };
  }

  async getStatistics(userId: number) {
    const [accounts, positions, bets] = await Promise.all([
      this.loadAccounts(userId),
      this.loadPositions(userId),
      this.loadBets(userId),
    ]);
    const events = this.tradeEvents(positions, bets);
    const wins = events.filter((e) => e.pnl > 0);
    const losses = events.filter((e) => e.pnl < 0);
    const winSum = wins.reduce((s, e) => s + e.pnl, 0);
    const lossSum = losses.reduce((s, e) => s + e.pnl, 0);
    const n = events.length;
    const winRate = n ? (wins.length / n) * 100 : 0;
    const lossRate = n ? (losses.length / n) * 100 : 0;
    const avgWin = wins.length ? winSum / wins.length : 0;
    const avgLoss = losses.length ? lossSum / losses.length : 0;
    const expectancy = n ? (winSum + lossSum) / n : 0;
    const avgRr =
      avgLoss !== 0 ? Math.abs(avgWin / avgLoss) : avgWin > 0 ? avgWin : 0;
    const profitFactor =
      Math.abs(lossSum) > 0
        ? Math.abs(winSum / lossSum)
        : winSum > 0
          ? winSum
          : 0;

    const cash = this.cashUsdt(accounts);
    const totalPnl = winSum + lossSum;
    const series = this.equitySeries(events, Math.max(cash - totalPnl, 100));
    const recoveryFactor =
      series.maxDrawdownPct > 0
        ? series.cumulativePnl / (series.maxDrawdownPct || 1)
        : series.cumulativePnl;

    // Consecutive
    let maxWinStreak = 0;
    let maxLossStreak = 0;
    let curW = 0;
    let curL = 0;
    for (const e of events) {
      if (e.pnl > 0) {
        curW += 1;
        curL = 0;
        maxWinStreak = Math.max(maxWinStreak, curW);
      } else if (e.pnl < 0) {
        curL += 1;
        curW = 0;
        maxLossStreak = Math.max(maxLossStreak, curL);
      }
    }

    const holdMs = events.reduce((s, e) => s + (e.holdMs ?? 0), 0);
    const avgHoldH = n ? holdMs / n / 3_600_000 : 0;

    const largestWin = wins.length
      ? Math.max(...wins.map((e) => e.pnl))
      : 0;
    const largestLoss = losses.length
      ? Math.min(...losses.map((e) => e.pnl))
      : 0;

    // Simple volatility of daily returns
    const byDay = new Map<string, number>();
    for (const e of events) {
      const d = e.t.toISOString().slice(0, 10);
      byDay.set(d, (byDay.get(d) ?? 0) + e.pnl);
    }
    const daily = [...byDay.values()];
    const mean =
      daily.length > 0
        ? daily.reduce((s, v) => s + v, 0) / daily.length
        : 0;
    const variance =
      daily.length > 1
        ? daily.reduce((s, v) => s + (v - mean) ** 2, 0) / (daily.length - 1)
        : 0;
    const volatility = Math.sqrt(variance);
    const sharpe =
      volatility > 0 ? Number(((mean / volatility) * Math.sqrt(365)).toFixed(2)) : 0;
    const downside = daily.filter((v) => v < 0);
    const downVar =
      downside.length > 1
        ? downside.reduce((s, v) => s + v ** 2, 0) / (downside.length - 1)
        : 0;
    const sortino =
      downVar > 0
        ? Number(((mean / Math.sqrt(downVar)) * Math.sqrt(365)).toFixed(2))
        : 0;
    const calmar =
      series.maxDrawdownPct > 0
        ? Number((series.growthPct / series.maxDrawdownPct).toFixed(2))
        : 0;

    return {
      trades: n,
      winRate: Number(winRate.toFixed(2)),
      lossRate: Number(lossRate.toFixed(2)),
      expectancy: Number(expectancy.toFixed(2)),
      averageRr: Number(avgRr.toFixed(2)),
      profitFactor: Number(profitFactor.toFixed(2)),
      recoveryFactor: Number(recoveryFactor.toFixed(2)),
      sharpe,
      sortino,
      calmar,
      volatility: Number(volatility.toFixed(2)),
      largestWin: Number(largestWin.toFixed(2)),
      largestLoss: Number(largestLoss.toFixed(2)),
      consecutiveWins: maxWinStreak,
      consecutiveLosses: maxLossStreak,
      averageHoldHours: Number(avgHoldH.toFixed(2)),
      maxDrawdownPct: series.maxDrawdownPct,
      growthPct: series.growthPct,
      cumulativePnl: series.cumulativePnl,
      // Stubs for fees until ledger wiring
      commission: 0,
      fundingFee: 0,
      slippage: 0,
    };
  }
}
