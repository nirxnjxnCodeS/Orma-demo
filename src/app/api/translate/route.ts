/**
 * Malayalam → English subtitles (Sarvam Translate).
 *
 * Only ever ml-IN → en-IN, and only for display. The record keeps her Malayalam
 * words exactly; this English sits underneath them as a gloss.
 *
 * With no key this answers { translated: null } and the client keeps the
 * Malayalam (demo mode already has its English from the dictionary).
 */

const SARVAM_URL = "https://api.sarvam.ai/translate";

import { fromOrma, notFromOrma } from "@/lib/server/guard";
export async function POST(request: Request) {
  if (!fromOrma(request)) return notFromOrma();
  const key = process.env.SARVAM_API_KEY;
  if (!key) return Response.json({ translated: null, keyMissing: true });

  try {
    const { text } = (await request.json()) as { text?: string };
    if (!text || text.length > 2000) return Response.json({ translated: null });

    const res = await fetch(SARVAM_URL, {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        input: text,
        source_language_code: "ml-IN",
        target_language_code: "en-IN",
        model: "sarvam-translate:v1",
      }),
    });
    if (!res.ok) return Response.json({ translated: null, error: `translate ${res.status}` });
    const data = (await res.json()) as { translated_text?: string };
    const out = data.translated_text ?? null;
    // A subtitle can't be much longer than what she said. A translator that
    // turns one word into a sentence is inventing; show her Malayalam instead.
    const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
    if (out && words(out) > words(text) * 3 + 3) return Response.json({ translated: null, rejected: true });
    return Response.json({ translated: out });
  } catch {
    return Response.json({ translated: null, error: "translate unreachable" });
  }
}
