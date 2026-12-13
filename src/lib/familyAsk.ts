/**
 * The family asks by voice on the dashboard: "How is Amma today?", "Did she
 * take her tablets?" Orma answers out loud, in English, from what is already
 * recorded: her check-ins, the reminder log, her medicines as she said them.
 *
 * Facts only, never advice: a medical question is pointed at her doctor.
 * Deterministic and tested, like her side.
 */

import type { CallLog, Patient } from "./history";
import { doctorNote } from "./checkin";
import { isEnglishText, referTo } from "./englishInput";
import { glossInline } from "./english";

export type FamilyIntent =
  | "howIs" | "tablets" | "missed" | "list" | "nextVisit" | "changed" | "message" | "questions"
  | "warning" | "lastCall" | "medical" | "thanks" | "help";

const R: Array<[FamilyIntent, RegExp]> = [
  ["thanks", /^(thanks?|thank you|ok(ay)?|great|cool|got it|fine)[ .!]*$/i],
  ["medical", /\b(should (she|i|we)|can (she|i|we) (give|take|stop|skip|increase|reduce)|is it (safe|ok|okay|serious|normal)|side ?-?effects?|what (is|does) (it|this|the \w+ (tablet|pill)) (for|do)|why (is|does) she|dose (too|right)|diagnos\w*|what('s| is) wrong|is she (dying|serious)|what (disease|illness))\b/i],
  ["warning", /\b(warning|alert|emergency|urgent|108|anything (serious|worrying|bad)|red flag|danger)\b/i],
  ["message", /\b(message|did she (say|tell|ask) (me|us|anything)|say anything (to|for) (me|us)|tell (me|us) anything|anything for (me|us)|what did (amma|mom|she) say)\b|സന്ദേശം|എന്തെങ്കിലും പറഞ്ഞോ/i],
  ["questions", /\b(questions?|what did she ask|did she ask|asked (orma|anything))\b/i],
  ["missed", /\b(missed|miss(ed)? (a |any )?(dose|tablet|medicine)s?|skipp?(ed)?|forgot|forgotten|not taken)\b/i],
  ["tablets", /\b((did|has|have) (she|amma|mom|mother|dad|achan|achchan) (take|taken|took|had)|tablets? (today|taken)|taken (her|the) (tablets?|medicines?|pills?)|take (her|the) (tablets?|medicines?))\b|ഗുളിക കഴിച്ചോ|മരുന്ന് കഴിച്ചോ/i],
  ["list", /\b((what|which) (tablets|medicines|pills|meds)|her (tablets|medicines|meds|pills)|how many (tablets|medicines)|list|prescription|what is she taking|what('s| is) she on)\b|ഏതൊക്കെ ഗുളിക/i],
  ["nextVisit", /\b(next (visit|appointment|checkup|check-up|review)|when .*(doctor|hospital|visit|appointment)|appointment|follow ?-?up|tests?|scan)\b|ഡോക്ടറെ എന്ന്/i],
  ["changed", /\b(what (did|has) the doctor (change|changed|stop|add)|what changed|anything (new|changed)|any changes?|what('s| is) new)\b/i],
  ["lastCall", /\b(last (call|spoke|talked|time)|when did (she|orma) (last )?(call|talk|speak)|did orma call|has orma called)\b/i],
  ["howIs", /\b(how (is|was|'s) (she|amma|mom|mother|achan|achchan|dad|her|grandma|ammachi)|is (she|amma|mom) (ok|okay|fine|alright|all right|well|good|better|sick|unwell)|how('s| is) (her )?(health|day|today)|how (she|amma) (is|feels)|feeling|any (problem|issue|symptom|complaint)s?|update|status|news)\b|എങ്ങനെയുണ്ട്|സുഖമാണോ/i],
];

export function familyIntent(q: string): FamilyIntent {
  const text = q.trim();
  if (!text) return "help";
  for (const [intent, re] of R) if (re.test(text)) return intent;
  return "help";
}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const sameDay = (a: number, b: Date) => new Date(a).toDateString() === b.toDateString();
const en = (s: string) => (isEnglishText(s) ? s : glossInline(s) || s);
const nameOf = (s: string) => referTo(en(s));
const cap = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());
const KIND: Record<CallLog["kind"], string> = { visit: "a doctor-visit call", dose: "a dose reminder", previsit: "a day-before-visit call", checkin: "a daily check-in", ask: "a call where she asked questions" };

/** One spoken answer for the family, in English. */
export function familyAnswer(question: string, calls: CallLog[], patient: Patient, now: Date = new Date()): { intent: FamilyIntent; text: string } {
  const intent = familyIntent(question);
  const who = patient.callsThem || "She";
  const real = calls.filter((c) => !c.sample);
  const newest = [...real].reverse();
  const latestVisit = newest.find((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const record = latestVisit?.record ?? newest.find((c) => c.record.medicines.length > 0)?.record;
  const say = (text: string) => ({ intent, text });

  if (intent === "thanks") return say("You're welcome.");
  if (intent === "medical") return say(`I can't answer that. Orma doesn't give medical advice. Please ask ${who}'s doctor. Her own questions for the doctor are on the printout.`);
  if (intent === "help") {
    return say(`You can ask me how ${who} is, whether she took her tablets today, what she's taking, when her next visit is, what the doctor changed, or if she left you a message.`);
  }
  if (real.length === 0) return say(`There's nothing from ${who} yet. Once she talks to Orma, I can tell you how she is.`);

  if (intent === "howIs") {
    const c = newest.find((x) => x.kind === "checkin" && x.checkin);
    if (!c?.checkin) {
      const mention = latestVisit?.record.mentions?.[0];
      return say(mention ? `No daily check-in yet. On the visit call she mentioned: "${en(mention)}".` : `${who} hasn't had a daily check-in yet, so I don't know how she's feeling.`);
    }
    const when = sameDay(c.startedAt, now) ? `this ${new Date(c.startedAt).getHours() < 12 ? "morning" : new Date(c.startedAt).getHours() < 17 ? "afternoon" : "evening"}` : `on ${day(c.startedAt)}`;
    const k = c.checkin;
    if (k.symptoms.length === 0 && !(k.readings ?? []).length) return say(`On the check-in ${when}, ${who} said she's feeling fine.`);
    const urgent = k.level === "now" ? " That's a warning sign: she was told to call her doctor or 108 if it gets worse. Please call her." : k.level === "today" ? " Worth a call today." : "";
    return say(`On the check-in ${when}, ${who} reported: ${k.summary || k.symptoms.join(", ")}${urgent}`);
  }

  if (intent === "tablets" || intent === "missed") {
    const today = newest.filter((c) => c.kind === "dose" && sameDay(c.startedAt, now));
    const outcomes = today.flatMap((c) => c.record.medicines.filter((m) => m.doseOutcome).map((m) => ({ name: m.label ?? m.spokenName, outcome: m.doseOutcome!, at: c.startedAt })));
    if (intent === "missed") {
      const note = doctorNote(real);
      const todayMissed = outcomes.filter((o) => o.outcome === "missed");
      if (todayMissed.length) return say(`Today ${who} said "later" twice for ${todayMissed.map((o) => nameOf(o.name)).join(", ")}, so it's marked missed. You might want to call her.`);
      return say(note.missedDoses ? `Nothing missed today. Since the last visit, ${note.missedDoses} dose${note.missedDoses === 1 ? " was" : "s were"} missed.` : `No missed doses since the last visit.`);
    }
    if (!outcomes.length) return say(`No reminder calls have been answered today yet, so I can't say whether ${who} took her tablets.`);
    const taken = outcomes.filter((o) => o.outcome === "taken");
    const missed = outcomes.filter((o) => o.outcome === "missed");
    const parts: string[] = [];
    if (taken.length) parts.push(`${who} said she took ${taken.map((o) => `${nameOf(o.name)} at ${time(o.at)}`).join(", ")}`);
    if (missed.length) parts.push(`${missed.map((o) => nameOf(o.name)).join(", ")} ${missed.length === 1 ? "is" : "are"} marked missed`);
    return say(`Today: ${parts.join(". ")}.`);
  }

  if (!record) return say(`${who} hasn't told Orma about a doctor visit yet, so I don't have her medicines.`);

  if (intent === "list") {
    const taking = record.medicines.filter((m) => m.status !== "stopped");
    const stopped = record.medicines.filter((m) => m.status === "stopped");
    const one = (m: (typeof taking)[number]) => {
      const how = [m.dose, m.frequency].filter(Boolean).map((x) => en(x!)).join(", ");
      return `${nameOf(m.label ?? m.spokenName)}${how ? `, ${how}` : ""}${m.foodKind ? `, ${m.foodKind} food` : ""}`;
    };
    return say(
      taking.length
        ? `${who} is taking ${taking.length}: ${taking.map(one).join("; ")}.${stopped.length ? ` Stopped: ${stopped.map((m) => nameOf(m.spokenName)).join(", ")}.` : ""}`
        : `${who} isn't taking any medicines right now, as she told it.`,
    );
  }

  if (intent === "nextVisit") {
    const next = record.nextVisit ?? record.nextVisitRaw;
    const tests = record.tests.length ? ` Tests before it: ${record.tests.map(en).join(", ")}.` : "";
    return say(next ? `${who}'s next visit: ${en(next)}.${tests}` : `${who} didn't say when the next visit is.${tests}`);
  }

  if (intent === "changed") {
    const moved = record.medicines.filter((m) => m.status !== "continued");
    if (!moved.length) return say(`${who} said the doctor didn't change anything.`);
    return say(`At the last visit: ${moved.map((m) => `${nameOf(m.spokenName)} ${m.status === "new" ? "is new" : m.status}`).join("; ")}.`);
  }

  if (intent === "message") {
    const w = newest.find((c) => c.checkin?.familyMessage || c.ask?.familyMessage);
    const msg = w?.checkin?.familyMessage ?? w?.ask?.familyMessage;
    return say(msg && w ? `On ${day(w.startedAt)} at ${time(w.startedAt)}, ${who} said: "${en(msg)}".` : `${who} hasn't left you a message.`);
  }

  if (intent === "questions") {
    const qs = doctorNote(real).questions;
    return say(qs.length ? `${who} asked ${qs.length === 1 ? "one question" : `${qs.length} questions`} for her doctor: ${qs.map((q) => `"${en(q.text)}"`).join("; ")}.` : `${who} hasn't asked any questions for her doctor.`);
  }

  if (intent === "warning") {
    const w = newest.find((c) => c.checkin?.level === "now" || c.ask?.urgent || (c.kind === "visit" && c.familyNotified));
    return say(w ? `Yes. On ${day(w.startedAt)} at ${time(w.startedAt)}: ${w.checkin?.summary ?? (w.ask ? "she mentioned a warning sign while asking questions" : "she mentioned how she is feeling")}. Please call her.` : `No warning signs since the last visit.`);
  }

  if (intent === "lastCall") {
    const c = newest[0];
    return say(`The last call was ${KIND[c.kind]} on ${day(c.startedAt)} at ${time(c.startedAt)}.`);
  }

  return say(cap(`you can ask me how ${who} is, or whether she took her tablets.`));
}
