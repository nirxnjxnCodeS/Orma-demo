/**
 * English input: for someone who doesn't speak Malayalam — a mentor, a
 * caregiver, a doctor trying it out.
 *
 * Same rules as the Malayalam reader (extract.ts):
 *  - deterministic, no model, so it runs with no key;
 *  - every field is copied from the speaker's words. "The white tablet" stays
 *    "white tablet"; it is never turned into a drug name.
 *
 * It returns the same VisitRecord, so the confirm loop, the record sheet, the
 * reminder schedule and the family dashboard need no English-specific code.
 */

import { emptyRecord, type Medicine, type VisitRecord } from "./types";
import { isFiller, mentionsSymptom, saysNoChange, whenKind } from "./malayalam";

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10,
};
const isNumber = (t: string | undefined) => t !== undefined && t in NUMBERS;
const isHalf = (t: string | undefined) => t === "half" || t === "1/2";

const HEADS = [
  "tablet", "tablets", "pill", "pills", "capsule", "capsules", "medicine", "medicines",
  "syrup", "injection", "injections", "drops", "inhaler", "ointment", "cream", "insulin",
];
const isHead = (t: string | undefined) => t !== undefined && HEADS.includes(t);
const COLOURS_EN = ["white", "pink", "yellow", "red", "blue", "green", "orange", "brown", "black", "small", "big", "round"];
/** "the white one", "the pink one": "one" after a colour is the tablet itself. */
const headAt = (tokens: string[], i: number) =>
  isHead(tokens[i]) || (tokens[i] === "one" && COLOURS_EN.includes(tokens[i - 1] ?? ""));

const DETERMINERS = ["the", "a", "an", "my", "her", "his", "that", "this", "your"];
/** "one more white tablet", "another pink tablet": "one" here means another tablet, not a dose. */
const ANOTHER = ["more", "another", "additional", "extra"];
/**
 * "whatever tablets you have", "all the tablets", "the existing tablets": not
 * one tablet, but everything she already takes. Kept as a note; on a second
 * visit those tablets carry forward from the last record anyway.
 */
const ALL_OF_THEM = ["whatever", "all", "any", "existing", "current", "remaining", "rest", "old", "other", "those", "these", "previous", "usual", "regular"];

/** Words that end a medicine's name when walking back from its head noun. */
const STOP = new Set([
  ",", "and", "have", "has", "had", "must", "should", "need", "needs", "drink", "use", "apply", "i", "you", "then", "also", "plus", "with", "take", "takes", "taking", "took", "give", "said", "told",
  "to", "of", "for", "is", "was", "are", "it", "he", "she", "doctor", "times", "time", "twice",
  "once", "thrice", "day", "days", "daily", "week", "weeks", "month", "months", "food", "meal",
  "meals", "eating", "after", "before", "stop", "stopped", "continue", "same", "as", "every",
  "in", "at", "on", "new", "start", "started",
  // Corrections: "it's actually the white tablet", "I'm telling you it's…"
  "it's", "its", "actually", "really", "just", "telling", "saying", "not", "isn't", "but", "add", "added", "also",
]);

const FREQ_WORDS = ["once", "twice", "thrice"];
const TIME_OF_DAY = ["morning", "afternoon", "noon", "evening", "night", "bedtime", "bed"];
const SENTINEL = ","; // commas are tokens, so a list stays a list
void SENTINEL;
const SPAN_UNITS = ["day", "days", "week", "weeks", "month", "months"];
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** Lower-case words; keeps digits and "x-ray", "1/2". */
export function tokenizeEn(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/,/g, " , ")
    .replace(/[^a-z0-9/'\-, ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** True when the words are mostly English letters (no Malayalam script). */
export function isEnglishText(text: string): boolean {
  // Any Malayalam at all means the Malayalam reader: "sugar test ഉം blood test ഉം"
  // is Malayalam with English words in it, not English.
  return /[A-Za-z]/.test(text) && !/[\u0D00-\u0D7F]/.test(text);
}

function sentencesEn(text: string): string[] {
  return text
    .split(/[.;!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "twice a day", "two times daily", "once", "morning and night", "every night", "at bedtime". */
export function findFrequencyEn(tokens: string[]): string | null {
  const tail = (i: number) => {
    // Swallow "a day", "per day", "daily", "every day" after the count.
    const t = tokens.slice(i, i + 2);
    if (t[0] === "a" && t[1] === "day") return " a day";
    if (t[0] === "per" && t[1] === "day") return " a day";
    if (t[0] === "daily") return " daily";
    if (t[0] === "every" && t[1] === "day") return " every day";
    return "";
  };

  // "at night once": keep the time of day with the count, so the reminder lands at night.
  const tod = TIME_OF_DAY.filter((w) => tokens.includes(w));
  const withTime = (f: string) => (tod.length > 0 && !/(a day|daily|every day)$/.test(f) ? `${f} at ${tod.join(" and ")}` : f);
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (FREQ_WORDS.includes(t)) return withTime(`${t}${tail(i + 1)}`);
    if ((t === "times" || t === "time") && isNumber(tokens[i - 1])) {
      return withTime(`${tokens[i - 1]} ${t}${tail(i + 1)}`);
    }
  }

  // Times of day: "morning and night", "every night", "at bedtime".
  const said = TIME_OF_DAY.filter((w) => tokens.includes(w));
  if (said.length > 0) {
    const first = tokens.findIndex((t) => TIME_OF_DAY.includes(t));
    const last = tokens.length - 1 - [...tokens].reverse().findIndex((t) => TIME_OF_DAY.includes(t));
    return tokens.slice(first, last + 1).join(" ");
  }

  if (tokens.includes("daily")) return "daily";
  const every = tokens.findIndex((t, i) => t === "every" && tokens[i + 1] === "day");
  if (every !== -1) return "every day";
  return null;
}

/** "before food", "after meals", "on an empty stomach", "with food". */
export function findFoodEn(tokens: string[]): { food: string; kind: "before" | "after" } | null {
  const text = tokens.join(" ");
  const meal = "(food|foods|meal|meals|eating|breakfast|lunch|dinner|having food)";
  const before = text.match(new RegExp(`\\bbefore ${meal}\\b`)) ?? text.match(/\bempty stomach\b/);
  const after = text.match(new RegExp(`\\b(after|with) ${meal}\\b`));
  if (before && !after) return { food: before[0], kind: "before" };
  if (after && !before) return { food: after[0], kind: "after" };
  return null;
}

function findStatusEn(tokens: string[]): Medicine["status"] {
  const text = ` ${tokens.join(" ")} `;
  // "Don't stop the pink tablet", "he didn't say to stop": still taking it.
  if (/ (not|don't|dont|didn't|didnt|never|no need to) ([a-z']+ ){0,3}(stop|discontinue)/.test(text)) return "continued";
  if (/ (stop|stopped|discontinue|discontinued|no more|don't take|do not take) /.test(text)) return "stopped";
  if (saysNoChange(text)) return "continued";
  if (/ (reduce|reduced|increase|increased|change|changed|halve|halved) /.test(text)) return "changed";
  if (/ (continue|continued|same as before|as before|same) /.test(text)) return "continued";
  return "new";
}

/** "next month", "in two weeks", "after 10 days", "on monday". Her words, not a date. */
export function findNextVisitEn(tokens: string[]): string | null {
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t === "next" && (SPAN_UNITS.includes(tokens[i + 1]) || WEEKDAYS.includes(tokens[i + 1]))) {
      return `next ${tokens[i + 1]}`;
    }
    if ((t === "in" || t === "after") && SPAN_UNITS.some((u) => tokens.slice(i + 1, i + 4).includes(u))) {
      const end = tokens.findIndex((x, k) => k > i && SPAN_UNITS.includes(x));
      const span = tokens.slice(i, end + 1);
      // "after food" etc. never reach here: a span unit is required.
      if (span.length <= 4) return span.join(" ");
    }
    if (t === "on" && WEEKDAYS.includes(tokens[i + 1])) return `on ${tokens[i + 1]}`;
    if (t === "tomorrow") return "tomorrow";
  }
  return null;
}

function findTestEn(tokens: string[]): string | null {
  const i = tokens.findIndex((t) => t === "test" || t === "tests" || t === "scan");
  if (i !== -1) {
    const before = tokens[i - 1];
    return before && !DETERMINERS.includes(before) && !STOP.has(before) ? `${before} ${tokens[i]}` : tokens[i];
  }
  const named = tokens.find((t) => ["ecg", "x-ray", "xray", "ultrasound", "echo", "mri"].includes(t));
  return named ?? null;
}

/**
 * "Metformin 500", "amlodipine 5 mg": a word followed by a strength is a
 * medicine she named. Kept exactly as said, never looked up.
 */
function namedAt(tokens: string[]): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const w = tokens[i];
    const n = tokens[i + 1];
    const strength = /^\d{2,4}$/.test(n) || (/^\d+$/.test(n) && /^(mg|mcg|ml|units?)$/.test(tokens[i + 2] ?? "")) || /^\d+(mg|mcg|ml)$/.test(n);
    if (!strength || !/^[a-z]{4,}$/.test(w)) continue;
    if (STOP.has(w) || HEADS.includes(w) || TIME_OF_DAY.includes(w) || w in NUMBERS || DETERMINERS.includes(w) || SPAN_UNITS.includes(w)) continue;
    out.add(i);
  }
  return out;
}

/**
 * Where each medicine's words start: walk back from the head noun over its
 * name and dose, stopping at a connector, a frequency or food word, or the
 * previous medicine.
 */
function segmentsEn(tokens: string[], named: Set<number> = new Set()): string[][] {
  const heads = tokens.map((t, i) => (headAt(tokens, i) || named.has(i) ? i : -1)).filter((i) => i >= 0);
  if (heads.length === 0) return [];
  const starts = heads.map((h, k) => {
    const floor = k === 0 ? 0 : heads[k - 1] + 1;
    let s = h;
    // The word right in front of the head is part of the name even if it is a
    // time of day ("night tablet"), unless it is a connector.
    const prev = tokens[h - 1];
    if (h - 1 >= floor && (TIME_OF_DAY.includes(prev) || !STOP.has(prev))) s = h - 1;
    while (s - 1 >= floor && s > h - 4 && !STOP.has(tokens[s - 1])) s -= 1;
    return k === 0 ? 0 : s;
  });
  return starts.map((s, k) => tokens.slice(s, starts[k + 1] ?? tokens.length));
}

function nameAndDose(tokens: string[]): { name: string; dose: string | null; ambiguous: boolean } | null {
  const named = namedAt(tokens);
  const h = tokens.findIndex((t, i) => headAt(tokens, i) || named.has(i));
  if (h === -1) return null;
  if (named.has(h)) {
    // "Dolo 650", "amlodipine 5 mg": the strength is part of the name as she said it.
    const unit = /^(mg|mcg|ml|units?)$/.test(tokens[h + 2] ?? "") ? ` ${tokens[h + 2]}` : "";
    const count = tokens[h - 1];
    const dose = count && (count in NUMBERS || isHalf(count)) ? count : null;
    return { name: `${tokens[h]} ${tokens[h + 1]}${unit}`, dose, ambiguous: false };
  }
  const mods: string[] = [];
  let dose: string | null = null;
  for (let i = h - 1; i >= 0 && mods.length < 3; i -= 1) {
    const t = tokens[i];
    if (isNumber(t) || isHalf(t)) {
      if (!dose) dose = t;
      break;
    }
    if (DETERMINERS.includes(t)) break;
    if (ANOTHER.includes(t)) break; // "one more white tablet": the "one" is not a dose
    if (STOP.has(t) && !(i === h - 1 && TIME_OF_DAY.includes(t))) break;
    mods.unshift(t);
  }
  // "one and a half tablets", "half a tablet".
  if (!dose && tokens.slice(Math.max(0, h - 3), h).some(isHalf)) dose = "half";

  // A number after the name: "white tablet, two" — tablets or times? Ask.
  let ambiguous = false;
  if (!dose) {
    for (let i = h + 1; i < tokens.length; i += 1) {
      const t = tokens[i];
      if (isHalf(t)) {
        dose = "half";
        break;
      }
      if (!isNumber(t)) continue;
      const next = tokens[i + 1];
      if (next === "times" || next === "time" || SPAN_UNITS.includes(next ?? "")) continue;
      dose = t;
      ambiguous = !isHead(next) && next !== "of";
      break;
    }
  }
  return { name: [...mods, tokens[h]].join(" "), dose, ambiguous };
}

export function extractEnglish(transcript: string): VisitRecord {
  const record: VisitRecord = { ...emptyRecord, medicines: [], tests: [], dominantLanguage: "en" };
  let index = 0;
  for (const sentence of sentencesEn(transcript)) {
    const tokens = tokenizeEn(sentence);

    const test = findTestEn(tokens);
    if (test && !record.tests.includes(test)) record.tests.push(test);
    const next = findNextVisitEn(tokens);
    if (next) record.nextVisitRaw = next;

    if (mentionsSymptom(sentence)) (record.mentions ??= []).push(sentence.trim());
    const segs = segmentsEn(tokens, namedAt(tokens));
    if (segs.length === 0 && !test && !next && !mentionsSymptom(sentence) && !isFiller(sentence)) {
      (record.notes ??= []).push(sentence.trim());
    }
    for (const seg of segs) {
      const read = nameAndDose(seg);
      if (!read) continue;
      if (read.name.split(" ").some((w) => ALL_OF_THEM.includes(w))) {
        (record.notes ??= []).push(sentence.trim());
        continue;
      }
      const status = findStatusEn(seg);
      const food = findFoodEn(seg);
      index += 1;
      const medicine: Medicine = {
        id: `m${index}`,
        spokenName: read.name,
        dose: status === "stopped" ? null : read.dose,
        frequency: findFrequencyEn(seg),
        status,
        confirmation: "unconfirmed",
        reasks: 0,
        food: food?.food ?? null,
        foodKind: food?.kind ?? null,
        foodConfirmation: "unconfirmed",
        foodReasks: 0,
      };
      if (status === "changed") medicine.previousDose = null;
      if (read.ambiguous && status !== "stopped") medicine.ambiguity = "count_or_frequency";
      // "when fever comes", "once a week": not a daily tablet.
      const when = whenKind(seg.join(" "));
      if (when && status !== "stopped") {
        medicine.when = when;
        const m = seg.join(" ").match(/(when [a-z ]+|as needed|if needed|only when [a-z ]+|once a week|every week|weekly)/);
        medicine.frequency = m ? m[0].trim() : medicine.frequency;
        medicine.confirmation = "confirmed";
        medicine.ambiguity = undefined;
      }
      if (/ (not|don't|dont|didn't|didnt|never|no need to) ([a-z']+ ){0,3}(stop|discontinue)/.test(` ${seg.join(" ")} `)) medicine.ambiguity = "stop_or_continue";
      record.medicines.push(medicine);
    }
  }
  return record;
}

type Reading = { kind: "count" | "frequency" | "stopped" | "changed" | "continued" | "date" | "unclear"; value: string | null };

/** Reads an English answer to one of Orma's questions. Never guesses. */
export function readAnswerEn(answer: string): Reading {
  const tokens = tokenizeEn(answer);
  if (tokens.length === 0) return { kind: "unclear", value: null };
  const text = ` ${tokens.join(" ")} `;
  const said = answer.trim().replace(/[.!?]+$/, "");

  if (/ (not|don't|dont|didn't|didnt|never) ([a-z']+ ){0,3}(stop|stopped)/.test(text)) return { kind: "unclear", value: null };
  if (/ (stop|stopped|discontinued|no more) /.test(text)) return { kind: "stopped", value: null };
  if (saysNoChange(text)) return { kind: "continued", value: null };
  if (/ (changed|change|reduced|increased|halved) /.test(text)) return { kind: "changed", value: null };
  if (/ (same|same as before|continue|continued|still taking|keep taking) /.test(text)) return { kind: "continued", value: null };

  const freq = findFrequencyEn(tokens);
  if (freq) return { kind: "frequency", value: freq };
  if (/(once a week|weekly|every week|when needed|as needed|if needed|only when)/.test(text)) return { kind: "frequency", value: said };

  // "two tablets", "one pill", "half".
  const n = tokens.findIndex((t) => isNumber(t) || isHalf(t));
  if (n !== -1 && (isHead(tokens[n + 1]) || isHalf(tokens[n]) || tokens[n + 1] === "of")) {
    return { kind: "count", value: tokens.slice(n, n + 2).join(" ") };
  }

  const next = findNextVisitEn(tokens);
  if (next || tokens.some((t) => SPAN_UNITS.includes(t) || WEEKDAYS.includes(t))) {
    return { kind: "date", value: said };
  }

  // A bare number: "two". Which question it answers decides what it means.
  if (n !== -1) return { kind: "unclear", value: tokens[n] };
  return { kind: "unclear", value: null };
}

export function readFoodEn(answer: string): "before" | "after" | null {
  const tokens = tokenizeEn(answer);
  const found = findFoodEn(tokens);
  if (found) return found.kind;
  // A one-word answer to "before food or after food?".
  const before = tokens.includes("before");
  const after = tokens.includes("after");
  if (before === after) return null;
  return before ? "before" : "after";
}

export function saysNothingMoreEn(answer: string): boolean {
  const text = ` ${tokenizeEn(answer).join(" ")} `;
  return / (no|nothing|nope|that's all|thats all|that is all|nothing else|no more|done) /.test(text);
}

/** "Yes, I took it" → true. "Not yet", "later", "no" → false. */
export function tookItEn(answer: string): boolean {
  const text = ` ${tokenizeEn(answer).join(" ")} `;
  // "Not yet", "no", "yesterday", "forgot": not taken. "Done"/"already" alone
  // are too loose ("done with it", "already told you"): only a clear yes counts (audit H6).
  if (/ (not|no|nope|later|haven't|havent|didn't|didnt|yet|yesterday|forgot|forget|missed|skip|skipped|tomorrow) /.test(text)) return false;
  return / (yes|yeah|yep|took|taken|had it|i have) /.test(text);
}

/**
 * Did she take the dose, in either language? Malayalam "കഴിച്ചു" counts only
 * without a "not", a "yesterday" or a "forgot" next to it:
 * "കഴിച്ചില്ല", "ഇന്നലെ കഴിച്ചു", "കഴിക്കാൻ മറന്നു" are not taken (audit H6).
 */
export function tookIt(answer: string): boolean {
  const ml = answer.normalize("NFC");
  if (/[\u0D00-\u0D7F]/.test(ml)) {
    if (/(ഇല്ല|ില്ല|ഇന്നലെ|മറന്ന|പിന്നെ|നാളെ|ഇല്ലാ|അല്ല)/.test(ml)) return false;
    if (/(കഴിച്ചു|കഴിച്ച്)/.test(ml)) return true;
    return ml.split(/[\s.,!?]+/).some((t) => t === "ഉവ്വ്" || t === "അതെ");
  }
  return tookItEn(ml);
}

/** Bare number from an answer, for "how many times a day?" → "two times a day". */
export function timesFromNumber(value: string): string {
  const n = NUMBERS[value];
  if (n === 1) return "once a day";
  if (n === 2) return "twice a day";
  if (n === 3) return "three times a day";
  return `${value} times a day`;
}

/** "pink tablet" → "the pink tablet" in an English question. Malayalam is left alone. */
export function referTo(name: string): string {
  return isEnglishText(name) && !/^(the|my|your|her|his)\b/i.test(name) ? `the ${name}` : name;
}
