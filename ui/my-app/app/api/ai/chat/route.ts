import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 180;

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:5000";

/**
 * Long-timeout proxy for Copilot chat (Lean/MCP can exceed Next rewrite defaults).
 */
export async function POST(req: NextRequest) {
  const body = await req.text();
  const auth =
    req.headers.get("authorization") ||
    (req.cookies.get("user_session")?.value
      ? `Bearer ${req.cookies.get("user_session")!.value}`
      : req.cookies.get("admin_session")?.value
        ? `Bearer ${req.cookies.get("admin_session")!.value}`
        : "");

  try {
    const upstream = await fetch(`${BACKEND_URL}/ai/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: auth } : {}),
      },
      body,
      signal: AbortSignal.timeout(170_000),
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") || "application/json",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upstream timeout";
    return NextResponse.json(
      { message: msg, statusCode: 504 },
      { status: 504 },
    );
  }
}
