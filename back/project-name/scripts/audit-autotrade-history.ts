/**
 * Audit autotrade signal history — verify recorded trades match strategy math.
 *
 * Checks (read-only, does NOT wipe DB):
 *   1. Internal math: entry / SL / TP / RR / pnl% / pnlR
 *   2. Invariants: ≤1 ACTIVE per TF, EXITED fields, no Sat/Sun entries
 *   3. 5m HTF bias vs last-closed 30m Heikin Ashi
 *   4. Replay from LBank klines vs EXITED rows in DB
 *   5. profit_history ordering + endpoint pnl
 *
 * Run from back/project-name:
 *   npm run audit:autotrade
 *
 * Optional env:
 *   AUDIT_DAYS=30
 *   AUDIT_RESOLUTIONS=5,30
 *   AUDIT_STRICT=1          treat warnings as failure (exit 1)
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AutotradeService } from '../src/autotrade/autotrade.service';

async function main() {
  const days = Math.max(
    1,
    parseInt(process.env.AUDIT_DAYS ?? '30', 10) || 30,
  );
  const resolutions = (process.env.AUDIT_RESOLUTIONS ?? '5,30')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const strict = process.env.AUDIT_STRICT === '1';

  console.log(
    `[audit] booting… days=${days} resolutions=${resolutions.join(',')} strict=${strict}`,
  );

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const svc = app.get(AutotradeService);
    const report = await svc.auditHistoricalSignals({ days, resolutions });

    console.log('\n[audit] per resolution:');
    for (const r of report.perResolution) {
      console.log(
        `  ${r.resolution}m  db=${r.dbTotal} (exited=${r.dbExited} active=${r.dbActive})` +
          `  expected=${r.expected}  matchedExited=${r.matchedExited}` +
          `  bars=${r.bars}`,
      );
    }

    const errors = report.issues.filter((i) => i.severity === 'error');
    const warns = report.issues.filter((i) => i.severity === 'warn');

    if (errors.length) {
      console.log(`\n[audit] ERRORS (${errors.length}):`);
      for (const i of errors.slice(0, 80)) {
        console.log(
          `  ✗ [${i.code}]` +
            (i.resolution ? ` ${i.resolution}m` : '') +
            (i.signalId != null ? ` #${i.signalId}` : '') +
            ` — ${i.detail}`,
        );
      }
      if (errors.length > 80) {
        console.log(`  … +${errors.length - 80} more`);
      }
    }

    if (warns.length) {
      console.log(`\n[audit] WARNINGS (${warns.length}):`);
      for (const i of warns.slice(0, 40)) {
        console.log(
          `  ⚠ [${i.code}]` +
            (i.resolution ? ` ${i.resolution}m` : '') +
            (i.signalId != null ? ` #${i.signalId}` : '') +
            ` — ${i.detail}`,
        );
      }
      if (warns.length > 40) {
        console.log(`  … +${warns.length - 40} more`);
      }
    }

    console.log(
      `\n[audit] summary: errors=${report.summary.errors} warnings=${report.summary.warnings}`,
    );

    if (report.ok && (!strict || warns.length === 0)) {
      console.log('[audit] PASS — history math & strategy recording look correct.');
      return;
    }

    console.error(
      report.ok
        ? '[audit] FAIL (strict) — warnings present'
        : '[audit] FAIL — history has integrity / replay errors',
    );
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('[audit] FAILED:', err);
  process.exit(1);
});
