import "server-only";
import { getRedis } from "@/lib/redis";
import { sendVerificationEmail, sendPasswordResetEmail } from "@/lib/send-email";

const QUEUE_KEY = "auth:email:queue";
const DEAD_KEY = "auth:email:dead";
const MAX_PER_RUN = 20;

export type EmailJob =
  | {
      type: "verify";
      to: string;
      name: string;
      token: string;
      code: string;
      createdAt: number;
    }
  | {
      type: "reset";
      to: string;
      token: string;
      createdAt: number;
    };

export async function enqueueEmail(job: EmailJob): Promise<void> {
  await getRedis().rpush(QUEUE_KEY, JSON.stringify(job));
}

export async function enqueueVerificationEmail(
  to: string,
  name: string,
  token: string,
  code: string,
): Promise<void> {
  await enqueueEmail({
    type: "verify",
    to,
    name,
    token,
    code,
    createdAt: Date.now(),
  });
}

export async function enqueuePasswordResetEmail(
  to: string,
  token: string,
): Promise<void> {
  await enqueueEmail({
    type: "reset",
    to,
    token,
    createdAt: Date.now(),
  });
}

async function sendJob(job: EmailJob): Promise<void> {
  if (job.type === "verify") {
    await sendVerificationEmail(job.to, job.name, job.token, job.code);
    return;
  }
  await sendPasswordResetEmail(job.to, job.token);
}

/** Drain up to MAX_PER_RUN jobs from the Redis list. Called by cron. */
export async function processEmailQueue(): Promise<{
  processed: number;
  failed: number;
}> {
  const redis = getRedis();
  let processed = 0;
  let failed = 0;

  for (let i = 0; i < MAX_PER_RUN; i++) {
    const raw = await redis.lpop(QUEUE_KEY);
    if (!raw) break;

    let job: EmailJob;
    try {
      job = JSON.parse(raw) as EmailJob;
    } catch {
      failed++;
      await redis.rpush(DEAD_KEY, raw);
      continue;
    }

    try {
      await sendJob(job);
      processed++;
    } catch (err) {
      failed++;
      console.error("[email-queue] send failed:", err);
      await redis.rpush(
        DEAD_KEY,
        JSON.stringify({ ...job, error: String(err), failedAt: Date.now() }),
      );
    }
  }

  return { processed, failed };
}

export async function emailQueueLength(): Promise<number> {
  return getRedis().llen(QUEUE_KEY);
}
