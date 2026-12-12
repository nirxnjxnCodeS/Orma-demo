/**
 * The dashboard's hang-up button during a real phone call: ends the session
 * and closes Exotel's audio stream, so her phone stops too (audit M5).
 */

import { hangUpContext } from "@/lib/server/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return Response.json({ ok: false }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { contextId?: string };
  return Response.json({ ok: body.contextId ? hangUpContext(body.contextId) : false });
}
