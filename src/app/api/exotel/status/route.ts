/** Exotel's StatusCallback when the call ends: close a session she hung up on. */

import { failCall, findSession } from "@/lib/server/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Only Exotel knows the key in the callback URL (audit H3). */
function keyOk(request: Request): boolean {
  const want = process.env.ORMA_LINE_KEY;
  return !want || new URL(request.url).searchParams.get("key") === want;
}

function close(callSid: string, status: string) {
  console.log("[exotel/status]", status);
  const session = callSid ? findSession(callSid) : null;
  if (session && !session.done) session.finish(true);
  // Ended before any audio reached us: busy, no answer, or a wrong Voicebot URL.
  if (!session && callSid) failCall(callSid, status);
  return new Response("ok");
}

export async function POST(request: Request) {
  if (!keyOk(request)) return new Response("forbidden", { status: 403 });
  const form = await request.formData().catch(() => null);
  return close(String(form?.get("CallSid") ?? ""), String(form?.get("Status") ?? ""));
}

// Some Exotel callbacks arrive as GET with query parameters.
export async function GET(request: Request) {
  if (!keyOk(request)) return new Response("forbidden", { status: 403 });
  const q = new URL(request.url).searchParams;
  return close(q.get("CallSid") ?? "", q.get("Status") ?? "");
}
