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
  FOOD_BEFORE,
  FOOD_AFTER,
  HALF,
  MEDICINE_HEADS,
  NEXT_MARKER,
  NEXT_MARKERS,
  NEXT_UNITS,
  NUMBER_WORDS,
  STATUS_STEMS,
  saysNoChange,
  saysReduced,
  TEST_MARKERS,
  TIMES_MARKER,
  TIME_OF_DAY,
  ANY_MORE,
  COLOURS,
  STOP_WORDS,
  WAS_MARKER,
  isTimesWord,
  isNegatedTimes,
  isFiller,
  mentionsSymptom,
  colourOf,
  POINTERS,
  FRACTIONS,
  whenKind,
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

/** Split on sentence enders, keeping Malayalam danda and the ASCII full stop. */
function sentences(text: string): string[] {
  return text
    .split(/[.।?!\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A sentence's comma-separated clauses. */
function clauses(sentence: string): string[] {
  return sentence
    .split(/[,:]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Words that describe a dose or a time, never part of a tablet's name: "മൂന്ന് നേരം ഇൻസുലിൻ" is not "നേരം ഇൻസുലിൻ". */
function notAName(t: string | undefined): boolean {
  if (!t) return true;
  return (
    isTimesWord(t) || isNumberWord(t) || isHalf(t) || FRACTIONS.includes(t) || isCount(t) ||
    TIME_OF_DAY.some((w) => t.startsWith(w)) || FOOD_BEFORE.some((w) => t.startsWith(w)) ||
    FOOD_AFTER.some((w) => t.startsWith(w)) || /^(മാത്രം|സോറി|ശേഷം|തന്നെ|പിന്നെ|കഴിക്കണം|യൂണിറ്റ്)/.test(t) ||
    /(ക്ക്|ഴ്ച|ദിവസം|ദിവസത്തേക്ക്)$/.test(t)
  );
}

const isNumberWord = (t: string | undefined) =>
  t !== undefined && Object.keys(NUMBER_WORDS).some((n) => t.startsWith(n));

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
      (Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n)) || before.startsWith(HALF) || isHalf(before));
    // "പുതിയ മരുന്ന് ഒരു ഗുളിക", "വെള്ള ഗുളിക അര ഗുളിക": a number between two
    // heads is the dose of the first, not a second medicine. Unless the first
    // ends in "-ും" (and): "ഒരു ഗുളികയും ഒരു സിറപ്പും" is two.
    const listed = tokens[heads[k - 1]].endsWith("ും");
    if (beforeIsNumber && h - 2 === heads[k - 1] && !listed) continue;
    let start = h - 1 > heads[k - 1] && !beforeIsNumber && !notAName(before) ? h - 1 : h;
    // "… രണ്ടു നേരം വെള്ള ഗുളിക എടുക്കാനും മൂന്നു നേരം മഞ്ഞ ഗുളിക": a count
    // said just before a tablet's name is that tablet's, not the previous one's.
    const t1 = tokens[start - 1];
    const t2 = tokens[start - 2];
    // Only when she is clearly saying counts before names: an "and" ("-ും",
    // "എടുക്കാനും") closes the previous tablet, or the previous tablet itself
    // had its count in front ("രണ്ടു നേരം വെള്ള ഗുളിക"). Otherwise the count
    // follows its tablet: "വെള്ള ഗുളിക ഒരു നേരമാക്കി പിങ്ക് ഗുളിക നിർത്തി".
    const between = tokens.slice(heads[k - 1] + 1, Math.max(heads[k - 1] + 1, start - 2));
    const prevStart = starts[starts.length - 1];
    const prevHasCountBefore = tokens.slice(prevStart, heads[k - 1]).some((t, i, arr) => isTimesWord(t.replace(/^(ഒന്ന്|ഒരു|രണ്ടു|രണ്ട്|മൂന്നു|മൂന്ന്|നാല്)/, "")) && (isNumberWord(t) || isNumberWord(arr[i - 1])));
    const countsFirst = between.some((t) => t.endsWith("ും")) || prevHasCountBefore;
    if (countsFirst && t1 !== undefined && start - 1 > heads[k - 1]) {
      if (isTimesWord(t1) && t2 !== undefined && start - 2 > heads[k - 1] && isNumberWord(t2)) start -= 2;
      else if (isTimesWord(t1.replace(/^(ഒന്ന്|ഒരു|രണ്ടു|രണ്ട്|മൂന്നു|മൂന്ന്|നാല്)/, "")) && isNumberWord(t1)) start -= 1;
    }
    starts.push(start);
  }
  return starts.map((s, k) => tokens.slice(s, starts[k + 1] ?? tokens.length));
}

function findStatus(sentence: string): Medicine["status"] {
  const text = sentence.toLowerCase();
  const words = tokenize(sentence);
  // "നിർത്താൻ പറഞ്ഞില്ല" (wasn't told to stop), "നിർത്തിയില്ല", "നിർത്തണ്ട" (don't stop):
  // a stop with a "not" is the opposite. Read it as still taking it; Orma still asks.
  if (stopIsNegated(words)) return "continued";
  if (words.includes(ANY_MORE) && words.some((w) => STOP_WORDS.includes(w))) return "stopped";
  if (saysNoChange(text)) return "continued";
  if (saysReduced(words)) return "changed";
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
    // A number in front of the head is a dose, not part of the name; "ഈ"/"ആ"
    // (this/that) only point at it.
    const modifierIsNumber =
      modifier !== null && (modifier in NUMBER_WORDS || isHalf(modifier) || POINTERS.includes(modifier) || notAName(modifier));
    return modifierIsNumber || modifier === null ? tokens[i] : `${modifier} ${tokens[i]}`;
  }
  return null;
}

type DoseReading = {
  dose: string | null;
  frequency: string | null;
  ambiguous: boolean;
  /** "അഞ്ച് ദിവസത്തേക്ക്": for how long, as she said it. */
  duration?: string | null;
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
  let duration: string | null = null;

  for (let ti = 0; ti < tokens.length; ti += 1) {
    const token = tokens[ti];
    if (nameTokens.has(token)) continue;
    // "വേറെ ഒരു ചുവന്ന ഗുളിക": ഒരു in front of a name is "a", not a dose.
    // Only "ഒരു ഗുളിക" (right before the tablet word) is "one tablet".
    if (token === "ഒരു" && !isHead(tokens[ti + 1] ?? "")) continue;

    // "അഞ്ച് ദിവസത്തേക്ക്" (for five days): a course length, not a dose.
    const nextTok = tokens[ti + 1] ?? "";
    if (isNumberWord(token) && /^(ദിവസ|ആഴ്ച|മാസ)/.test(nextTok)) {
      duration = `${token} ${nextTok}`;
      ti += 1;
      continue;
    }
    // "പത്ത് യൂണിറ്റ്" (ten units): insulin, a dose as said.
    if (isNumberWord(token) && /^(യൂണിറ്റ|unit)/i.test(nextTok)) {
      dose = `${token} ${nextTok}`;
      ti += 1;
      continue;
    }
    // "ഒന്നര" (one and a half), "കാൽ" (quarter): a dose.
    if (FRACTIONS.includes(token)) {
      dose = token;
      continue;
    }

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
    if (remainder.startsWith(TIMES_MARKER) || remainder.startsWith("പ്രാവശ്യ")) {
      frequency = token;
    } else if (remainder.startsWith(COUNT_MARKER)) {
      dose = token;
    } else if (remainder === "" || remainder === "്") {
      // Bare number. Could be either. Flag it. Except "ഒരു", which is also
      // "a": "ഒരു വെള്ള ഗുളിക" is "a white tablet", not a question.
      dose = token;
      if (token !== "ഒരു") ambiguous = true;
    }
  }

  // Separated form: "രണ്ട് നേരം" across two tokens.
  // The times word that has a number in front ("ചുവന്ന നേരം ഗുളിക ഒരു നേരം":
  // recognition can add a stray "നേരം"; the counted one is the real one).
  const counted = tokens.findIndex((t, i) => isTimesWord(t) && !isNegatedTimes(t) && i > 0 && isNumberWord(tokens[i - 1]));
  const timesIndex = counted !== -1 ? counted : tokens.findIndex(isTimesWord);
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

  return { dose, frequency, ambiguous, duration };
}

/** Every time of day she said, in her order: "രാവിലെ", or "morning night". */
function findTiming(sentence: string): string | null {
  const found = TIME_OF_DAY.map((t) => ({ t, at: sentence.indexOf(t) }))
    .filter((x) => x.at !== -1)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.t);
  return found.length > 0 ? found.join(" ") : null;
}

/** Before/after food if she said it in her first turn (still asked about later). */
function findFood(sentence: string): { food: string; kind: "before" | "after" } | null {
  const phrase = FOOD_PHRASES.find((p) => sentence.includes(p));
  if (phrase) return { food: phrase, kind: phrase === FOOD_PHRASES[1] ? "before" : "after" };
  // "ഭക്ഷണത്തിനു ശേഷം", "ഭക്ഷണത്തിന് മുന്നേ": the food word and the word after it.
  const tokens = tokenize(sentence);
  const i = tokens.findIndex((t) => t.startsWith("ഭക്ഷണ"));
  if (i === -1 || !tokens[i + 1]) return null;
  const next = tokens[i + 1];
  const before = FOOD_BEFORE.some((w) => next.startsWith(w));
  const after = FOOD_AFTER.some((w) => next.startsWith(w));
  if (before === after) return null;
  return { food: `${tokens[i]} ${next}`, kind: before ? "before" : "after" };
}

/** Every test in the clause: "sugar test ഉം blood test ഉം" is two. */
function findTests(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const marker = TEST_MARKERS.find((m) => tokens[i].startsWith(m));
    if (!marker) continue;
    const modifier = i > 0 ? tokens[i - 1] : null;
    const isTest = (t: string) => TEST_MARKERS.some((m) => t.startsWith(m));
    out.push(modifier && modifier !== "ഒരു" && !isTest(modifier) ? `${modifier} ${tokens[i]}` : tokens[i]);
  }
  return out;
}

function findNextVisit(tokens: string[]): string | null {
  // "നാളെ" (tomorrow), "മറ്റന്നാൾ" (day after tomorrow), with "വരണം"/"കാണണം".
  const soon = tokens.findIndex((t) => /^(നാളെ|മറ്റന്നാൾ|മറ്റന്നാള്)/.test(t));
  if (soon !== -1 && tokens.some((t) => /^(വര|കാണ|ചെല്ല|പോക)/.test(t))) return tokens[soon];
  // "പത്താം തീയതി" (the tenth): a date she said, kept as said.
  const d = tokens.findIndex((t) => t.startsWith("തീയതി") || t.startsWith("തിയതി"));
  if (d > 0) return `${tokens[d - 1]} ${tokens[d]}`;
  // "അടുത്ത മാസം" — next month.
  const i = tokens.findIndex((t) => NEXT_MARKERS.some((m) => t.startsWith(m)));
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
        // Same name twice with different details ("വെള്ള ഗുളിക രണ്ടു നേരം",
        // "വേറൊരു വെള്ള ഗുളിക മൂന്നു നേരം"): two tablets. No either/or question,
        // whose answer would overwrite one with the other; each is asked about
        // by her name plus what she said about it.
        if (a.spokenName === b.spokenName) {
          const detail = a.frequency ?? a.dose;
          if (detail) a.label = `${a.spokenName} ${detail}`;
          // She said how often each one is taken: asking "how many times a day?"
          // about "white tablet, twice a day" again would be silly. Food is still asked.
          if (a.frequency) a.confirmation = "confirmed";
          continue;
        }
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
  // "ഡോളർ 650", "dollar 650", "$650": speech-to-text for Dolo 650.
  transcript = transcript
    .replace(/\$\s*650/g, "ഡോളോ 650")
    .replace(/(ഡോളർ|ഡോളറ്|ഡോലോ|ഡോളൊ|ഡോളോ|dollar|dollo|dolo)\s*-?\s*650/gi, "ഡോളോ 650");

  const record: VisitRecord = {
    ...emptyRecord,
    medicines: [],
    tests: [],
    dominantLanguage: dominantLanguage(transcript),
  };

  let index = 0;
  const bareClause = new Map<Medicine, string>();
  // Named in a list ("ഗുളികയും സിറപ്പും"): two things, even with no details yet.
  const listedRows = new Set<Medicine>();
  let carry: Medicine | null = null;
  for (const sentence of sentences(normalizeMl(transcript))) {
    // "ബാക്കി ഗുളികകളെല്ലാം മാറ്റാൻ പറഞ്ഞു. നിർത്തിക്കോളാൻ.": a sentence that is
    // only a stop or a change is about the tablet just before it.
    const only = tokenize(sentence);
    if (carry && !only.some(isHead) && findStatus(sentence) !== "new" && findTests(only).length === 0 && !findNextVisit(only) && only.length <= 4) {
      const st = findStatus(sentence);
      carry.status = st;
      if (st === "stopped") carry.dose = null;
      continue;
    }
    // The medicine the last clause was about: a clause after a comma that names
    // no tablet ("…, നിർത്താൻ പറഞ്ഞു") is still about it.
    let last: Medicine | null = null;
    let lastWas = false;
    // "പച്ച, വെള്ള, പിങ്ക് ഗുളിക": colours waiting for the ഗുളിക they share.
    let colours: string[] = [];
    // "മൂന്നു ഗുളിക തന്നു: വെള്ള രാവിലെ, പിങ്ക് ഉച്ചയ്ക്ക്": a count of tablets,
    // then each one by colour. The colour clauses become the rows.
    let group: Medicine | null = null;
    // "dose കൂട്ടി, ഇനി രണ്ട് tablet": a change said before the tablet it's about.
    let pending: Medicine["status"] | null = null;

    for (const clause of clauses(sentence)) {
      // "ഓറഞ്ച് ഗുളിക ഗുളിക": recognition repeats a word; one tablet, not two.
      const sentenceTokens = tokenize(clause).filter((t, i, all) => i === 0 || t !== all[i - 1]);

      // How she feels is kept word for word and flagged, never interpreted.
      if (mentionsSymptom(clause)) (record.mentions ??= []).push(clause);

      const tests = findTests(sentenceTokens);
      for (const test of tests) if (!record.tests.includes(test)) record.tests.push(test);
      const next = findNextVisit(sentenceTokens);
      if (next) record.nextVisitRaw = next;

      let segments = medicineSegments(sentenceTokens).filter((t) => findName(t));
      // "മെറ്റ്ഫോർമിൻ 500": a word followed by a strength is a medicine she named.
      if (segments.length === 0) {
        const named = namedWithStrength(sentenceTokens);
        if (named) {
          index += 1;
          const m: Medicine = {
            id: `m${index}`,
            spokenName: named.name,
            dose: named.strength,
            frequency: readDose(sentenceTokens, named.name).frequency ?? findTiming(clause),
            status: findStatus(clause),
            confirmation: "unconfirmed",
            reasks: 0,
            food: findFood(clause)?.food ?? null,
            foodKind: findFood(clause)?.kind ?? null,
            foodConfirmation: "unconfirmed",
            foodReasks: 0,
          };
          record.medicines.push(m);
          last = m;
          continue;
        }
      }

      if (segments.length === 0) {
        if (sentenceTokens.length > 0 && sentenceTokens.length <= 2 && sentenceTokens.every((t) => COLOURS.includes(t)) && !group) {
          colours.push(...sentenceTokens);
          continue;
        }
        const named = sentenceTokens.map(colourOf).filter((c): c is string => Boolean(c));
        if (group && named.length > 0) {
          const rest = sentenceTokens.filter((t) => !colourOf(t));
          const reading = readDose(rest, null);
          const timing = findTiming(clause);
          const food = findFood(clause);
          const status = findStatus(clause) !== "new" ? findStatus(clause) : group.status;
          for (const c of named) {
            index += 1;
            const row: Medicine = {
              id: `m${index}`,
              spokenName: `${c} ${group.spokenName}`,
              dose: status === "stopped" ? null : reading.dose,
              frequency: reading.frequency ?? timing,
              status,
              confirmation: "unconfirmed",
              reasks: 0,
              food: food?.food ?? null,
              foodKind: food?.kind ?? null,
              foodConfirmation: "unconfirmed",
              foodReasks: 0,
            };
            record.medicines.push(row);
          }
          record.medicines = record.medicines.filter((m) => m !== group);
          continue;
        }
        if (!last && findStatus(clause) !== "new") {
          pending = findStatus(clause);
          continue;
        }
        const used = last ? attach(last, sentenceTokens, clause, lastWas) : false;
        // Anything else she said is kept, word for word, so nothing is lost.
        if (!used && tests.length === 0 && !next && !mentionsSymptom(clause) && !isFiller(clause)) {
          (record.notes ??= []).push(clause);
        }
        continue;
      }

      for (const tokens of segments) {
        const segment = tokens.join(" ");
        let name = findName(tokens)!;
        // "നീലയും ചുവപ്പും ഗുളിക": colours joined by "-ും" (and) share the
        // tablet word. Each becomes its own row; "-ും" is dropped from the name.
        const ti = tokens.findIndex(isHead);
        const mod = tokens[ti - 1];
        const modColour = mod ? colourOf(mod) : null;
        if (modColour && mod !== modColour) {
          for (let j = ti - 2; j >= 0 && colourOf(tokens[j]); j -= 1) colours.unshift(colourOf(tokens[j])!);
          name = `${modColour} ${tokens[ti]}`;
        }
        // "ഗുളികയും സിറപ്പും" (a tablet and a syrup): the name without "and".
        const listed = /ും$/.test(name);
        name = withoutAnd(name);
        const status = findStatus(segment);
        const reading = readDose(tokens, name);
        const timing = findTiming(segment);
        const food = findFood(segment);
        // A number right before the tablet word ("രണ്ട് ഗുളിക") is a count.
        const before = tokens[tokens.findIndex(isHead) - 1];
        const ambiguous = reading.ambiguous && !(isNumberWord(before) && before === reading.dose);

        const make = (spokenName: string): Medicine => {
          index += 1;
          const medicine: Medicine = {
            id: `m${index}`,
            spokenName,
            dose: status === "stopped" ? null : reading.dose,
            frequency: reading.frequency ?? timing,
            duration: reading.duration ?? null,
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
          // Once a week, or only when needed: "how many times a day?" doesn't apply.
          const when = whenKind(segment);
          if (when && status !== "stopped") {
            medicine.when = when;
            medicine.frequency = whenPhrase(tokens, when) ?? medicine.frequency;
            medicine.confirmation = "confirmed";
            medicine.ambiguity = undefined;
          }
          // A stop with a "not" ("നിർത്താൻ പറഞ്ഞില്ല"): speech recognition once
          // heard "പറഞ്ഞില്ല" for "പറഞ്ഞു". Never decide that from one word: ask.
          if (stopIsNegated(tokenize(segment))) medicine.ambiguity = "stop_or_continue";
          record.medicines.push(medicine);
          return medicine;
        };

        // The colours said before this tablet share its word: "പച്ച ഗുളിക", …
        const nameParts = name.split(" ");
        if (colours.length > 0 && nameParts.length === 2 && COLOURS.includes(nameParts[0])) {
          for (const c of colours) make(`${c} ${nameParts[1]}`);
        }
        colours = [];
        last = make(name);
        if (pending && last.status === "new") {
          last.status = pending;
          if (pending === "stopped") last.dose = null;
          pending = null;
        }
        lastWas = segment.includes(WAS_MARKER);
        // A bare "ഗുളിക" / "മരുന്ന്" with nothing but a count may be a group
        // whose colours follow.
        group = !name.includes(" ") ? last : null;
        bareClause.set(last, clause);
        carry = last;
        if (listed) listedRows.add(last);
      }
    }
  }

  // "മരുന്ന് തന്നു" (gave medicine), "അഞ്ച് ഗുളിക തന്നു" (gave five tablets):
  // a bare tablet word with nothing about it is not a row. Her words become a
  // note, and Orma asks which tablets.
  record.medicines = record.medicines.filter((m) => {
    const bare = !m.spokenName.includes(" ") && isHead(m.spokenName) && !listedRows.has(m);
    // "ഗുളിക നിർത്തിയോ എന്ന് ഓർമ്മയില്ല" (don't remember if it was stopped): unsure
    // which tablet and what happened. A note, and Orma asks which tablets.
    const unsure = /(ഓർമ്മയില്ല|ഓർമയില്ല|അറിയില്ല)/.test(bareClause.get(m) ?? "");
    const says = !unsure && (m.frequency || m.foodKind || m.status !== "new" || (m.dose && !isNumberWord(m.dose)));
    if (!bare || says) return true;
    const clause = bareClause.get(m);
    if (clause && !isFiller(clause)) (record.notes ??= []).push(clause);
    return false;
  });

  // "രണ്ടു വെള്ള ഗുളികകൾ തന്നു" (he gave two white tablets) after naming each
  // one is a summary, not a third tablet.
  const singular = (n: string) => n.replace(/കൾ$/, "").replace(/കള$/, "");
  record.medicines = record.medicines.filter(
    (m) => !(/കൾ$|കള$/.test(m.spokenName) && record.medicines.some((o) => o !== m && o.spokenName === singular(m.spokenName))),
  );

  record.medicines = mergeRepeats(record.medicines);
  markCollisions(record.medicines);
  return record;
}

/**
 * A clause after a comma that names no tablet adds to the one before it:
 * "മഞ്ഞ ഗുളിക ഇനി കഴിക്കണ്ട, നിർത്താൻ പറഞ്ഞു" (stopped),
 * "വെള്ള ഗുളിക കുറച്ചു, ഇനി അര മതി" (changed, half),
 * "പിങ്ക് ഗുളിക ഒരെണ്ണം ആയിരുന്നു, ഇപ്പോൾ രണ്ടെണ്ണമാക്കി മാറ്റി" (was one, now two).
 */
function attach(m: Medicine, tokens: string[], clause: string, wasBefore: boolean): boolean {
  const status = findStatus(clause);
  const { dose, frequency } = readDose(tokens, null);
  const timing = findTiming(clause);
  const food = findFood(clause);
  if (status === "new" && !dose && !frequency && !timing && !food) return false;

  // "ഇനി ഒരു നേരം മതി, മുൻപ് രണ്ടു നേരം ആയിരുന്നു": the later clause is the old value.
  if (clause.includes(WAS_MARKER) && !wasBefore && status !== "stopped") {
    m.status = "changed";
    m.previousDose = dose ?? m.previousDose ?? null;
    m.ambiguity = undefined;
    return true;
  }

  if (status === "stopped") {
    m.status = "stopped";
    m.dose = null;
    m.ambiguity = undefined;
    return true;
  }
  if (status === "changed" || wasBefore) {
    // What she said first was the old value; this clause is the new one.
    if (dose) {
      m.previousDose = m.dose;
      m.dose = dose;
    }
    if (frequency || timing) m.frequency = frequency ?? timing;
    m.status = "changed";
    m.ambiguity = undefined;
  } else {
    if (dose && !m.dose) m.dose = dose;
    if ((frequency || timing) && !m.frequency) m.frequency = frequency ?? timing;
  }
  if (food && !m.foodKind) {
    m.food = food.food;
    m.foodKind = food.kind;
  }
  return true;
}

/**
 * A medicine she names with its strength: "മെറ്റ്ഫോർമിൻ 500", "Metformin 500 mg".
 * The name is her word as said; Orma never looks it up.
 */
function namedWithStrength(tokens: string[]): { name: string; strength: string } | null {
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    const word = tokens[i];
    const num = tokens[i + 1];
    if (!/^\d{2,4}$/.test(num) && !/^\d+(mg|mcg|ml)$/i.test(num)) continue;
    if (/^\d/.test(word) || isNumberWord(word) || isHead(word) || isTimesWord(word)) continue;
    if (TIME_OF_DAY.some((t) => word.startsWith(t)) || COLOURS.includes(word) || word.length < 4) continue;
    const unit = tokens[i + 2] && /^(mg|mcg|ml|എംജി|മില്ലിഗ്രാം)$/i.test(tokens[i + 2]) ? ` ${tokens[i + 2]}` : "";
    return { name: word, strength: `${num}${unit}` };
  }
  return null;
}

/** "വെള്ള ഗുളിക രണ്ടുനേരം. ആ വെള്ള ഗുളിക രണ്ടുനേരം തന്നെ." is one tablet, said twice. */
function mergeRepeats(medicines: Medicine[]): Medicine[] {
  const out: Medicine[] = [];
  const fits = (a: string | null | undefined, b: string | null | undefined) => !a || !b || a === b;
  for (const m of medicines) {
    const same = out.find(
      (o) => o.spokenName === m.spokenName && o.status === m.status && fits(o.dose, m.dose) && fits(o.frequency, m.frequency),
    );
    if (!same) {
      out.push(m);
      continue;
    }
    same.dose ??= m.dose;
    same.frequency ??= m.frequency;
    if (!same.foodKind && m.foodKind) {
      same.food = m.food;
      same.foodKind = m.foodKind;
    }
  }
  // Ids stay in order so the questions run as she said them.
  return out.map((m, i) => ({ ...m, id: `m${i + 1}` }));
}

/** "ഗുളികയും" → "ഗുളിക", "സിറപ്പും" → "സിറപ്പ്": the word without "-ും" (and). */
function withoutAnd(name: string): string {
  // "ഗുളികയാണ്" (it is a tablet): the word without "is".
  return name.replace(/(യാണ്|ആണ്)$/, "").replace(/യും$/, "").replace(/ും$/, "്");
}

/** A stop word followed by a "not": "നിർത്താൻ പറഞ്ഞില്ല", "നിർത്തിയില്ല", "നിർത്തണ്ട", "stop ചെയ്യണ്ട". */
export function stopIsNegated(raw: string[]): boolean {
  const words = raw.map((w) => w.replace(/[.,!?।]+$/, ""));
  const i = words.findIndex((w) => w.startsWith("നിർത്ത") || w.startsWith("സ്റ്റോപ്പ") || w.toLowerCase() === "stop");
  if (i === -1) return false;
  return words.slice(i).some((w, k) => {
    // The "not" must be on the stop itself or on "said"/"did" ("നിർത്തിയില്ല",
    // "നിർത്താൻ പറഞ്ഞില്ല", "stop ചെയ്തില്ല"), not on "remember" ("ഓർമ്മയില്ല").
    if (/ില്ല$/.test(w) && /^(നിർത്ത|പറഞ്ഞ|ചെയ്ത|സ്റ്റോപ്പ)/.test(w)) return true;
    if (w === "ഇല്ല" && k <= 2) return true;
    // "നിർത്തണ്ട"/"നിർത്തേണ്ട": no need to stop. (Not "ഇനി കഴിക്കണ്ട", which is a stop.)
    return k === 0 && /(ണ്ട|േണ്ട)$/.test(w);
  });
}

/** Her words for a weekly or as-needed schedule: "ആഴ്ചയിൽ ഒരിക്കൽ ഞായറാഴ്ച", "വേദന ഉള്ളപ്പോൾ മാത്രം". */
function whenPhrase(tokens: string[], when: "weekly" | "as_needed"): string | null {
  const i = tokens.findIndex((t) =>
    when === "weekly" ? /^(ആഴ്ചയിൽ|ആഴ്ചയില്)/.test(t) : /^(ആവശ്യമുള്ളപ്പോൾ|ഉള്ളപ്പോൾ|ഉള്ളപ്പൊ|വരുമ്പോൾ)/.test(t),
  );
  if (i === -1) return null;
  const from = when === "weekly" ? i : Math.max(0, i - 1);
  return tokens.slice(from, Math.min(tokens.length, i + 3)).filter((t) => !isHead(t)).join(" ");
}
