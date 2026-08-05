import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:5000";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const qs = url.searchParams.toString();
  const auth =
    req.headers.get("authorization") ||
    (req.cookies.get("user_session")?.value
      ? `Bearer ${req.cookies.get("user_session")!.value}`
      : "");

  try {
    const upstream = await fetch(
      `${BACKEND_URL}/ai/copilot/bootstrap${qs ? `?${qs}` : ""}`,
      {
        headers: auth ? { Authorization: auth } : {},
        signal: AbortSignal.timeout(45_000),
      },
    );
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") || "application/json",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        message: err instanceof Error ? err.message : "bootstrap failed",
        statusCode: 504,
      },
      { status: 504 },
    );
  }
}
