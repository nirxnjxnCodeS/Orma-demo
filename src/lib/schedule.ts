/**
 * Reminder-call schedule, worked out from what she said on the call.
 *
 * Times (set by the product owner):
 *              before food   after food
 *   morning       8:00 AM     10:00 AM
 *   afternoon    12:00 PM      2:00 PM
 *   night         7:00 PM      9:00 PM
 *
 * Which slots a medicine gets:
 *   - a time of day she said (രാവിലെ / ഉച്ചയ്ക്ക് / രാത്രി / വൈകിട്ട്) wins;
 *   - otherwise the number of times a day: 1 → morning, 2 → morning + night,
 *     3 or more → morning, afternoon, night.
 * If the frequency or before/after food is unknown, no time is picked — the
 * dashboard says so. Orma never guesses a schedule.
 *
 * These are default reminder times, not medical advice.
 */

import { ONCE_WORDS, NUMBER_WORDS, normalizeMl } from "./malayalam";
import type { Medicine, VisitRecord } from "./types";

export type Slot = "morning" | "afternoon" | "night";

export const SLOT_LABEL: Record<Slot, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  night: "Night",
};

const TIMES: Record<Slot, { before: string; after: string; order: [number, number] }> = {
  morning: { before: "8:00 AM", after: "10:00 AM", order: [800, 1000] },
  afternoon: { before: "12:00 PM", after: "2:00 PM", order: [1200, 1400] },
  night: { before: "7:00 PM", after: "9:00 PM", order: [1900, 2100] },
};

const TIME_WORDS: Array<[string, Slot]> = [
  ["രാവിലെ", "morning"],
  ["morning", "morning"],
  ["afternoon", "afternoon"],
  ["noon", "afternoon"],
  ["evening", "night"],
  ["night", "night"],
  ["bedtime", "night"],
  ["ഉറങ്ങ", "night"],
  ["ഉച്ച", "afternoon"],
  ["രാത്രി", "night"],
  ["വൈകിട്ട", "night"],
  ["വൈകുന്നേര", "night"],
];

export type Reminder = {
  medicine: Medicine;
  slot: Slot;
  /** null when before/after food isn't known yet. */
  time: string | null;
  food: "before" | "after" | null;
  sort: number;
};

export type Unscheduled = { medicine: Medicine; reason: string };

const EN_TIMES: Array<[RegExp, number]> = [
  // Counts first: "twice daily" is two, not the "daily" in it (audit H4).
  [/\b(four times|4 times)\b/, 4],
  [/\b(thrice|three times|3 times)\b/, 3],
  [/\b(twice|two times|2 times)\b/, 2],
  [/\b(once|one time|1 time|daily|every day)\b/, 1],
];

function timesPerDay(frequency: string | null | undefined): number | null {
  if (!frequency) return null;
  const english = EN_TIMES.find(([re]) => re.test(frequency.toLowerCase()));
  if (english) return english[1];
  const text = normalizeMl(frequency);
  // "ഒരിക്കൽ", "ഒരിക്കലേ" (once).
  if (ONCE_WORDS.some((w) => text.includes(w))) return 1;
  const word = Object.keys(NUMBER_WORDS)
    .sort((a, b) => b.length - a.length)
    .find((n) => text.includes(n));
  return word ? NUMBER_WORDS[word] : null;
}

export function slotsFor(m: Medicine): Slot[] | null {
  const said = normalizeMl([m.spokenName, m.frequency, m.dose].filter(Boolean).join(" "));
  const named = TIME_WORDS.filter(([w]) => said.includes(w)).map(([, s]) => s);
  if (named.length > 0) return [...new Set(named)];

  const n = timesPerDay(m.frequency);
  if (n === null) return null;
  if (n <= 1) return ["morning"];
  if (n === 2) return ["morning", "night"];
  return ["morning", "afternoon", "night"];
}

export function remindersFor(m: Medicine): Reminder[] {
  if (m.status === "stopped" || m.when) return [];
  const slots = slotsFor(m);
  if (!slots) return [];
  const food = m.foodKind ?? null;
  return slots.map((slot) => ({
    medicine: m,
    slot,
    food,
    time: food ? TIMES[slot][food] : null,
    sort: food ? TIMES[slot].order[food === "before" ? 0 : 1] : TIMES[slot].order[0] - 1,
  }));
}

export function buildSchedule(record: VisitRecord): { reminders: Reminder[]; unscheduled: Unscheduled[] } {
  const reminders: Reminder[] = [];
  const unscheduled: Unscheduled[] = [];
  for (const m of record.medicines) {
    if (m.status === "stopped") continue;
    const list = remindersFor(m);
    if (list.length === 0) {
      const reason =
        m.when === "weekly"
          ? "Once a week: no daily reminder"
          : m.when === "as_needed"
            ? "Only when needed: no fixed reminder"
            : "How many times a day isn't clear";
      unscheduled.push({ medicine: m, reason });
      continue;
    }
    reminders.push(...list);
  }
  reminders.sort((a, b) => a.sort - b.sort);
  return { reminders, unscheduled };
}

/** "10:00 AM, 9:00 PM" — for a medicine card. */
export function reminderSummary(m: Medicine): string | null {
  const list = remindersFor(m);
  if (list.length === 0) return null;
  return list.map((r) => r.time ?? `${SLOT_LABEL[r.slot]} (time not set)`).join(", ");
}
