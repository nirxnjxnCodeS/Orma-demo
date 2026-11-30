/**
 * The scripted call used when no API key is set.
 *
 * Every Malayalam line here is either a string already approved in
 * src/strings.ts or a phrase the patient herself uses in the seed transcript.
 * Nothing is composed.
 *
 * The first answer to the ambiguous question is deliberately her repeating the
 * same bare number — which is what people actually do when asked to clarify.
 * It forces the re-ask path, so the demo shows Orma failing loudly rather than
 * guessing.
 */

import { STRINGS } from "@/strings";

/** Answers are consumed in order per question. The last one repeats if needed. */
export const DEMO_ANSWERS: Record<string, string[]> = {
  // "രണ്ട്" — she just says the number again. Still ambiguous, so Orma re-asks.
  m1: ["രണ്ട്", STRINGS.record.twiceADay.ml],
  m2: [STRINGS.record.onceADay.ml],
  m3: [STRINGS.record.onceADay.ml],
  // Stopped, not merely changed.
  m4: [STRINGS.status.stopped.ml],
  nextVisit: ["അടുത്ത മാസം"],
  // Before or after food — approved strings only.
  "food-m1": [STRINGS.record.afterFood.ml],
  "food-m2": [STRINGS.record.beforeFood.ml],
  "food-m3": [STRINGS.record.afterFood.ml],
  // "Anything else?" — "that's all".
  anythingElse: [STRINGS.heard.endTurn.ml],
};

/** Answers for the follow-up visit (STRINGS.demo.seedTranscriptFollowUp). */
export const DEMO_ANSWERS_FOLLOW_UP: Record<string, string[]> = {
  m1: [STRINGS.record.twiceADay.ml],
  m2: [STRINGS.record.onceADay.ml],
  m3: [STRINGS.status.stopped.ml],
  m4: [STRINGS.record.onceADay.ml],
  nextVisit: ["അടുത്ത മാസം"],
  "food-m1": [STRINGS.record.afterFood.ml],
  "food-m2": [STRINGS.record.beforeFood.ml],
  "food-m4": [STRINGS.record.afterFood.ml],
  anythingElse: [STRINGS.heard.endTurn.ml],
};

/** She answers "later" twice, so the dose is marked missed and family told. */
export const DEMO_DOSE_ANSWERS = [STRINGS.doseCall.later.ml, STRINGS.doseCall.later.ml];

export function demoAnswer(key: string, attempt: number, set: Record<string, string[]> = DEMO_ANSWERS): string {
  const answers = set[key] ?? [];
  if (answers.length === 0) return "";
  return answers[Math.min(attempt, answers.length - 1)];
}
