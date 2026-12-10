/**
 * Exotel Greeting step → what Orma says next on this call.
 *
 * Exotel GETs this URL; we answer with audio file URLs, one per line, which it
 * plays in order. The conversation runs until it needs her answer, then
 * everything it said since the last turn is sent back as Bulbul audio.
 *
 * Without a Sarvam key (or if TTS fails) we answer with plain text instead,
 * which Exotel reads in its own English voice — enough to test the wiring.
 */

import { sessionFor, putAudio } from "@/lib/server/phone";
import { publicBase, silenceWav } from "@/lib/server/exotel";
import { speakForPhone } from "@/lib/server/sarvam";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const text = (body: string) => new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  console.log("[exotel/say]", Object.fromEntries(q));
  const callSid = q.get("CallSid");
  if (!callSid) return text("Missing CallSid");

  const session = sessionFor(callSid, q.get("CustomField"));
  await session.waitUntilBlocked(9000);
  const lines = session.drain();
  const base = publicBase(request);

  if (lines.length === 0) return text(`${base}/api/exotel/audio/${putAudio(silenceWav())}.wav`);

  const audio = await Promise.all(lines.map((l) => speakForPhone(l.ml ?? l.en).catch(() => null)));
  if (audio.every(Boolean)) {
    return text(audio.map((buf) => `${base}/api/exotel/audio/${putAudio(buf as Buffer)}.wav`).join("\n"));
  }
  // Fallback: English text, read by Exotel's own voice.
  return text(lines.map((l) => l.en).join(" "));
}
