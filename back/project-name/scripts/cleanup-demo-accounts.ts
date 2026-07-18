/**
 * ONE-OFF SCRIPT — clean up duplicate demo accounts.
 *
 * For every user that has MORE THAN ONE demo account, this keeps exactly one
 * (preferring an active one, then the oldest by createdAt) and deletes the
 * rest. Before deleting anything it dumps a JSON backup of every account
 * being removed to ./demo-accounts-backup-<timestamp>.json so the action is
 * reversible.
 *
 * Run from the project root:
 *   npx ts-node scripts/cleanup-demo-accounts.ts
 *   # or, if ts-node isn't set up:
 *   npx tsx scripts/cleanup-demo-accounts.ts
 *
 * Environment: reads POSTGRES_* from .env (or your shell). Uses `pg` directly
 * so it does not need the Nest runtime to be running.
 */
import { Client } from 'pg';
import * as fs from 'fs';

async function main() {
  const client = new Client({
    host: process.env.POSTGRES_HOST ?? 'localhost',
    port: parseInt(process.env.POSTGRES_PORT ?? '5432', 10),
    user: process.env.POSTGRES_USER ?? 'autotrade',
    password: process.env.POSTGRES_PASSWORD ?? 'autotrade',
    database: process.env.POSTGRES_DB ?? 'autotrade',
  });

  await client.connect();
  console.log('[cleanup] connected to postgres');

  // All demo accounts, oldest first.
  const { rows } = await client.query<{
    id: number;
    userId: number;
    label: string;
    isActive: boolean;
    balance: string;
    createdAt: Date;
  }>(
    `SELECT id, "userId", label, "isActive", balance, "createdAt"
     FROM accounts
     WHERE type = 'demo'
     ORDER BY "userId", "createdAt" ASC`,
  );

  console.log(`[cleanup] found ${rows.length} demo accounts`);

  // Group by user.
  const byUser = new Map<number, typeof rows>();
  for (const r of rows) {
    const list = byUser.get(r.userId) ?? [];
    list.push(r);
    byUser.set(r.userId, list);
  }

  const toDelete: typeof rows = [];
  const keepCount = new Map<number, number>();

  for (const [userId, list] of byUser) {
    if (list.length <= 1) {
      keepCount.set(userId, list.length);
      continue;
    }

    // Pick the keeper: prefer an active account, otherwise the oldest.
    const keeper =
      list.find((a) => a.isActive) ?? list[0];

    const extras = list.filter((a) => a.id !== keeper.id);
    toDelete.push(...extras);
    keepCount.set(userId, 1);

    console.log(
      `[cleanup] user ${userId}: ${list.length} demo accounts -> keep #${keeper.id}` +
        ` (${extras.length} to delete: ${extras.map((e) => e.id).join(', ')})`,
    );
  }

  if (toDelete.length === 0) {
    console.log('[cleanup] nothing to delete — every user already has <= 1 demo account');
    await client.end();
    return;
  }

  // Backup before deleting.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `demo-accounts-backup-${stamp}.json`;
  fs.writeFileSync(backupPath, JSON.stringify(toDelete, null, 2));
  console.log(`[cleanup] backed up ${toDelete.length} accounts to ${backupPath}`);

  const ids = toDelete.map((a) => a.id);
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
  const res = await client.query(
    `DELETE FROM accounts WHERE id IN (${placeholders})`,
    ids,
  );
  console.log(`[cleanup] deleted ${res.rowCount} demo accounts`);

  console.log('[cleanup] done');
  await client.end();
}

main().catch((err) => {
  console.error('[cleanup] failed:', err);
  process.exit(1);
});
