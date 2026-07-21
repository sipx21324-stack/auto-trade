/**
 * Inject ~12 months of autotrade PnL history into Postgres.
 *
 * Wipes existing autotrade_signal + profit_history, then rebuilds from LBank
 * klines with the current strategy (HA flip, HTF bias, weekend closed, SL/FLIP).
 *
 * Run from back/project-name:
 *   npm run seed:autotrade:year
 *
 * Optional env:
 *   RESEED_DAYS=365              (default 365)
 *   RESEED_RESOLUTIONS=5,30      (default 5,30 — skip 1m for year scale)
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AutotradeService } from '../src/autotrade/autotrade.service';

async function main() {
  const days = Math.max(
    30,
    parseInt(process.env.RESEED_DAYS ?? '365', 10) || 365,
  );
  const resolutions = (process.env.RESEED_RESOLUTIONS ?? '5,30')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  // Keep sparkline samples lean so year seed stays practical
  if (process.env.RESEED_LEAN_PROFIT == null) {
    process.env.RESEED_LEAN_PROFIT = '1';
  }

  console.log(
    `[seed:year] booting… days=${days} resolutions=${resolutions.join(',')} leanProfit=${process.env.RESEED_LEAN_PROFIT}`,
  );
  console.log(
    `[seed:year] This wipes ALL autotrade signal history and injects ~${days}d from LBank.`,
  );

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const svc = app.get(AutotradeService);
    const started = Date.now();
    const results = await svc.reseedHistoricalSignals({
      days,
      resolutions,
    });
    const sec = ((Date.now() - started) / 1000).toFixed(1);

    console.log(`\n[seed:year] done in ${sec}s — history injected:`);
    let totalSignals = 0;
    for (const r of results) {
      totalSignals += r.saved;
      console.log(
        `  ${r.resolution}m → ${r.saved} signal(s) from ${r.bars} bar(s)`,
      );
    }
    console.log(
      `[seed:year] total signals=${totalSignals}. Open UI → Signals → 12 months.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('[seed:year] FAILED:', err);
  process.exit(1);
});
