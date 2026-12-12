/**
 * Turns one spoken utterance into a draft VisitRecord.
 *
 * Deterministic and offline on purpose. Two reasons:
 *  1. The prototype must run and demonstrate the whole flow with no API key.
 *  2. A model asked to "extract medicines" will helpfully resolve "the white
 *     tablet" into a drug name. That is inventing a prescription — the one
 *     failure that matters here. Rules cannot do it, so they cannot do it wrong.
 *
 * Every field it writes is copied from her words. Nothing is normalised,
 * translated, expanded or looked up.
 */

import {
  COUNT_MARKER,
  FOOD_PHRASES,
  HALF,
  MEDICINE_HEADS,
  NEXT_MARKER,
  NEXT_UNITS,
  NUMBER_WORDS,
  STATUS_STEMS,
  TEST_MARKERS,
  TIMES_MARKER,
  TIME_OF_DAY,
  AFTER_MARKER,
  SPAN_UNITS,
  dominantLanguage,
  isCount,
  isHalf,
  normalizeMl,
  tokenize,
} from "./malayalam";
import { emptyRecord, type Medicine, type VisitRecord } from "./types";
import { extractEnglish, isEnglishText } from "./englishInput";

/** Split on sentence enders and commas, keeping Malayalam danda and the ASCII full stop. */
function sentences(text: string): string[] {
  return text
    .split(/[.,।?!\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const isHead = (token: string) => MEDICINE_HEADS.some((h) => token.startsWith(h));

/**
 * Speech-to-text often returns a whole turn with no full stops, so one
 * "sentence" can carry several medicines: "വെള്ള ഗുളിക രണ്ട് നേരം പിങ്ക് ഗുളിക
 * നിർത്താൻ പറഞ്ഞു". Split it so each medicine keeps only its own words — the
 * "നിർത്താൻ" belongs to the pink tablet, not the white one.
 *
 * A new medicine starts at the word in front of its head noun (its name),
 * unless that word is a number (a dose) or already belongs to the previous one.
 */
function medicineSegments(tokens: string[]): string[][] {
  const heads = tokens.map((t, i) => (isHead(t) ? i : -1)).filter((i) => i >= 0);
  if (heads.length <= 1) return [tokens];

  const starts = [0];
  for (let k = 1; k < heads.length; k += 1) {
    const h = heads[k];
    const before = tokens[h - 1];
    const beforeIsNumber =
      before !== undefined &&
      (Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n)) || before.startsWith(HALF));
    const start = h - 1 > heads[k - 1] && !beforeIsNumber ? h - 1 : h;
    starts.push(start);
  }
  return starts.map((s, k) => tokens.slice(s, starts[k + 1] ?? tokens.length));
}

function findStatus(sentence: string): Medicine["status"] {
  const text = sentence.toLowerCase();
  for (const { stem, status } of STATUS_STEMS) {
    if (text.includes(stem)) return status;
  }
  return "new";
}

/**
 * Finds the medicine name in a sentence: a head noun plus the word in front of
 * it. "വെള്ള ഗുളിക", "പ്രഷറിന്റെ ഗുളിക", "രാത്രിയിലെ ഗുളിക".
 *
 * Returns her exact substring, not a normalised form.
 */
function findName(tokens: string[]): string | null {
  for (let i = 0; i < tokens.length; i += 1) {
    const head = MEDICINE_HEADS.find((h) => tokens[i].startsWith(h));
    if (!head) continue;
    const modifier = i > 0 ? tokens[i - 1] : null;
    // A number in front of the head is a dose, not part of the name.
    const modifierIsNumber =
      modifier !== null && (modifier in NUMBER_WORDS || isHalf(modifier));
    return modifierIsNumber || modifier === null ? tokens[i] : `${modifier} ${tokens[i]}`;
  }
  return null;
}

type DoseReading = {
  dose: string | null;
  frequency: string | null;
  ambiguous: boolean;
};

/**
 * Reads dose and frequency out of a sentence.
 *
 * The case that matters: a bare number. "വെള്ള ഗുളിക രണ്ട്" can mean two tablets
 * or twice a day, and Malayalam marks the difference with a suffix she may not
 * use. "രണ്ടുനേരം" is unambiguously twice a day; "രണ്ടെണ്ണം" is unambiguously two
 * tablets; a bare "രണ്ട്" is neither, and guessing it is how a patient ends up
 * taking the wrong amount. So it is flagged, not resolved.
 */
function readDose(tokens: string[], name: string | null): DoseReading {
  const nameTokens = new Set((name ?? "").split(" "));
  let dose: string | null = null;
  let frequency: string | null = null;
  let ambiguous = false;

  for (const token of tokens) {
    if (nameTokens.has(token)) continue;

    // Half is always a dose.
    if (isHalf(token)) {
      dose = token === "അര" ? "അര" : HALF;
      continue;
    }

    // "രണ്ടെണ്ണം" — a count, said as one word. Unambiguous.
    if (isCount(token)) {
      dose = token;
      continue;
    }

    // Compound forms resolve themselves: "രണ്ടുനേരം", "രണ്ടെണ്ണം".
    const numberEntry = Object.keys(NUMBER_WORDS).find((n) => token.startsWith(n));
    if (!numberEntry) continue;

    const remainder = token.slice(numberEntry.length);
    if (remainder.startsWith(TIMES_MARKER)) {
      frequency = token;
    } else if (remainder.startsWith(COUNT_MARKER)) {
      dose = token;
    } else if (remainder === "" || remainder === "്") {
      // Bare number. Could be either. Flag it.
      dose = token;
      ambiguous = true;
    }
  }

  // Separated form: "രണ്ട് നേരം" across two tokens.
  const timesIndex = tokens.findIndex((t) => t.startsWith(TIMES_MARKER));
  if (timesIndex > 0) {
    const before = tokens[timesIndex - 1];
    if (Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n))) {
      frequency = `${before} ${tokens[timesIndex]}`;
      if (dose === before) {
        dose = null;
        ambiguous = false;
      }
    }
  }

  return { dose, frequency, ambiguous };
}

function findTiming(sentence: string): string | null {
  return TIME_OF_DAY.find((t) => sentence.includes(t)) ?? null;
}

/** Before/after food if she said it in her first turn (still asked about later). */
function findFood(sentence: string): { food: string; kind: "before" | "after" } | null {
  const phrase = FOOD_PHRASES.find((p) => sentence.includes(p));
  if (!phrase) return null;
  return { food: phrase, kind: phrase === FOOD_PHRASES[1] ? "before" : "after" };
}

function findTest(tokens: string[]): string | null {
  for (let i = 0; i < tokens.length; i += 1) {
    const marker = TEST_MARKERS.find((m) => tokens[i].startsWith(m));
    if (!marker) continue;
    const modifier = i > 0 ? tokens[i - 1] : null;
    return modifier && modifier !== "ഒരു" ? `${modifier} ${tokens[i]}` : tokens[i];
  }
  return null;
}

function findNextVisit(tokens: string[]): string | null {
  // "അടുത്ത മാസം" — next month.
  const i = tokens.findIndex((t) => t.startsWith(NEXT_MARKER));
  if (i !== -1) {
    const unit = tokens[i + 1];
    if (unit && NEXT_UNITS.some((u) => unit.startsWith(u))) return `${tokens[i]} ${unit}`;
  }

  // "രണ്ടാഴ്ച കഴിഞ്ഞ്", "ഒരു മാസം കഴിഞ്ഞ്" — after a span of time. Also
  // "ഒരു മാസം കൂടി കഴിഞ്ഞിട്ട്" (one more month), as a real user said it.
  for (let k = 0; k < tokens.length - 1; k += 1) {
    const filler = tokens[k + 1] === "കൂടി" ? 1 : 0;
    const after = tokens[k + 1 + filler];
    if (!after || !after.startsWith(AFTER_MARKER)) continue;
    if (!SPAN_UNITS.some((u) => tokens[k].includes(u))) continue;
    const before = tokens[k - 1];
    const counted = before !== undefined && Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n));
    return [counted ? before : null, ...tokens.slice(k, k + 2 + filler)].filter(Boolean).join(" ");
  }
  return null;
}

/** Flags rows whose names contain one another, e.g. "വെള്ള ഗുളിക" inside "വലിയ വെള്ള ഗുളിക". */
function markCollisions(medicines: Medicine[]): void {
  for (const a of medicines) {
    for (const b of medicines) {
      if (a.id === b.id) continue;
      if (b.spokenName.includes(a.spokenName) || a.spokenName.includes(b.spokenName)) {
        // Don't overwrite a count/frequency flag; that one is more urgent.
        if (!a.ambiguity) {
          a.ambiguity = "name_collision";
          a.collidesWith = b.spokenName;
        }
      }
    }
  }
}

export function extract(transcript: string): VisitRecord {
  // Someone speaking English (a mentor, a caregiver): same record, English reader.
  if (isEnglishText(transcript)) return extractEnglish(transcript);

  const record: VisitRecord = {
    ...emptyRecord,
    medicines: [],
    tests: [],
    dominantLanguage: dominantLanguage(transcript),
  };

  let index = 0;
  for (const sentence of sentences(normalizeMl(transcript))) {
    const sentenceTokens = tokenize(sentence);

    const test = findTest(sentenceTokens);
    if (test && !record.tests.includes(test)) record.tests.push(test);

    const next = findNextVisit(sentenceTokens);
    if (next) record.nextVisitRaw = next;

    for (const tokens of medicineSegments(sentenceTokens)) {
    const segment = tokens.join(" ");
    const name = findName(tokens);
    if (!name) continue;

    const status = findStatus(segment);
    const { dose, frequency, ambiguous } = readDose(tokens, name);
    const timing = findTiming(segment);
    const food = findFood(segment);

    index += 1;
    const medicine: Medicine = {
      id: `m${index}`,
      spokenName: name,
      dose: status === "stopped" ? null : dose,
      frequency: frequency ?? timing,
      status,
      confirmation: "unconfirmed",
      reasks: 0,
      food: food?.food ?? null,
      foodKind: food?.kind ?? null,
      foodConfirmation: "unconfirmed",
      foodReasks: 0,
    };

    // "പകുതിയാക്കി" (halved) implies a previous dose we were never told.
    if (status === "changed") medicine.previousDose = null;
    if (ambiguous && status !== "stopped") medicine.ambiguity = "count_or_frequency";

    record.medicines.push(medicine);
    }
  }

  markCollisions(record.medicines);
  return record;
}
