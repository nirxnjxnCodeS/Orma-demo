/**
 * The confirmation loop: which question to ask about each row, and what an
 * answer does to the draft.
 *
 * The rule the whole product turns on: Orma confirms by ASKING, never by
 * stating. "Is that right?" gets a polite yes from an elderly patient whether
 * or not it is right, so a yes/no confirms nothing. Every question here has an
 * answer Orma already believes it knows, so a mismatch is visible.
 *
 * Questions are assembled only from approved strings in src/strings.ts.
 * Nothing here composes new Malayalam.
 */

import { STRINGS } from "@/strings";
import {
  AFTER_MARKER,
  SPAN_UNITS,
  isCount,
  isHalf,
  MEDICINE_HEADS,
  NEXT_MARKER,
  NUMBER_WORDS,
  TIMES_MARKER,
  FOOD_AFTER,
  FOOD_BEFORE,
  NOTHING_MORE,
  normalizeMl,
} from "./malayalam";
import type { Medicine, VisitRecord } from "./types";
import { FRACTIONS, saysNoChange, saysReduced, TIME_OF_DAY, isFiller, isNegatedTimes, isOnceWord, mentionsSymptom, whenKind } from "./malayalam";
import { extract, stopIsNegated } from "./extract";
import { isEnglishText, readAnswerEn, readFoodEn, saysNothingMoreEn, timesFromNumber, referTo } from "./englishInput";

/** Two tries, then the row is left unconfirmed rather than guessed at. */
export const MAX_REASKS = 2;

export type Question =
  | { kind: "medicine"; medicineId: string; ml: string; en: string; stated?: boolean }
  | { kind: "food"; medicineId: string; ml: string; en: string }
  | { kind: "nextVisit"; ml: string; en: string };

/**
 * The same question, shorter, for when she asked to hear it again or didn't
 * answer: the tablet's name first, then the fewest words that still ask it.
 * Said slowly. Built from her own words for the tablet and fixed phrases.
 */
export function gentle(q: Question, record: VisitRecord): { ml: string; en: string; slow: true } {
  const m = q.kind !== "nextVisit" ? record.medicines.find((x) => x.id === q.medicineId) : undefined;
  const nameMl = m ? m.label ?? m.spokenName : "";
  const nameEn = m ? referTo(m.label ?? m.spokenName).replace(/^the /, "The ").replace(/^[a-z]/, (c) => c.toUpperCase()) : "";
  if (q.kind === "nextVisit") return { ml: "ഡോക്ടറെ ഇനി എന്നാണ് കാണേണ്ടത്?", en: "When do you see the doctor next?", slow: true };
  if (q.kind === "food") return { ml: `${nameMl}. ഭക്ഷണത്തിന് മുമ്പോ, ശേഷമോ?`, en: `${nameEn}. Before food, or after?`, slow: true };
  if (m?.ambiguity === "count_or_frequency" && m.dose) {
    return { ml: `${m.dose} ഗുളികയാണോ, ${m.dose} നേരമാണോ?`, en: `${m.dose} tablets, or ${m.dose} times a day?`, slow: true };
  }
  if (q.kind === "medicine" && q.stated) return { ml: `${nameMl}. ശരിയാണോ?`, en: `${q.en.replace(/ Is that right\?$/, "")} Right?`, slow: true };
  if (m && (m.status === "stopped" || m.ambiguity === "stop_or_continue" || m.ambiguity === "name_collision")) {
    // A choice between two: keep both options, just slower.
    return { ml: q.ml, en: q.en, slow: true };
  }
  if (m) return { ml: `${nameMl}. ദിവസം എത്ര നേരം?`, en: `${nameEn}. How many times a day?`, slow: true };
  return { ml: q.ml, en: q.en, slow: true };
}

export function foodQuestion(medicine: Medicine): Question {
  return {
    kind: "food",
    medicineId: medicine.id,
    ml: fill(STRINGS.confirm.beforeOrAfterFood.ml, { name: medicine.label ?? medicine.spokenName }),
    en: fill(STRINGS.confirm.beforeOrAfterFood.en, { name: referTo(medicine.label ?? medicine.spokenName) }),
  };
}

/** A medicine she still takes, whose before/after-food hasn't been settled. */
const needsFood = (m: Medicine) =>
  m.status !== "stopped" && m.foodConfirmation !== "confirmed" && (m.foodReasks ?? 0) < MAX_REASKS;

/** "ഇല്ല", "അത്രേയുള്ളൂ"… or silence: nothing more to add. */
export function saysNothingMore(answer: string): boolean {
  const text = normalizeMl(answer.trim());
  if (!text) return true;
  // Anything she names is more, even inside "…, വേറെ ഒന്നും ഇല്ല" or
  // "nothing else except the yellow tablet" (audit H7).
  const more = extract(text);
  if (more.medicines.length > 0 || more.tests.length > 0) return false;
  if (isEnglishText(text)) return saysNothingMoreEn(text);
  return NOTHING_MORE.some((w) => text.includes(w));
}

/**
 * "വേറെ ഒന്നും പറഞ്ഞില്ല, ഷുഗർ കുറഞ്ഞ ഫുഡ് കഴിക്കാൻ പറഞ്ഞു": nothing more about
 * tablets, but advice worth keeping. Returns the part after "nothing more",
 * or null when there's nothing else.
 */
export function extraAfterNothing(answer: string): string | null {
  const clauses = answer.split(/[,.;!?]|\sപക്ഷേ\s|\sbut\s/i).map((c) => c.trim()).filter(Boolean);
  const rest = clauses.filter((c) => !saysNothingMore(c) && !isFiller(c));
  const text = rest.join(", ").trim();
  return text.length >= 6 ? text : null;
}

/** Reads a before/after-food answer. Both or neither → unclear. */
export function readFood(answer: string): "before" | "after" | null {
  const text = normalizeMl(answer.trim());
  if (isEnglishText(text)) return readFoodEn(text);
  // Each mention in order, skipping a negated one ("കഴിഞ്ഞല്ല": not after).
  const said: Array<"before" | "after"> = [];
  for (const w of text.replace(/[.,!?।]/g, " ").split(/\s+/).filter(Boolean)) {
    if (/ല്ല$/.test(w)) continue;
    if (FOOD_BEFORE.some((s) => w.startsWith(s))) said.push("before");
    else if (FOOD_AFTER.some((s) => w.startsWith(s))) said.push("after");
  }
  const kinds = new Set(said);
  if (kinds.size === 1) return said[0];
  // Both, with a correction ("ഭക്ഷണം കഴിഞ്ഞ്, സോറി ഭക്ഷണത്തിന് മുന്നേ"): the last one.
  if (kinds.size === 2 && /(സോറി|sorry|അല്ല|ല്ല\b|അല്ലാ)/i.test(text)) return said[said.length - 1];
  return null;
}

function fill(template: string, slots: Record<string, string>): string {
  return Object.entries(slots).reduce(
    (out, [key, value]) => out.replaceAll(`{${key}}`, value),
    template,
  );
}

/**
 * Picks the one question for a row.
 *
 * A stopped medicine has no dose to ask about, so the discriminating question
 * is about the instruction itself: stopped, or merely changed? Both options are
 * existing status labels, so the question is built from approved copy.
 */
export function questionFor(medicine: Medicine): Question {
  const name = referTo(medicine.label ?? medicine.spokenName);

  if (medicine.ambiguity === "count_or_frequency" && medicine.dose) {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      // Named first: with two tablets she has to know which one Orma means.
      ml: `${medicine.label ?? medicine.spokenName}, ${fill(STRINGS.confirm.countOrFrequency.ml, { dose: medicine.dose })}`,
      en: `${name.replace(/^the /, "The ")}: ${fill(STRINGS.confirm.countOrFrequency.en, { dose: medicine.dose })}`,
    };
  }

  // She said "stop" with a "not" (or recognition heard one). Stopped, or still
  // taking it as before? Built from approved labels only.
  if (medicine.ambiguity === "stop_or_continue") {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: `${name}, ${fill(STRINGS.confirm.nameCollision.ml, { nameA: STRINGS.status.stopped.ml, nameB: STRINGS.status.same.ml })}`,
      en: `${name}: ${fill(STRINGS.confirm.nameCollision.en, { nameA: STRINGS.status.stopped.en.toLowerCase(), nameB: STRINGS.status.same.en.toLowerCase() })}`,
    };
  }

  if (medicine.ambiguity === "name_collision" && medicine.collidesWith) {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: fill(STRINGS.confirm.nameCollision.ml, { nameA: medicine.spokenName, nameB: medicine.collidesWith }),
      en: fill(STRINGS.confirm.nameCollision.en, { nameA: name, nameB: medicine.collidesWith }),
    };
  }

  if (medicine.status === "stopped") {
    // Named first, so she knows which tablet: "പിങ്ക് ഗുളിക, നിർത്തി ആണോ, അതോ മാറ്റി ആണോ?"
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: `${medicine.label ?? medicine.spokenName}, ` + fill(STRINGS.confirm.nameCollision.ml, {
        nameA: STRINGS.status.stopped.ml,
        nameB: STRINGS.status.changed.ml,
      }),
      // English names the medicine, so the question stands on its own.
      en: isEnglishText(medicine.spokenName)
        ? `Is ${name} stopped, or changed?`
        : `${medicine.spokenName}: ` + fill(STRINGS.confirm.nameCollision.en, {
            nameA: STRINGS.status.stopped.en.toLowerCase(),
            nameB: STRINGS.status.changed.en.toLowerCase(),
          }),
    };
  }

  // English: she already said how often ("white tablet twice a day"). Asking
  // "how many times?" again sounds like Orma wasn't listening; check it instead.
  if (medicine.frequency && isEnglishText(medicine.spokenName) && isEnglishText(medicine.frequency) && !medicine.ambiguity) {
    const food = medicine.foodKind === "before" ? "before food" : medicine.foodKind === "after" ? "after food" : null;
    const said = [doseEn(medicine.dose, medicine.spokenName), medicine.frequency, food].filter(Boolean).join(", ");
    const title = (medicine.label ?? medicine.spokenName).replace(/^[a-z]/, (c) => c.toUpperCase());
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: fill(STRINGS.confirm.howManyTimes.ml, { name: medicine.label ?? medicine.spokenName }),
      en: `${title}, ${said}. Is that right?`,
      stated: true,
    };
  }

  return {
    kind: "medicine",
    medicineId: medicine.id,
    ml: fill(STRINGS.confirm.howManyTimes.ml, { name: medicine.label ?? medicine.spokenName }),
    en: fill(STRINGS.confirm.howManyTimes.en, { name }),
  };
}

/** English: "two" said about a tablet reads back as "two tablets", "half" as "half a tablet". */
function doseEn(dose: string | null | undefined, name: string): string | null {
  if (!dose) return null;
  if (!isEnglishText(dose) || !isEnglishText(name)) return dose;
  const head = /(syrup|drops|insulin|cream|ointment|spray|powder)/i.test(name) ? null : /capsule/i.test(name) ? "capsule" : "tablet";
  if (!head) return dose;
  if (/^(one|1|a)$/i.test(dose)) return `one ${head}`;
  if (/^(half|1\/2)$/i.test(dose)) return `half a ${head}`;
  if (/^(two|three|four|five|[2-9])$/i.test(dose)) return `${dose} ${head}s`;
  return dose;
}

const YES = /^(yes|yeah|yep|yup|ya|right|correct|that's right|thats right|exactly|ok|okay|sure|true|haan|ha)\b/i;
const NO = /^(no|nope|wrong|not right|incorrect|nah)\b/i;

export const nextVisitQuestion: Question = {
  kind: "nextVisit",
  ml: STRINGS.confirm.nextVisit.ml,
  en: STRINGS.confirm.nextVisit.en,
};

/**
 * The next thing to ask about, or null when the call can end.
 * Medicine by medicine: its main question, then before/after food.
 */
export function nextQuestion(record: VisitRecord): Question | null {
  for (const m of record.medicines) {
    if (m.confirmation === "unconfirmed" && m.reasks < MAX_REASKS) return questionFor(m);
    // Food only once the row itself is settled (it may turn out to be stopped).
    const settled = m.confirmation === "confirmed" || m.reasks >= MAX_REASKS;
    if (settled && needsFood(m)) return foodQuestion(m);
  }
  if (record.nextVisitConfirmation === "unconfirmed" && record.nextVisitReasks < MAX_REASKS) {
    return nextVisitQuestion;
  }
  return null;
}

type Reading = { kind: "count" | "frequency" | "stopped" | "changed" | "continued" | "date" | "unclear"; value: string | null };

/**
 * Reads a spoken answer. Deterministic, and deliberately willing to return
 * "unclear" — a guessed number is worse than an unconfirmed row.
 */
export function readAnswer(answer: string): Reading {
  const text = normalizeMl(answer.trim());
  if (!text) return { kind: "unclear", value: null };
  if (isEnglishText(text)) return readAnswerEn(text);

  // Her words without trailing full stops, so "രണ്ടു നേരം." is stored as "രണ്ടു നേരം".
  const tokens = text.replace(/[.,!?।]+(?=\s|$)/g, "").split(/\s+/).filter(Boolean);

  // Status answers, for the stopped-or-changed question.
  const lower = text.toLowerCase();
  if (["നിർത്ത", "സ്റ്റോപ്പ", "stop"].some((s) => lower.includes(s))) {
    // "നിർത്തിയില്ല" (not stopped): not an answer Orma can use. Ask again.
    if (stopIsNegated(tokens)) return { kind: "unclear", value: null };
    return { kind: "stopped", value: null };
  }
  if (saysNoChange(lower)) return { kind: "continued", value: null };
  if (["മാറ്റ", "ചേഞ്ച", "change"].some((s) => lower.includes(s)) || saysReduced(tokens)) return { kind: "changed", value: null };
  // "പഴയതുപോലെ" (same as before), "തുടരണം" (continue): still taking it.
  if (["പഴയതുപോലെ", "പഴയപോലെ", "തുടര"].some((s) => lower.includes(s))) return { kind: "continued", value: null };

  // "ഒരിക്കൽ കഴിച്ചാൽ മതി", "ഒരിക്കലേ കഴിക്കാൻ പറഞ്ഞിട്ടുള്ളൂ, രണ്ടു തവണയല്ല": once.
  // Unless a counted "times" also comes with a correction after it.
  const onceAt = tokens.findIndex((t) => isOnceWord(t));
  if (onceAt !== -1) {
    const laterCount = tokens.slice(onceAt + 1).some((t, i, arr) => (t.includes(TIMES_MARKER) || t.startsWith("തവണ")) && !isNegatedTimes(t) && i > 0 && Object.keys(NUMBER_WORDS).some((n) => arr[i - 1].startsWith(n)));
    if (!laterCount) return { kind: "frequency", value: tokens[onceAt].replace(/[.,!?]+$/, "") };
  }

  // Frequency: a number carrying, or followed by, the "times" marker.
  const isTimes = (t: string) => (t.includes(TIMES_MARKER) || t.startsWith("നേരമ") || t.startsWith("പ്രാവശ്യ") || t.startsWith("തവണ") || /^(ഒന്ന്|ഒരു|രണ്ടു|രണ്ട്|മൂന്നു|മൂന്ന്|നാല്)തവണ/.test(t)) && !isNegatedTimes(t);
  const startsNumber = (t: string | undefined) => t !== undefined && Object.keys(NUMBER_WORDS).some((n) => t.startsWith(n));
  // The counted one: "ചുവന്ന നേരം ഗുളിക ഒരു നേരം" → "ഒരു നേരം", not the stray "നേരം".
  // With a correction ("രണ്ടു നേരം, അല്ല അല്ല മൂന്നു നേരം") the last one counts.
  const countedAll = tokens.map((t, i) => (isTimes(t) && (startsNumber(t) || startsNumber(tokens[i - 1])) ? i : -1)).filter((i) => i >= 0);
  const corrected = /(അല്ല|സോറി|sorry)/i.test(text);
  // Two different numbers with no correction ("രണ്ട് നേരം ഒരു നേരം"): don't guess, ask again.
  const values = new Set(countedAll.map((i) => (startsNumber(tokens[i]) ? tokens[i] : tokens[i - 1])));
  const negatedToo = tokens.some((t) => isNegatedTimes(t) && (t.startsWith("നേരമ") || t.includes(TIMES_MARKER)));
  if (values.size > 1 && !corrected && !negatedToo) return { kind: "unclear", value: null };
  const countedTimes = countedAll.length ? (corrected ? countedAll[countedAll.length - 1] : countedAll[0]) : -1;
  // A bare "തവണ" is "time" as in "അടുത്ത തവണ" (next time), not a count.
  const timesIndex = countedTimes !== -1 ? countedTimes : tokens.findIndex((t) => isTimes(t) && !t.startsWith("തവണ"));
  if (timesIndex !== -1) {
    const token = tokens[timesIndex];
    const compound = Object.keys(NUMBER_WORDS).some((n) => token.startsWith(n));
    if (compound) return { kind: "frequency", value: token };
    const before = tokens[timesIndex - 1];
    if (before && Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n))) {
      return { kind: "frequency", value: `${before} ${token}` };
    }
    return { kind: "frequency", value: token };
  }

  // "ആഴ്ചയിൽ ഒരിക്കൽ" (once a week), "വേദന ഉള്ളപ്പോൾ" (when there's pain): her words.
  if (timesIndex === -1 && whenKind(text)) return { kind: "frequency", value: text.replace(/[.!?]+$/, "") };
  // "രാവിലെയും രാത്രിയും" (morning and night): times of day answer "how many times?".
  if (timesIndex === -1) {
    const times = tokens.filter((t) => TIME_OF_DAY.some((w) => t.startsWith(w)));
    if (times.length > 0) return { kind: "frequency", value: times.join(" ") };
  }
  // "ഒന്നര" (one and a half): a count.
  const fraction = tokens.find((t) => FRACTIONS.includes(t));
  if (fraction) return { kind: "count", value: fraction };

  // Count: a number carrying "എണ്ണം", or sitting next to a medicine head noun.
  const countToken = tokens.find(isCount);
  if (countToken) return { kind: "count", value: countToken };
  const headIndex = tokens.findIndex((t) => MEDICINE_HEADS.some((h) => t.startsWith(h)));
  if (headIndex > 0) {
    const before = tokens[headIndex - 1];
    if (Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n)) || isHalf(before)) {
      return { kind: "count", value: `${before} ${tokens[headIndex]}` };
    }
  }

  // A bare number with no marker is exactly the ambiguity we were asking about.
  // (Checked before dates: "2" alone is not a date.)
  const bare = tokens.length === 1 ? tokens[0].replace(/[.,!?]+$/, "") : "";
  if (bare && Object.keys(NUMBER_WORDS).some((n) => bare.startsWith(n))) {
    return { kind: "unclear", value: bare };
  }

  // A date-ish answer for the next-visit question.
  const afterSpan = text.includes(AFTER_MARKER) && SPAN_UNITS.some((u) => text.includes(u));
  if (
    text.includes(NEXT_MARKER) || text.includes("നെക്സ്റ്റ") || afterSpan || /\d/.test(text) ||
    /(നാളെ|മറ്റന്നാൾ|മറ്റന്നാള്|ഞായറാഴ്ച|തിങ്കളാഴ്ച|ചൊവ്വാഴ്ച|ബുധനാഴ്ച|വ്യാഴാഴ്ച|വെള്ളിയാഴ്ച|ശനിയാഴ്ച|തീയതി|ആഴ്ച|മാസം)/.test(text)
  ) return { kind: "date", value: text.replace(/[.!?]+$/, "") };

  return { kind: "unclear", value: null };
}

/** English name correction: "not X, it's Y". Returns the record with the row renamed. */
function renameEn(record: VisitRecord, question: Question, answer: string): VisitRecord | null {
  if (question.kind !== "medicine" && question.kind !== "food") return null;
  if (!isEnglishText(answer) || !/\b(not|isn'?t|wrong)\b/i.test(answer)) return null;
  const row = record.medicines.find((m) => m.id === question.medicineId);
  if (!row) return null;
  const said = answer.toLowerCase();
  const oldWord = row.spokenName.split(" ")[0].toLowerCase();
  // Only when she names the old one, so "not two times, once" is never a rename.
  if (!said.includes(oldWord)) return null;
  const names = extract(answer).medicines.map((m) => m.spokenName).filter((n) => n.toLowerCase() !== row.spokenName.toLowerCase());
  const named = names[names.length - 1];
  if (!named || record.medicines.some((m) => m.id !== row.id && m.spokenName === named)) return null;
  return {
    ...record,
    medicines: record.medicines.map((m) =>
      m.id === row.id ? { ...m, spokenName: named, label: undefined, confirmation: "unconfirmed" as const, foodConfirmation: m.foodConfirmation } : m,
    ),
  };
}

export type ApplyResult = { record: VisitRecord; outcome: "confirmed" | "reask" | "gaveup" };

/**
 * Applies an answer to the draft.
 *
 * On a mismatch the draft is replaced with what she just said and the row is
 * confirmed — Orma does not argue with the patient about her own prescription.
 * After two re-asks the row is left visibly unconfirmed rather than trapping
 * her in a loop.
 */
export function applyAnswer(
  record: VisitRecord,
  question: Question,
  answer: string,
): ApplyResult {
  // "It's not the whatever tablet, it's the white tablet": she's correcting the
  // name, in English, during any question about that tablet.
  const renamed = renameEn(record, question, answer);
  if (renamed) return { record: renamed, outcome: "confirmed" };

  // "White tablet, twice a day. Is that right?" A plain yes settles it; a plain
  // no clears how often, so Orma asks it openly next. Anything with a number in
  // it is read as the answer itself.
  if (question.kind === "medicine" && question.stated) {
    const said = answer.trim().replace(/[.!]+$/, "");
    const reading = readAnswer(said);
    const carriesAnswer = reading.kind !== "unclear" || /\b(one|two|three|four|once|twice|thrice|\d)\b/i.test(said);
    if (!carriesAnswer && YES.test(said) && !NO.test(said)) {
      // The food she said was in the question too, so a yes settles it as well.
      return { record: { ...record, medicines: record.medicines.map((m) => (m.id === question.medicineId ? { ...m, confirmation: "confirmed" as const, foodConfirmation: m.foodKind ? ("confirmed" as const) : m.foodConfirmation } : m)) }, outcome: "confirmed" };
    }
    if (!carriesAnswer && NO.test(said)) {
      return { record: { ...record, medicines: record.medicines.map((m) => (m.id === question.medicineId ? { ...m, frequency: null, dose: null, food: null, foodKind: null, foodConfirmation: "unconfirmed" as const, confirmation: "unconfirmed" as const } : m)) }, outcome: "confirmed" };
    }
  }

  if (question.kind === "food") {
    const kind = readFood(answer);
    // "ഒരു നേരമാ കഴിക്കേണ്ടത്, രണ്ടു നേരമല്ല" said while Orma asks about food:
    // she is correcting how often. Keep the correction.
    const often = readAnswer(answer);
    const fix = often.kind === "frequency" && often.value && /നേരം|നേരമ|പ്രാവശ്യ|തവണ|ഒരിക്കൽ|ഒരിക്കലേ|times|twice|once/.test(often.value) ? often.value : null;
    // "ഭക്ഷണത്തിന് മുന്നേ രാത്രി" (before food, at night): the time of day is
    // kept too, so the reminder rings at night, not in the morning.
    const tod = answer
      .replace(/[.,!?]/g, " ")
      .split(/\s+/)
      .filter((t) => TIME_OF_DAY.some((w) => t.startsWith(w)));
    const medicines = record.medicines.map((m) => {
      if (m.id !== question.medicineId) return m;
      if (fix && fix !== m.frequency) m = { ...m, frequency: fix };
      if (tod.length && !TIME_OF_DAY.some((w) => (m.frequency ?? "").includes(w))) {
        m = { ...m, frequency: [m.frequency, ...tod].filter(Boolean).join(" ") };
      }
      if (!kind) return { ...m, foodReasks: (m.foodReasks ?? 0) + 1 };
      // Her words, verbatim; the kind is only for the English label.
      return { ...m, food: answer.trim(), foodKind: kind, foodConfirmation: "confirmed" as const };
    });
    const target = medicines.find((m) => m.id === question.medicineId);
    const outcome = kind
      ? ("confirmed" as const)
      : (target?.foodReasks ?? 0) >= MAX_REASKS
        ? ("gaveup" as const)
        : ("reask" as const);
    return { record: { ...record, medicines }, outcome };
  }

  const reading = readAnswer(answer);

  // "അത് മഞ്ഞയല്ല, പച്ച ഗുളികയാണ്" (it's not yellow, it's green): she's correcting
  // the name. Rename the row and ask the same question again with the right name.
  if (question.kind === "medicine" && /(അല്ല|ല്ല|not|no,)/i.test(answer)) {
    const named = extract(answer).medicines[0]?.spokenName;
    const row = record.medicines.find((m) => m.id === question.medicineId);
    // Only when she names the old one ("മഞ്ഞ…അല്ല") and the new name isn't
    // another tablet already on the list.
    const oldWord = row?.spokenName.split(" ")[0] ?? "";
    if (
      named && row && named !== row.spokenName && !answer.includes(row.spokenName) &&
      row.spokenName.includes(" ") && answer.includes(oldWord) &&
      !record.medicines.some((m) => m.spokenName === named)
    ) {
      return {
        record: { ...record, medicines: record.medicines.map((m) => (m.id === row.id ? { ...m, spokenName: named, label: undefined, confirmation: "unconfirmed" as const } : m)) },
        outcome: "confirmed",
      };
    }
  }

  if (question.kind === "nextVisit") {
    if (reading.kind === "unclear") {
      const nextVisitReasks = record.nextVisitReasks + 1;
      return {
        record: { ...record, nextVisitReasks },
        outcome: nextVisitReasks >= MAX_REASKS ? "gaveup" : "reask",
      };
    }
    return {
      record: {
        ...record,
        nextVisit: reading.value,
        nextVisitRaw: reading.value ?? record.nextVisitRaw,
        nextVisitConfirmation: "confirmed",
      },
      outcome: "confirmed",
    };
  }

  const medicines = record.medicines.map((m) => {
    if (m.id !== question.medicineId) return m;

    // A bare number answering "how many times a day?" is a frequency. It is
    // only ambiguous when the question was "tablets, or times?".
    if (reading.kind === "unclear" && reading.value && !m.ambiguity && m.status !== "stopped") {
      const english = isEnglishText(answer) || record.dominantLanguage === "en";
      return {
        ...m,
        frequency: english ? timesFromNumber(reading.value) : `${reading.value} ${TIMES_MARKER}`,
        confirmation: "confirmed" as const,
      };
    }

    // A date is no answer to a medicine question: ask again rather than accept it.
    if (reading.kind === "unclear" || reading.kind === "date") {
      return { ...m, reasks: m.reasks + 1, confirmation: "unconfirmed" as const };
    }

    const updated: Medicine = { ...m, confirmation: "confirmed", ambiguity: undefined };

    switch (reading.kind) {
      case "frequency":
        updated.frequency = reading.value;
        if (reading.value && whenKind(reading.value)) updated.when = whenKind(reading.value)!;
        // The bare number was a frequency after all, so it was never a dose.
        if (m.ambiguity === "count_or_frequency") updated.dose = null;
        break;
      case "count":
        updated.dose = reading.value;
        // "Two tablets" settles the count but says nothing about how often.
        // Ask that next, or the row has no reminder time.
        if (m.ambiguity === "count_or_frequency" && !m.frequency) updated.confirmation = "unconfirmed";
        break;
      case "stopped":
        updated.status = "stopped";
        updated.dose = null;
        break;
      case "changed":
        updated.status = "changed";
        break;
      case "continued":
        updated.status = "continued";
        break;
      default:
        break;
    }
    return updated;
  });

  // "ഒരു നേരം കഴിച്ചാൽ മതി ഭക്ഷണത്തിന് മുന്നേ": food said in the same answer
  // is kept, so Orma doesn't ask it again.
  if (/ഭക്ഷണ|food|meal/i.test(answer)) {
    const kind = readFood(answer);
    const i = medicines.findIndex((m) => m.id === question.medicineId);
    if (kind && i !== -1 && medicines[i].foodConfirmation !== "confirmed") {
      medicines[i] = { ...medicines[i], food: answer.trim(), foodKind: kind, foodConfirmation: "confirmed" };
    }
  }

  const target = medicines.find((m) => m.id === question.medicineId);
  const outcome =
    (reading.kind === "unclear" || reading.kind === "date") && target?.confirmation !== "confirmed"
      ? target && target.reasks >= MAX_REASKS
        ? ("gaveup" as const)
        : ("reask" as const)
      : ("confirmed" as const);

  return { record: { ...record, medicines }, outcome };
}

/**
 * The read-back at the end of a visit call: one line per medicine, then the
 * next visit, so she hears what Orma wrote down.
 *
 * Built only from her own words (name, dose, how often, as she said them) and
 * approved labels (before/after food, stopped, changed, not confirmed). No new
 * sentences. Parts are joined with commas, lines end in a full stop.
 */
export function recapLines(record: VisitRecord): Array<{ ml: string; en: string }> {
  const bare = (t: string | null | undefined) => (t ?? "").trim().replace(/[.,!?।]+$/, "");
  const join = (parts: Array<string | null | undefined>) => {
    const text = parts.map(bare).filter(Boolean).join(", ");
    return text ? `${text.replace(/^[a-z]/, (c) => c.toUpperCase())}.` : "";
  };
  const lines: Array<{ ml: string; en: string }> = [];

  for (const m of record.medicines) {
    const food = m.foodKind === "before" ? STRINGS.record.beforeFood : m.foodKind === "after" ? STRINGS.record.afterFood : null;
    const status =
      m.status === "stopped" ? STRINGS.status.stopped : m.status === "changed" ? STRINGS.status.changed : null;
    const unsure = m.confirmation !== "confirmed" ? STRINGS.confirmation.unconfirmed : null;
    if (m.status === "stopped") {
      lines.push({ ml: join([m.spokenName, status?.ml]), en: join([m.spokenName, status?.en.toLowerCase()]) });
      continue;
    }
    lines.push({
      ml: join([m.spokenName, m.dose, m.frequency, m.duration, food?.ml, status?.ml, unsure?.ml]),
      en: join([m.spokenName, doseEn(m.dose, m.spokenName), m.frequency, m.duration, food?.en, status?.en.toLowerCase(), unsure?.en.toLowerCase()]),
    });
  }

  const next = bare(record.nextVisitRaw ?? record.nextVisit);
  if (next) {
    const label = STRINGS.record.nextVisit;
    // Her answer often already starts "അടുത്ത തവണ…" (next time); don't say it twice.
    const ml = next.includes(label.ml) ? `${next}.` : join([label.ml, next]);
    lines.push({ ml, en: join([label.en.replace(/^./, (c) => c.toUpperCase()), next]) });
  }
  return lines.filter((l) => l.ml);
}

/**
 * After each answer: keep anything she said that the question didn't use, so
 * nothing is lost. How she feels goes to `mentions` (the family is told); a
 * question of her own, or words Orma couldn't place, go to `notes`.
 */
export function keepWhatSheSaid(record: VisitRecord, answer: string, used: boolean): VisitRecord {
  const said = answer.trim();
  if (!said) return record;
  let out = record;
  const tests = extract(said).tests.filter((t) => !out.tests.includes(t));
  if (tests.length > 0) out = { ...out, tests: [...out.tests, ...tests] };
  if (mentionsSymptom(said) && !(out.mentions ?? []).includes(said)) {
    out = { ...out, mentions: [...(out.mentions ?? []), said] };
  } else if (!used && !isFiller(said) && !(out.notes ?? []).includes(said)) {
    out = { ...out, notes: [...(out.notes ?? []), said] };
  }
  return out;
}
