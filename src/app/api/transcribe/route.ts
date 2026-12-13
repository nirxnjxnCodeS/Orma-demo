/**
 * Speech-to-text (Saarika v2.5).
 *
 * Saarika, never Saaras: Saaras translates to English, which would destroy the
 * verbatim rule the record depends on. Language is pinned to ml-IN rather than
 * auto-detected, because detection drifts to English on an utterance carrying
 * this many English clinical nouns.
 *
 * With no key this returns the seed transcript, so the flow still runs.
 */

import { fromOrma, notFromOrma } from "@/lib/server/guard";
import { STRINGS } from "@/strings";

const SARVAM_URL = "https://api.sarvam.ai/speech-to-text";

export async function POST(request: Request) {
  if (!fromOrma(request)) return notFromOrma();
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    return Response.json({
      transcript: STRINGS.demo.seedTranscript.ml,
      source: "stub",
      keyMissing: true,
    });
  }

  try {
    const incoming = await request.formData();
    const audio = incoming.get("audio");
    if (!(audio instanceof Blob)) return Response.json({ transcript: "", error: "no audio" });
    // One spoken turn is well under this; larger is not a turn (audit M1).
    if (audio.size > 10 * 1024 * 1024) return Response.json({ transcript: "", error: "audio too long" }, { status: 413 });

    const form = new FormData();
    form.append("file", audio, "turn.wav");
    form.append("model", "saarika:v2.5");
    form.append("language_code", incoming.get("lang") === "en" ? "en-IN" : "ml-IN");

    const res = await fetch(SARVAM_URL, {
      method: "POST",
      headers: { "api-subscription-key": key },
      body: form,
    });
    if (!res.ok) {
      return Response.json({ transcript: "", source: "sarvam", error: `stt ${res.status}` });
    }
    const data = (await res.json()) as { transcript?: string };
    return Response.json({ transcript: data.transcript ?? "", source: "sarvam" });
  } catch {
    return Response.json({ transcript: "", error: "stt unreachable" });
  }
}
