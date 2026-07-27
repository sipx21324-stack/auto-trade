/**
 * Generate CELORAX signal share cards (1:1 PNG) and send via Telegram.
 *
 * Default: send ENTRY + EXIT sample banners to TELEGRAM_CHAT_ID only.
 * Pass --users to also broadcast to linked notifyTelegram users (DB required).
 * Pass --save to write PNGs under ./tmp/ without sending.
 *
 * Run from back/project-name:
 *   npm run banner:signal
 *   npm run banner:signal -- --save
 *   npm run banner:signal -- --users
 *
 * Requires .env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
 */
import * as fs from 'fs';
import * as path from 'path';
import { Bot, InputFile } from 'grammy';
import { renderSignalBanner } from '../src/notification/signal-banner';

function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') {
      process.env[key] = val;
    }
  }
}

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

async function main() {
  loadDotEnv();
  const args = new Set(process.argv.slice(2));
  const saveOnly = args.has('--save');
  const toUsers = args.has('--users');

  const entry = await renderSignalBanner({
    kind: 'entry',
    symbol: 'btc_usdt',
    signalType: 'BUY',
    resolution: '30',
    signalId: 1001,
    entryPrice: 68450.25,
    stopLoss: 67120.0,
  });

  const exit = await renderSignalBanner({
    kind: 'exit',
    symbol: 'btc_usdt',
    signalType: 'BUY',
    resolution: '30',
    signalId: 1001,
    entryPrice: 68450.25,
    exitPrice: 70110.5,
    exitReason: 'FLIP',
    pnlPercentage: 2.42,
    pnlR: 1.85,
  });

  if (args.has('--save') || saveOnly) {
    const outDir = path.join(__dirname, '..', 'tmp');
    fs.mkdirSync(outDir, { recursive: true });
    const entryPath = path.join(outDir, 'signal-entry-sample.png');
    const exitPath = path.join(outDir, 'signal-exit-sample.png');
    fs.writeFileSync(entryPath, entry);
    fs.writeFileSync(exitPath, exit);
    console.log(`Saved:\n  ${entryPath}\n  ${exitPath}`);
  }

  if (saveOnly) {
    console.log('Done (--save only, no Telegram send).');
    return;
  }

  const token = requireEnv('TELEGRAM_BOT_TOKEN');
  const chatId = requireEnv('TELEGRAM_CHAT_ID');
  const bot = new Bot(token);

  const entryCaption =
    `✅ <b>Signal confirmed</b>\nBUY · 30m\nEntry: $68,450.25\n#1001`;
  const exitCaption =
    `⏹ <b>Signal exited</b> (FLIP)\nBUY · 30m\n$68,450.25 → $70,110.5 (+2.42%)`;

  await bot.api.sendPhoto(chatId, new InputFile(entry, 'signal-entry-sample.png'), {
    caption: entryCaption,
    parse_mode: 'HTML',
  });
  console.log(`Sent ENTRY banner → chat ${chatId}`);

  await bot.api.sendPhoto(chatId, new InputFile(exit, 'signal-exit-sample.png'), {
    caption: exitCaption,
    parse_mode: 'HTML',
  });
  console.log(`Sent EXIT banner → chat ${chatId}`);

  if (toUsers) {
    // Lazy DB path so --save / channel-only tests don't need Postgres.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DataSource } = require('typeorm') as typeof import('typeorm');
    const ds = new DataSource({
      type: 'postgres',
      host: process.env.POSTGRES_HOST || 'localhost',
      port: Number(process.env.POSTGRES_PORT || 5432),
      username: process.env.POSTGRES_USER || 'autotrade',
      password: process.env.POSTGRES_PASSWORD || 'autotrade',
      database: process.env.POSTGRES_DB || 'autotrade',
      entities: [],
      synchronize: false,
    });
    await ds.initialize();
    const rows: Array<{ telegramId: string }> = await ds.query(
      `SELECT "telegramId" FROM "users"
       WHERE "telegramId" IS NOT NULL
         AND "notifyTelegram" = true
         AND "isActive" = true`,
    );
    await ds.destroy();

    for (const row of rows) {
      if (!row.telegramId) continue;
      await bot.api.sendPhoto(
        row.telegramId,
        new InputFile(entry, 'signal-entry-sample.png'),
        { caption: entryCaption, parse_mode: 'HTML' },
      );
      await bot.api.sendPhoto(
        row.telegramId,
        new InputFile(exit, 'signal-exit-sample.png'),
        { caption: exitCaption, parse_mode: 'HTML' },
      );
      console.log(`Sent both banners → user ${row.telegramId}`);
    }
    console.log(`Broadcast to ${rows.length} linked user(s)`);
  }

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
