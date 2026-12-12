/**
 * English subtitles for Malayalam text.
 *
 * Direction is Malayalam → English only. Nothing here creates Malayalam.
 *
 * Fixed copy already carries its English in src/strings.ts, so every ml/en pair
 * there is harvested into one dictionary. A short list of the patient's own
 * everyday words is added for the demo. Anything else (a live call) goes to
 * /api/translate (Sarvam) and is cached.
 *
 * The English is a literal gloss of HER words — "white tablet", never a drug
 * name. The Malayalam record itself is never changed.
 */

import { STRINGS } from "@/strings";

/** Her words from the demo script that strings.ts doesn't pair with English. */
const EXTRA: Record<string, string> = {
  "രണ്ട്": "two",
  "മഞ്ഞ ക്യാപ്സ്യൂൾ": "yellow capsule",
  "രണ്ട് നേരം": "twice a day",
  "പ്രഷറിന്റെ ഗുളിക": "pressure tablet",
  "രാത്രിയിലെ ഗുളിക": "night tablet",
  "പിങ്ക് ഗുളിക": "pink tablet",
  "ബ്ലഡ് ടെസ്റ്റും": "blood test",
  "ബ്ലഡ് ടെസ്റ്റ്": "blood test",
  "അടുത്ത മാസം": "next month",
  "പകുതി": "half",
  "അര": "half",
  "രാത്രി": "night",
  "ഇല്ല": "no",
  "ഒന്നുമില്ല": "nothing",
  // Short words a translator can run away with ("ഒരു" once came back as a
  // sentence about cancer). Glossed here, never sent.
  "ഒരു": "one",
  "ഒന്ന്": "one",
  "രണ്ടു": "two",
  "മൂന്ന്": "three",
  "മൂന്നു": "three",
  "നാല്": "four",
  "നാലു": "four",
  "അഞ്ച്": "five",
  "രണ്ടെണ്ണം": "two tablets",
  "ഒരെണ്ണം": "one tablet",
  "രണ്ടു നേരം": "twice a day",
  "രണ്ടുനേരം": "twice a day",
  "ഒരു നേരം": "once a day",
  "മൂന്നു നേരം": "three times a day",
  "രാവിലെ": "morning",
  "ഉച്ചയ്ക്ക്": "noon",
  "വൈകിട്ട്": "evening",
  "നിർത്തി": "stopped",
  "മാറ്റി": "changed",
  "അതെ": "yes",
  "ശരി": "okay",
};

function harvest(node: unknown, out: Record<string, string>) {
  if (!node || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  if (typeof obj.ml === "string" && typeof obj.en === "string" && !obj.ml.includes("{")) {
    out[obj.ml.trim()] = obj.en;
  }
  for (const value of Object.values(obj)) harvest(value, out);
}

const DICT: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  harvest(STRINGS, out);
  return { ...out, ...EXTRA };
})();

const cache = new Map<string, string>();

/** Runs of Malayalam script (with the spaces between words). */
const ML_RUN = /[ഀ-ൿ‌‍]+(?:[ ]+[ഀ-ൿ‌‍]+)*/g;

export const hasMalayalam = (s: string) => /[ഀ-ൿ]/.test(s);

function lookup(run: string): string | null {
  const key = run.trim();
  return DICT[key] ?? cache.get(key) ?? null;
}

/** Malayalam runs inside `text` that we can't gloss yet. */
export function missingRuns(text: string): string[] {
  const runs = text.match(ML_RUN) ?? [];
  return [...new Set(runs.map((r) => r.trim()))].filter((r) => !lookup(r));
}

/**
 * Replace every Malayalam run in `text` with English where known.
 * Unknown runs are left as they are (callers can fetch them, then re-render).
 */
export function glossInline(text: string): string {
  const whole = lookup(text);
  if (whole) return whole;
  // Sarvam ends its English with a full stop; her transcript already has one
  // after the run, so drop the translation's to avoid "two weeks..".
  return text.replace(ML_RUN, (run, offset: number) => {
    const en = lookup(run);
    if (!en) return run;
    const next = text.slice(offset + run.length).trimStart()[0];
    return next && /[.!?।]/.test(next) ? en.replace(/[.!?]+$/, "") : en;
  });
}

/** Ask the server (Sarvam) for runs we don't know. Returns true if anything new arrived. */
export async function fetchTranslations(runs: string[]): Promise<boolean> {
  let changed = false;
  await Promise.all(
    runs.map(async (run) => {
      if (cache.has(run)) return;
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: run }),
        });
        const data = (await res.json()) as { translated?: string | null };
        if (data.translated) {
          cache.set(run, data.translated);
          changed = true;
        }
      } catch {
        /* offline or no key: the Malayalam stays, never a guess */
      }
    }),
  );
  return changed;
}
