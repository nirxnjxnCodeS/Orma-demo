/**
 * Text-to-speech (Bulbul v3).
 *
 * GET  → whether a key is configured, so the client knows whether to run live.
 * POST → base64 mp3 for one line.
 *
 * With no key this answers `ready: false` and the client runs the scripted
 * call instead. That is the supported path, not a failure: the prototype must
 * start and demonstrate itself with nothing configured.
 */

const SARVAM_URL = "https://api.sarvam.ai/text-to-speech";

import { fromOrma, notFromOrma } from "@/lib/server/guard";
export async function GET() {
  return Response.json({ ready: Boolean(process.env.SARVAM_API_KEY) });
}

export async function POST(request: Request) {
  if (!fromOrma(request)) return notFromOrma();
  const key = process.env.SARVAM_API_KEY;
  if (!key) return Response.json({ keyMissing: true, audio: null });

  const { text, lang, pace } = (await request.json()) as { text?: string; lang?: string; pace?: number };
  // Slower when she asked to hear it again; kept in a safe range.
  const speed = typeof pace === "number" && pace >= 0.5 && pace <= 1 ? pace : 0.85;
  if (!text) return Response.json({ audio: null });

  try {
    const res = await fetch(SARVAM_URL, {
      method: "POST",
      headers: {
        // Sarvam uses its own header, not Bearer.
        "api-subscription-key": key,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        text: text.slice(0, 1200),
        target_language_code: lang === "en" ? "en-IN" : "ml-IN",
        // bulbul:v4-flash has no Malayalam and fails quietly. Stay on v3.
        model: "bulbul:v3",
        // Female voice. Bulbul v3's default ("shubh") is male. Any v3 female
        // speaker works here (lowercase): ishita, priya, kavitha, shreya, neha…
        speaker: process.env.SARVAM_SPEAKER || "ishita",
        output_audio_codec: "mp3",
        pace: speed,
      }),
    });
    if (!res.ok) return Response.json({ audio: null, error: `tts ${res.status}` });
    const data = (await res.json()) as { audios?: string[] };
    return Response.json({ audio: data.audios?.[0] ?? null });
  } catch {
    return Response.json({ audio: null, error: "tts unreachable" });
  }
}
