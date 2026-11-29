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
  COUNT_MARKER,
  HALF,
  MEDICINE_HEADS,
  NEXT_MARKER,
  NUMBER_WORDS,
  TIMES_MARKER,
} from "./malayalam";
import type { Medicine, VisitRecord } from "./types";

/** Two tries, then the row is left unconfirmed rather than guessed at. */
export const MAX_REASKS = 2;

export type Question =
  | { kind: "medicine"; medicineId: string; ml: string; en: string }
  | { kind: "nextVisit"; ml: string; en: string };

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
  const name = medicine.spokenName;

  if (medicine.ambiguity === "count_or_frequency" && medicine.dose) {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: fill(STRINGS.confirm.countOrFrequency.ml, { dose: medicine.dose }),
      en: fill(STRINGS.confirm.countOrFrequency.en, { dose: medicine.dose }),
    };
  }

  if (medicine.ambiguity === "name_collision" && medicine.collidesWith) {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: fill(STRINGS.confirm.nameCollision.ml, { nameA: name, nameB: medicine.collidesWith }),
      en: fill(STRINGS.confirm.nameCollision.en, { nameA: name, nameB: medicine.collidesWith }),
    };
  }

  if (medicine.status === "stopped") {
    return {
      kind: "medicine",
      medicineId: medicine.id,
      ml: fill(STRINGS.confirm.nameCollision.ml, {
        nameA: STRINGS.status.stopped.ml,
        nameB: STRINGS.status.changed.ml,
      }),
      en: fill(STRINGS.confirm.nameCollision.en, {
        nameA: STRINGS.status.stopped.en.toLowerCase(),
        nameB: STRINGS.status.changed.en.toLowerCase(),
      }),
    };
  }

  return {
    kind: "medicine",
    medicineId: medicine.id,
    ml: fill(STRINGS.confirm.howManyTimes.ml, { name }),
    en: fill(STRINGS.confirm.howManyTimes.en, { name }),
  };
}

export const nextVisitQuestion: Question = {
  kind: "nextVisit",
  ml: STRINGS.confirm.nextVisit.ml,
  en: STRINGS.confirm.nextVisit.en,
};

/** The next thing to ask about, or null when the call can end. */
export function nextQuestion(record: VisitRecord): Question | null {
  const pending = record.medicines.find(
    (m) => m.confirmation === "unconfirmed" && m.reasks < MAX_REASKS,
  );
  if (pending) return questionFor(pending);
  if (record.nextVisitConfirmation === "unconfirmed" && record.nextVisitReasks < MAX_REASKS) {
    return nextVisitQuestion;
  }
  return null;
}

type Reading = { kind: "count" | "frequency" | "stopped" | "changed" | "date" | "unclear"; value: string | null };

/**
 * Reads a spoken answer. Deterministic, and deliberately willing to return
 * "unclear" — a guessed number is worse than an unconfirmed row.
 */
export function readAnswer(answer: string): Reading {
  const text = answer.trim();
  if (!text) return { kind: "unclear", value: null };

  const tokens = text.split(/\s+/).filter(Boolean);

  // Status answers, for the stopped-or-changed question.
  if (text.includes("നിർത്ത")) return { kind: "stopped", value: null };
  if (text.includes("മാറ്റ") || text.includes("കുറ")) return { kind: "changed", value: null };

  // Frequency: a number carrying, or followed by, the "times" marker.
  const timesIndex = tokens.findIndex((t) => t.includes(TIMES_MARKER));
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

  // Count: a number carrying "എണ്ണം", or sitting next to a medicine head noun.
  const countToken = tokens.find((t) => t.includes(COUNT_MARKER));
  if (countToken) return { kind: "count", value: countToken };
  const headIndex = tokens.findIndex((t) => MEDICINE_HEADS.some((h) => t.startsWith(h)));
  if (headIndex > 0) {
    const before = tokens[headIndex - 1];
    if (Object.keys(NUMBER_WORDS).some((n) => before.startsWith(n)) || before.startsWith(HALF)) {
      return { kind: "count", value: `${before} ${tokens[headIndex]}` };
    }
  }

  // A date-ish answer for the next-visit question.
  if (text.includes(NEXT_MARKER) || /\d/.test(text)) return { kind: "date", value: text };

  // A bare number with no marker is exactly the ambiguity we were asking about.
  if (tokens.length === 1 && Object.keys(NUMBER_WORDS).some((n) => tokens[0].startsWith(n))) {
    return { kind: "unclear", value: tokens[0] };
  }

  return { kind: "unclear", value: null };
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
  const reading = readAnswer(answer);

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

    if (reading.kind === "unclear") {
      return { ...m, reasks: m.reasks + 1, confirmation: "unconfirmed" as const };
    }

    const updated: Medicine = { ...m, confirmation: "confirmed", ambiguity: undefined };

    switch (reading.kind) {
      case "frequency":
        updated.frequency = reading.value;
        // The bare number was a frequency after all, so it was never a dose.
        if (m.ambiguity === "count_or_frequency") updated.dose = null;
        break;
      case "count":
        updated.dose = reading.value;
        break;
      case "stopped":
        updated.status = "stopped";
        updated.dose = null;
        break;
      case "changed":
        updated.status = "changed";
        break;
      default:
        break;
    }
    return updated;
  });

  const target = medicines.find((m) => m.id === question.medicineId);
  const outcome =
    reading.kind === "unclear"
      ? target && target.reasks >= MAX_REASKS
        ? ("gaveup" as const)
        : ("reask" as const)
      : ("confirmed" as const);

  return { record: { ...record, medicines }, outcome };
}
