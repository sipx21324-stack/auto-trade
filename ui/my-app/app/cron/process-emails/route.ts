import { NextResponse } from "next/server";
import { processEmailQueue, emailQueueLength } from "@/lib/email-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cron worker: drain Redis email queue and send via SMTP.
 *
 * Protect with CRON_SECRET:
 *   curl -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/cron/process-emails
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured" },
      { status: 500 },
    );
  }

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token !== secret) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const before = await emailQueueLength();
    const result = await processEmailQueue();
    const after = await emailQueueLength();
    return NextResponse.json({ ok: true, before, after, ...result });
  } catch (err) {
    console.error("[cron/process-emails]", err);
    return NextResponse.json(
      { ok: false, error: "Queue processing failed" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}
