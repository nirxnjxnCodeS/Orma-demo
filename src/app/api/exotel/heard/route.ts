/**
 * Exotel Passthru step, right after the Voicemail step recorded her answer.
 *
 * We fetch the recording, run it through Saarika, hand her words to the
 * conversation, and wait until it is ready for the next turn. The status code
 * routes the flow: 200 → another turn, 302 → the call is finished (play the
 * last lines, then hang up).
 */

import { findSession, sessionFor } from "@/lib/server/phone";
import { fetchRecording } from "@/lib/server/exotel";
import { transcribe } from "@/lib/server/sarvam";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  console.log("[exotel/heard]", Object.fromEntries(q));
  const callSid = q.get("CallSid");
  if (!callSid) return new Response("Missing CallSid", { status: 302 });

  const session = findSession(callSid) ?? sessionFor(callSid, q.get("CustomField"));
  const url = q.get("RecordingUrl") || q.get("RecordingURL") || "";

  let words = "";
  if (url) {
    const rec = await fetchRecording(url);
    if (rec) words = await transcribe(rec.data, rec.name).catch(() => "");
  }
  console.log("[exotel/heard] transcript:", words || "(nothing)");

  session.hear(words);
  await session.waitUntilBlocked(8000);
  return new Response(session.done ? "done" : "continue", {
    status: session.done ? 302 : 200,
    headers: { "content-type": "text/plain" },
  });
}
