/**
 * Wipe ALL autotrade signal history + re-seed with the current strategy.
 *
 * Strategy (AutotradeService STRATEGY):
 *   - HA color-flip entries per TF
 *   - 5m: only enter with last-closed 30m Heikin Ashi color
 *
 * Deletes every row in:
 *   - profit_history
 *   - autotrade_signal
 * (verifies wipe is empty) then rebuilds ~RESEED_DAYS of history from LBank.
 *
 * Run from back/project-name:
 *   npm run reseed:autotrade
 *
 * Optional env:
 *   RESEED_DAYS=30           calendar days of candles (default 30)
 *   RESEED_SIZE=…            override explicit bar count (skips days math)
 *   RESEED_RESOLUTIONS=5,30  comma list (default 1,5,30)
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AutotradeService } from '../src/autotrade/autotrade.service';

async function main() {
  const days = Math.max(
    1,
    parseInt(process.env.RESEED_DAYS ?? '30', 10) || 30,
  );
  const sizeEnv = process.env.RESEED_SIZE
    ? parseInt(process.env.RESEED_SIZE, 10)
    : undefined;
  const resolutions = (process.env.RESEED_RESOLUTIONS ?? '1,5,30')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  console.log(
    `[reseed] booting… days=${days}` +
      (sizeEnv ? ` size=${sizeEnv}` : '') +
      ` resolutions=${resolutions.join(',')}`,
  );

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'error', 'warn'],
  });

  try {
    const svc = app.get(AutotradeService);
    const results = await svc.reseedHistoricalSignals({
      days,
      ...(sizeEnv && Number.isFinite(sizeEnv) ? { size: sizeEnv } : {}),
      resolutions,
    });
    console.log('[reseed] done — full DB wipe verified, new history injected:');
    for (const r of results) {
      console.log(
        `  ${r.resolution}m → ${r.saved} signal(s) from ${r.bars} bar(s)` +
          ` (wiped ${r.wipedSignals} signals / ${r.wipedProfit} profit pts)`,
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('[reseed] FAILED:', err);
  process.exit(1);
});
