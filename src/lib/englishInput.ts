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
  "antibiotic", "antibiotics", "spray", "sachet", "powder",
];
/** "white tablets" is still the white tablet: the row is named in the singular. */
const SINGULAR: Record<string, string> = {
  tablets: "tablet", pills: "pill", capsules: "capsule", medicines: "medicine", injections: "injection", antibiotics: "antibiotic",
};
/** Verbs a named medicine follows: "take Crocin", "gave Pan 40", "start Telma". */
const GIVE_VERBS = ["take", "takes", "taking", "gave", "give", "given", "start", "started", "continue", "stop", "add", "added", "prescribed", "prescribe", "use"];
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
  // Fillers a speaker leaves in: "uh so the doctor said um white tablet".
  "um", "uh", "umm", "so", "okay", "ok", "like", "well", "me", "gave", "give", "prescribed", "tablets", "pills",
]);

const FREQ_WORDS = ["once", "twice", "thrice"];
const TIME_OF_DAY = ["morning", "afternoon", "noon", "evening", "night", "bedtime", "bed"];
const SENTINEL = ","; // commas are tokens, so a list stays a list
void SENTINEL;
const SPAN_UNITS = ["day", "days", "week", "weeks", "month", "months"];
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-fifth", "thirtieth"];
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** Lower-case words; keeps digits and "x-ray", "1/2". */
export function tokenizeEn(text: string): string[] {
  const tokens = text
    .toLowerCase()
    // Speech recognition slips: "tablet's evening", "tab let", "green table".
    .replace(/\b(tablet|pill|capsule|tablets|pills|capsules)'s\b/g, "$1")
    .replace(/\btab let\b/g, "tablet")
    // "Follow 650", "Dollo 650": speech-to-text for Dolo 650.
    .replace(/\$\s*650\b/g, "dolo 650")
    .replace(/\b(follow|dollo|dola|dolo|polo|dolor|tolo|doll o|dollar|dollars|dolla|dhollo|dholo|the low|delo|dulo|tolo|solo|dollo's)\s*-?\s*(650|six fifty|six hundred and fifty|six hundred fifty)\b/g, "dolo 650")
    .replace(/\b(dolo|dollo|dollar) (six fifty|six hundred and fifty)\b/g, "dolo 650")
    .replace(/\b650 dollars?\b/g, "dolo 650")
    .replace(new RegExp(`\\b(${["white", "pink", "yellow", "red", "blue", "green", "orange", "brown", "black", "purple"].join("|")}) (table|tab)\\b`, "g"), "$1 tablet")
    .replace(/,/g, " , ")
    .replace(/[^a-z0-9/'\-, ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  // "the tablet tablet": a word said twice is one word.
  return tokens.filter((t, i) => !(i > 0 && t === tokens[i - 1] && HEADS.includes(t)));
}

/** True when the words are mostly English letters (no Malayalam script). */
export function isEnglishText(text: string): boolean {
  // Any Malayalam at all means the Malayalam reader: "sugar test ഉം blood test ഉം"
  // is Malayalam with English words in it, not English.
  return /[A-Za-z]/.test(text) && !/[\u0D00-\u0D7F]/.test(text);
}

function sentencesEn(text: string): string[] {
  return text
    // One long spoken sentence: "…before food and stop the yellow tablet and the Dolo…".
    .replace(/,?\s+and\s+(?=(stop (the|taking)|stopped the|discontinue the|don't take|do not take|no more the|the (white|pink|yellow|red|blue|green|orange|brown|black|purple)\b|take the|also|to come|come back|dolo)\b)/gi, ". ")
    .split(/[.;!?\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "in the morning", "at night", or "morning and night": reads naturally when said back. */
function todPhrase(words: string[]): string {
  if (words.length > 1) return words.join(" and ");
  const w = words[0];
  return w === "night" || w === "bedtime" || w === "noon" ? `at ${w}` : w === "bed" ? "at bedtime" : `in the ${w}`;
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
  const withTime = (f: string) => (tod.length > 0 && !/(a day|daily|every day)$/.test(f) ? `${f} ${todPhrase(tod)}` : f);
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
    const span = tokens.slice(first, last + 1);
    // "morning and night", but "morning and one at night" → "morning and night".
    const words = [...new Set(span.filter((t) => TIME_OF_DAY.includes(t)))];
    if (words.length === 1) return todPhrase(words);
    return span.every((t) => TIME_OF_DAY.includes(t) || ["and", ",", "every", "at", "in", "the"].includes(t))
      ? span.join(" ")
      : words.join(" and ");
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
  if (/ (stop|stopped|discontinue|discontinued|no more|don't take|do not take|not needed|no longer|don't need|dont need|no need) /.test(text)) return "stopped";
  if (saysNoChange(text)) return "continued";
  if (/ (reduce|reduced|increase|increased|change|changed|halve|halved|cut down|cut|doubled|double|made half|made it|lowered|raised|now it is|now it's|now) /.test(text)) return "changed";
  if (/ (continue|continues|continued|continuing|same as before|as before|same|keep|keep taking) /.test(text)) return "continued";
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
    // "on the fifteenth", "on the first of next month", "on the 20th".
    if (t === "on" && tokens[i + 1] === "the" && (ORDINALS.includes(tokens[i + 2]) || /^\d{1,2}(st|nd|rd|th)?$/.test(tokens[i + 2] ?? ""))) {
      const tail = tokens[i + 3] === "of" && tokens[i + 4] === "next" && tokens[i + 5] === "month" ? " of next month" : "";
      return `on the ${tokens[i + 2]}${tail}`;
    }
    // "after the test results", "after the reports".
    if (t === "after" && tokens[i + 1] === "the" && /^(test|results?|reports?)$/.test(tokens[i + 2] ?? "")) {
      return tokens.slice(i, i + (tokens[i + 3] && /^(results?|reports?)$/.test(tokens[i + 3]) ? 4 : 3)).join(" ");
    }
    // "tomorrow" is a visit only with a visit word: "can you call tomorrow?" is not.
    if (t === "tomorrow" && tokens.some((w) => /^(come|coming|back|visit|see|review|checkup|appointment|doctor)$/.test(w))) return "tomorrow";
  }
  return null;
}

/** Every test she names: "a urine test and a cholesterol test", "an echo and an ultrasound". */
function findTestsEn(tokens: string[]): string[] {
  const out: string[] = [];
  tokens.forEach((t, i) => {
    if ((t === "test" || t === "tests" || t === "scan") && !/^(results?|reports?)$/.test(tokens[i + 1] ?? "")) {
      const before = tokens[i - 1];
      const two = tokens[i - 2];
      // "fasting sugar test", "HbA1c test", "blood test".
      if (before && !DETERMINERS.includes(before) && !STOP.has(before) && before !== "and") {
        out.push(two && /^(fasting|full|complete|lipid)$/.test(two) ? `${two} ${before} ${t}` : `${before} ${t}`);
      } else if (t === "scan") out.push("scan");
    }
    if (["ecg", "x-ray", "xray", "ultrasound", "echo", "mri", "ct"].includes(t) && tokens[i + 1] !== "test") out.push(t === "xray" ? "x-ray" : t);
  });
  return [...new Set(out)];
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
    if (!strength || !/^[a-z]{3,}$/.test(w)) continue;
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

/** Brand names found by "take X" in the current sentence. */
const brandAt = new Set<string>();
/** "the pressure one", "the one for sugar": her description, used as the name. */
const describedAt = new Set<string>();
const COMMON = new Set(["the", "a", "an", "my", "it", "this", "that", "one", "two", "all", "any", "same", "medicine", "tablet", "tablets", "rest", "care", "food", "water", "more", "them", "these", "those"]);
function isBrand(t: string | undefined): boolean {
  return t !== undefined && /^[a-z]{3,}$/.test(t) && !COMMON.has(t) && !STOP.has(t) && !HEADS.includes(t) && !TIME_OF_DAY.includes(t) && !(t in NUMBERS) && !DETERMINERS.includes(t) && !ALL_OF_THEM.includes(t);
}

function nameAndDose(tokens: string[]): { name: string; dose: string | null; ambiguous: boolean } | null {
  const described = [...describedAt].find((d) => tokens.join(" ").includes(d));
  if (described) return { name: `the ${described}`, dose: null, ambiguous: false };
  const brand = tokens.findIndex((t) => brandAt.has(t));
  if (brand !== -1) {
    const count = tokens[brand - 1];
    return { name: tokens[brand], dose: count && (count in NUMBERS || isHalf(count)) ? count : null, ambiguous: false };
  }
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
  return { name: [...mods, SINGULAR[tokens[h]] ?? tokens[h]].join(" "), dose, ambiguous };
}

export function extractEnglish(transcript: string): VisitRecord {
  brandAt.clear();
  describedAt.clear();
  const record: VisitRecord = { ...emptyRecord, medicines: [], tests: [], dominantLanguage: "en" };
  let index = 0;
  for (const sentence of sentencesEn(transcript)) {
    const tokens = tokenizeEn(sentence);

    const tests = findTestsEn(tokens);
    for (const test of tests) if (!record.tests.includes(test)) record.tests.push(test);
    const test = tests[0] ?? null;
    const next = findNextVisitEn(tokens);
    if (next) record.nextVisitRaw = next;

    if (mentionsSymptom(sentence)) (record.mentions ??= []).push(sentence.trim());
    let segs = segmentsEn(tokens, namedAt(tokens));
    // "The pressure one, evening", "the one for sugar", "the bitter one", "the one in
    // the strip", "the one I take for pain": her description is the name.
    if (segs.length === 0) {
      const m = sentence.toLowerCase().match(/\bthe ((?:[a-z]+ ){0,2}one(?: (?:for|in|i take for|i take|that|from|with)(?: my| the| a)? [a-z]+(?: [a-z]+)?)?)\b/);
      const desc = m?.[1].replace(/\s+(at \w+|in the (morning|afternoon|evening)|after (lunch|food|dinner|breakfast|meals?)|before \w+|twice|once|daily|every|morning|evening|night|noon|bedtime)\b.*$/, "").trim();
      if (desc && !/^(one|this one|that one|no one|any one|each one|every one|same one)$/.test(desc) && !/^(\d+|two|three|four) /.test(desc)) {
        describedAt.add(desc);
        segs = [tokens];
      }
    }
    // "Take Crocin twice a day": no tablet word, but a name right after "take"
    // with a frequency, food or time word in the sentence. Kept as she said it.
    if (segs.length === 0) {
      const v = tokens.findIndex((t, i) => GIVE_VERBS.includes(t) && isBrand(tokens[i + 1]));
      if (v !== -1 && (findFrequencyEn(tokens) || findFoodEn(tokens))) {
        const strength = /^\d+(mg)?$/.test(tokens[v + 2] ?? "") ? ` ${tokens[v + 2]}` : "";
        segs = [[...tokens.slice(0, v + 1), `${tokens[v + 1]}${strength}`, ...tokens.slice(v + 2 + (strength ? 1 : 0))]];
        brandAt.add(`${tokens[v + 1]}${strength}`);
      }
    }
    if (segs.length === 0 && !test && !next && !mentionsSymptom(sentence) && !isFiller(sentence)) {
      (record.notes ??= []).push(sentence.trim());
    }
    for (const seg of segs) {
      const read = nameAndDose(seg);
      if (!read) continue;
      // "three tablets" (a summary before naming them), "same tablets": no tablet of its own.
      const bare = read.name === "tablet" || read.name === "pill" || read.name === "medicine" || read.name === "capsule";
      if (bare && (/(tablets|pills|medicines|capsules)\b/.test(seg.join(" ")) && !/\b(tablet|pill|medicine|capsule)\b/.test(seg.join(" ")))) {
        (record.notes ??= []).push(sentence.trim());
        continue;
      }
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
      // "was night, now it is morning", "was one, now half": the new one is what she takes.
      const nowAt = seg.lastIndexOf("now");
      if (status === "changed" && nowAt !== -1) {
        const after = seg.slice(nowAt + 1);
        const before = seg.slice(0, nowAt);
        medicine.frequency = findFrequencyEn(after) ?? medicine.frequency;
        const half = after.find((t) => isHalf(t));
        const n = after.find((t) => isNumber(t));
        if (half || n) medicine.dose = half ? "half" : n!;
        medicine.previousDose = findFrequencyEn(before) ?? before.find((t) => isNumber(t) || isHalf(t)) ?? null;
      }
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

  // "two times, sorry, three times", "no, actually three times": the correction counts.
  // "once, not twice": what follows "not" is the wrong one.
  const not = tokens.lastIndexOf("not");
  if (not !== -1 && findFrequencyEn(tokens.slice(not + 1, not + 4))) {
    // Drop "not" and the wrong count after it; what's left is the answer.
    let end = not + 1;
    while (end < tokens.length && end < not + 4 && tokens[end] !== ",") end += 1;
    const rest = findFrequencyEn([...tokens.slice(0, not), ...tokens.slice(end)]);
    if (rest) return { kind: "frequency", value: rest };
  }
  let fix = -1;
  tokens.forEach((t, i) => { if (["sorry", "actually", "no", "correction", "rather"].includes(t)) fix = i; });
  if (fix !== -1 && fix < tokens.length - 1) {
    const after = findFrequencyEn(tokens.slice(fix + 1));
    if (after) return { kind: "frequency", value: after };
  }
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
  let tokens = tokenizeEn(answer);
  // "before food, sorry, after food", "after, no, before": the correction counts.
  let fix = -1;
  tokens.forEach((t, i) => { if (["sorry", "actually", "no", "correction", "rather"].includes(t)) fix = i; });
  if (fix !== -1 && /\b(before|after|empty|with)\b/.test(tokens.slice(fix + 1).join(" "))) tokens = tokens.slice(fix + 1);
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
    if (/(കഴിച്ചു|കഴിച്ച്|കഴിച്ചല്ലോ|കഴിച്ചതേ|കഴിച്ചതാ|കഴിച്ചത്)/.test(ml)) return true;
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
  // "the white tablet", but "Telma 40", "Crocin": a name she said needs no "the".
  const generic = HEADS.some((h) => name.toLowerCase().split(" ").includes(h)) || / one$/.test(name);
  if (!isEnglishText(name) || /^(the|my|your|her|his)\b/i.test(name)) return name;
  return generic ? `the ${name}` : name.replace(/^[a-z]/, (c) => c.toUpperCase());
}
