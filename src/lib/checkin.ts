/**
 * The daily check-in: Orma rings, asks how she is, and listens.
 *
 * What it keeps is what she said, by day, with a plain English label for the
 * family ("dizziness", "chest pain"). It never says what the cause might be:
 * Orma gives no medical advice. What it does is make sure nothing she said
 * between visits is lost, and put it in front of the doctor in one page.
 *
 * Deterministic, like the rest of the reader: no model, so it runs with no key
 * and says the same thing every time.
 */

import { isEnglishText } from "./englishInput";
import { maxLevel, readingLevel, readReadings, readSeverity, readSymptoms, summarise, type Level, type Reading } from "./symptoms";
import type { CallLog } from "./history";
import type { VisitRecord } from "./types";

export type CheckIn = {
  /** Her words, every answer, verbatim. */
  said: string[];
  /** Plain English labels for what she reported: "dizziness", "chest pain". */
  symptoms: string[];
  /** "since yesterday", "ഇന്നലെ മുതൽ": her words. */
  since: string | null;
  /** Compared with yesterday, as she put it. */
  trend: "better" | "same" | "worse" | null;
  /** She said she's fine and named nothing. */
  fine: boolean;
  /** A warning sign: the family is told at once. */
  urgent: boolean;
  /** now: family + 108 advice; today: family told; note: for the doctor. */
  level?: Level | null;
  /** Readings she said aloud: "sugar 250", "BP 160/100". */
  readings?: Reading[];
  /** One line for the doctor, from her words only. */
  summary?: string;
  /** What she asked Orma to tell her family, word for word. */
  familyMessage?: string;
};

const FINE_EN = /\b(fine|good|great|ok|okay|alright|all right|well|better|no problem|nothing|no issues?|not bad)\b/i;
const FINE_ML = /(സുഖം|സുഖമാണ്|കുഴപ്പമില്ല|കുഴപ്പം ഇല്ല|നല്ലത്|നന്നായി|പ്രശ്നമില്ല|ഒന്നുമില്ല|ഒന്നും ഇല്ല)/;

/** Labels for what she said, in either language. */
export function checkinSymptoms(text: string): string[] {
  return readSymptoms(text).map((f) => f.label);
}

export function saysFine(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return isEnglishText(t) ? FINE_EN.test(t) : FINE_ML.test(t);
}

/** "since yesterday", "for three days", "ഇന്നലെ മുതൽ", "രണ്ടു ദിവസമായി": her words. */
export function readSince(text: string): string | null {
  if (isEnglishText(text)) {
    const m = text.match(/\b(since (?:this |last )?[a-z0-9]+(?: days?| weeks?| hours?)?|for (a |one |two |three |four |five |\d+ )?(few )?(days?|weeks?|hours?)|(this|last) (morning|night|evening|week)|today|yesterday|this morning|last night|\d+ days?)\b/i);
    return m ? m[0].trim() : null;
  }
  const m = text.match(/(ഇന്നലെ മുതൽ|ഇന്നലെ|ഇന്ന് രാവിലെ|ഇന്ന്|രാവിലെ മുതൽ|രാത്രി മുതൽ|[^\s]+ ദിവസമായി|[^\s]+ ദിവസം|ഒരാഴ്ച|ആഴ്ചയായി)/);
  return m ? m[0] : null;
}

/** Compared with yesterday: "worse", "a bit better", "same", "കൂടുതലാണ്", "കുറവുണ്ട്". */
export function readTrend(text: string): CheckIn["trend"] {
  if (isEnglishText(text)) {
    if (/\b(worse|more than yesterday|increased|increasing|getting worse)\b/i.test(text) && !/\bnot worse\b/i.test(text)) return "worse";
    if (/\b(better|less|reduced|improving|improved|going down)\b/i.test(text)) return "better";
    if (/\b(same|no change|similar|like yesterday)\b/i.test(text)) return "same";
    return null;
  }
  if (/(കൂടുതൽ|കൂടി|കൂടുന്നു|കൂടുതലാണ്)/.test(text)) return "worse";
  if (/(കുറവ്|കുറഞ്ഞു|കുറവുണ്ട്|ഭേദം|നല്ലത്)/.test(text)) return "better";
  if (/(അതുപോലെ|ഒരുപോലെ|മാറ്റമില്ല|അങ്ങനെ തന്നെ)/.test(text)) return "same";
  return null;
}

export const isUrgent = (symptoms: string[]) => symptoms.some((s) => RULE_LEVEL(s) === "now");
const RULE_LEVEL = (label: string): Level | null => readSymptoms(label).find((f) => f.label === label)?.level ?? null;

/** A check-in from her answers, in order. */
export function buildCheckIn(answers: string[]): CheckIn {
  const said = answers.map((a) => a.trim()).filter(Boolean);
  const found = said.flatMap((a) => readSymptoms(a));
  const symptoms = [...new Set(found.map((f) => f.label))];
  const readings = said.flatMap(readReadings);
  const since = said.map(readSince).find(Boolean) ?? null;
  const trend = said.map(readTrend).filter(Boolean).pop() ?? null;
  // Severe "note" symptoms (a very bad headache) go to "today"; readings carry their own level.
  const severe = said.some((a) => readSeverity(a) === "severe");
  const base = maxLevel([...found.map((f) => f.level), ...readings.map(readingLevel)]);
  const level = base === "note" && severe ? "today" : base;
  return {
    said,
    symptoms,
    since,
    trend,
    fine: symptoms.length === 0 && readings.length === 0 && said.some(saysFine),
    urgent: level === "now",
    level,
    readings,
    summary: summarise(said, trend, since),
  };
}

// --- The note for the doctor -------------------------------------------------

export type NoteDay = { day: string; at: number; symptoms: string[]; said: string[]; summary: string[]; urgent: boolean; doses: { taken: number; missed: number } };
export type DoctorNote = {
  since: number | null;
  days: NoteDay[];
  /** Facts only: "Dizziness reported on 3 days (12, 13, 14 Dec)". */
  patterns: string[];
  missedDoses: number;
  takenDoses: number;
  changedAtLastVisit: string[];
  /** Questions she asked Orma that are for her doctor, in her words. */
  questions: Array<{ day: string; text: string }>;
};

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayLabel = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/**
 * Everything since the last visit, day by day: what she reported, doses taken
 * and missed, and which tablets changed at that visit. Patterns are counts
 * and dates, never a cause.
 */
export function doctorNote(calls: CallLog[]): DoctorNote {
  const visits = calls.filter((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const lastVisit = visits[visits.length - 1] ?? null;
  const since = lastVisit?.startedAt ?? null;
  const after = calls.filter((c) => since === null || c.startedAt >= since);

  const byDay = new Map<string, NoteDay>();
  const dayOf = (ms: number) => {
    const k = dayKey(ms);
    if (!byDay.has(k)) byDay.set(k, { day: dayLabel(ms), at: ms, symptoms: [], said: [], summary: [], urgent: false, doses: { taken: 0, missed: 0 } });
    return byDay.get(k)!;
  };
  let missedDoses = 0;
  let takenDoses = 0;
  for (const c of after) {
    if (c.kind === "checkin" && c.checkin) {
      const d = dayOf(c.startedAt);
      for (const s of c.checkin.symptoms) if (!d.symptoms.includes(s)) d.symptoms.push(s);
      d.said.push(...c.checkin.said.filter((s) => !saysFine(s) || checkinSymptoms(s).length > 0));
      d.urgent ||= c.checkin.urgent;
      if (c.checkin.summary) d.summary.push(c.checkin.summary);
    }
    if (c.kind === "visit" && (c.record.mentions ?? []).length > 0) {
      const d = dayOf(c.startedAt);
      for (const m of c.record.mentions ?? []) {
        for (const s of checkinSymptoms(m)) if (!d.symptoms.includes(s)) d.symptoms.push(s);
        d.said.push(m);
      }
    }
    if (c.kind === "dose") {
      const outcome = c.record.medicines.find((m) => m.doseOutcome)?.doseOutcome;
      const d = dayOf(c.startedAt);
      if (outcome === "missed") {
        d.doses.missed += 1;
        missedDoses += 1;
      } else if (outcome === "taken") {
        d.doses.taken += 1;
        takenDoses += 1;
      }
    }
  }
  const days = [...byDay.values()].sort((a, b) => a.at - b.at);

  // Counts and dates only.
  const patterns: string[] = [];
  const counts = new Map<string, NoteDay[]>();
  for (const d of days) for (const s of d.symptoms) counts.set(s, [...(counts.get(s) ?? []), d]);
  for (const [s, ds] of counts) {
    if (ds.length >= 2) {
      const first = ds[0];
      const daysAfter = since !== null ? Math.round((first.at - since) / 86_400_000) : null;
      const label = s.replace(/^[a-z]/, (c) => c.toUpperCase());
      patterns.push(
        `${label} reported on ${ds.length} days (${ds.map((d) => d.day).join(", ")})` +
          (daysAfter !== null && daysAfter >= 1 ? `, first ${daysAfter} day${daysAfter === 1 ? "" : "s"} after the last visit.` : "."),
      );
    }
  }
  const worse = after.filter((c) => c.kind === "checkin" && c.checkin?.trend === "worse").length;
  if (worse >= 2) patterns.push(`She said it was worse than the day before on ${worse} check-ins.`);
  if (missedDoses > 0) patterns.push(`${missedDoses} dose${missedDoses === 1 ? "" : "s"} missed since the last visit.`);

  const changedAtLastVisit = (lastVisit?.record.medicines ?? [])
    .filter((m) => m.status === "new" || m.status === "changed" || m.status === "stopped")
    .map((m) => `${m.spokenName} (${m.status})`);

  const questions = after
    .filter((c) => c.kind === "ask" && c.ask)
    .flatMap((c) => c.ask!.forDoctor.map((text) => ({ day: dayLabel(c.startedAt), text })));
  return { since, days, patterns, missedDoses, takenDoses, changedAtLastVisit, questions };
}

/**
 * A sample week of check-ins, for showing the doctor note without waiting a
 * week. Marked as sample on the dashboard; never mixed up with her calls.
 */
export function sampleWeek(now: number, record: VisitRecord): CallLog[] {
  const day = 86_400_000;
  const mk = (daysAgo: number, said: string[], kind: "checkin" | "dose" = "checkin", missed = false): CallLog => {
    const at = now - daysAgo * day;
    const checkin = buildCheckIn(said);
    return {
      id: `sample-${daysAgo}-${kind}`,
      kind,
      startedAt: at,
      endedAt: at + 60_000,
      lines: said.map((s) => ({ who: "patient" as const, ml: s, at })),
      record: kind === "dose"
        ? { ...record, medicines: record.medicines.map((m, i) => (i === 0 ? { ...m, doseOutcome: missed ? ("missed" as const) : ("taken" as const) } : m)) }
        : record,
      familyNotified: kind === "dose" ? missed : checkin.urgent,
      mode: "demo",
      endedEarly: false,
      checkin: kind === "checkin" ? checkin : undefined,
      sample: true,
    };
  };
  return [
    mk(5, ["സുഖമാണ്, കുഴപ്പമില്ല"]),
    mk(4, ["ചെറിയ തലകറക്കം ഉണ്ട്", "ഇന്ന് രാവിലെ മുതൽ"]),
    mk(4, ["പിന്നെ കഴിക്കാം"], "dose", true),
    mk(3, ["തലകറക്കം ഉണ്ട്", "ഇന്നലെ മുതൽ", "കൂടുതലാണ്"]),
    mk(2, ["തലകറക്കം, ക്ഷീണവും ഉണ്ട്", "രണ്ടു ദിവസമായി", "കൂടുതലാണ്"]),
    mk(2, ["കഴിച്ചു"], "dose"),
    mk(1, ["കുറച്ച് ഭേദമുണ്ട്", "ക്ഷീണം ഉണ്ട്"]),
  ];
}

