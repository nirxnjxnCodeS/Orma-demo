/**
 * Call history, kept in the browser (localStorage).
 *
 * Demo-grade storage: it lives on this one browser. The real product would
 * keep it on a server, linked to the patient's phone number, so family members
 * on other devices can see it.
 */

import type { VisitRecord } from "./types";
import type { CheckIn } from "./checkin";

export type CallKind = "visit" | "dose" | "previsit" | "checkin" | "ask";

export type Line = {
  who: "orma" | "patient";
  /** Malayalam as spoken. */
  ml?: string;
  /** English when the line was written with one (Orma's fixed copy). */
  en?: string;
  at: number;
};

export type CallLog = {
  id: string;
  kind: CallKind;
  startedAt: number;
  endedAt: number;
  lines: Line[];
  record: VisitRecord;
  familyNotified: boolean;
  mode: "demo" | "voice" | "live" | "phone";
  endedEarly: boolean;
  /** Daily check-in: what she said about how she feels. */
  checkin?: CheckIn;
  /** "Ask Orma": what she asked, and what was saved for her doctor. */
  ask?: { questions: string[]; forDoctor: string[]; urgent: boolean; familyMessage?: string };
  /** Part of the sample week shown on the dashboard, not a real call. */
  sample?: boolean;
};

export type Patient = {
  name: string;
  age: string;
  place: string;
  /** What this family member calls them: Amma, Achchan, Ammachi… */
  callsThem: string;
  /** Who is signed in to the dashboard. */
  viewer: string;
  /** Their phone number, so the family can call straight from a missed-dose alert. */
  phone: string;
};

export const DEFAULT_PATIENT: Patient = {
  name: "Saraswathi",
  age: "72",
  place: "Thrissur",
  callsThem: "Amma",
  viewer: "Daughter",
  phone: "",
};

const CALLS_KEY = "orma.calls.v1";
const PATIENT_KEY = "orma.patient.v1";
const EVENT = "orma:history";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: history is a convenience, the call still works */
  }
  window.dispatchEvent(new Event(EVENT));
}

export const loadCalls = (): CallLog[] => read<CallLog[]>(CALLS_KEY, []);
/** Saving the same call twice (a polled result landing twice) keeps one copy (audit M6). */
export const saveCall = (log: CallLog) =>
  write(CALLS_KEY, [...loadCalls().filter((c) => !log.id || c.id !== log.id), log]);
/** When the history was last cleared: phone calls the server still holds from before stay gone. */
export const CLEARED_KEY = "orma.clearedAt.v1";
export const clearedAt = (): number => read<number>(CLEARED_KEY, 0);
export const clearCalls = () => {
  write(CLEARED_KEY, Date.now());
  write(CALLS_KEY, []);
};

export const loadPatient = (): Patient => ({ ...DEFAULT_PATIENT, ...read<Partial<Patient>>(PATIENT_KEY, {}) });
export const PATIENT_EVENT = "orma-patient";
export const savePatient = (p: Patient) => {
  write(PATIENT_KEY, p);
  // The call screen stays mounted in the background; tell it to re-read.
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PATIENT_EVENT));
};

/** Subscribe to history/patient changes (same tab and other tabs). */
export function onHistoryChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

/** The latest visit record, so follow-up calls still work after a page refresh. */
export function latestRecord(calls: CallLog[]): VisitRecord | null {
  const last = [...calls].reverse().find((c) => c.record.medicines.length > 0);
  return last?.record ?? null;
}

/** Her message for the family on this call, word for word, if she left one. */
export function messageOf(c: CallLog): string | null {
  if (c.sample) return null;
  if (c.kind === "visit") return c.record.familyMessage ?? null;
  return c.checkin?.familyMessage ?? c.ask?.familyMessage ?? null;
}
