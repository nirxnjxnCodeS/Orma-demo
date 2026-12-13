/**
 * The family asks by voice on the dashboard: "How is Amma today?", "Did she
 * take her tablets?" Orma answers out loud, in English, from what is already
 * recorded: her check-ins, the reminder log, her medicines as she said them.
 *
 * Facts only, never advice: a medical question is pointed at her doctor.
 * Deterministic and tested, like her side.
 */

import { messageOf, type CallLog, type Patient } from "./history";
import { doctorNote } from "./checkin";
import { isEnglishText, referTo } from "./englishInput";
import { glossInline } from "./english";
import { buildSchedule, slotsFor } from "./schedule";

export type FamilyIntent =
  | "howIs" | "tablets" | "missed" | "list" | "nextVisit" | "changed" | "message" | "questions"
  | "warning" | "lastCall" | "medical" | "thanks" | "help";

const R: Array<[FamilyIntent, RegExp]> = [
  // Malayalam and Manglish, checked first: one clear word decides.
  ["missed", /മിസ്സ്|മിസ്|മറന്നോ|മറന്നു|കഴിക്കാതെ|കഴിച്ചില്ലേ|\bmarann|\bmiss aakk/i],
  ["changed", /മാറ്റിയ|മാറ്റം|മാറ്റി|നിർത്തിയ|പുതിയ ഗുളിക|\bmaatti/i],
  ["lastCall", /അവസാനം|എപ്പോഴാ വിളിച്ച|എപ്പോൾ വിളിച്ച|\bavasanam/i],
  ["questions", /ചോദിച്ചോ|ചോദിച്ചത്|ചോദിച്ചു|\bchodicho/i],
  ["warning", /പ്രശ്നമുണ്ടോ|പ്രശ്നം|അപകട|\bprashnam/i],
  ["nextVisit", /വിസിറ്റ്|ഡോക്ടറെ എന്ന്|ഡോക്ടറെ എപ്പോ|\bdoctore ennu/i],
  ["tablets", /\bgulika kazhicho|\bmarunnu kazhicho|\btablet kazhicho/i],
  ["howIs", /\bengane|\bsughamano|\bsukhamano/i],
  ["message", /\bparanjo\b|\benthenkilum paranj/i],
  ["nextVisit", /\bwhen (should|do|must) (we|i) (take|bring) (her|she) (to|for)\b/i],
  ["changed", /\b((did|has) the doctor (change|changed|add|added|stop|stopped|remove|removed|increase|reduce|cut|drop)|new (tablets?|medicines?|pills?|meds)|changes? (in|to) (her|she|the)|what did the doctor (say|tell))\b/i],
  ["thanks", /^(thanks?|thank you|ok(ay)?|great|cool|got it|fine)[ .!]*$/i],
  ["medical", /\b(should (she|i|we)|can (she|i|we) (give|take|stop|skip|increase|reduce)|is it (safe|ok|okay|serious|normal)|side ?-?effects?|what (is|does) (it|this|the \w+ (tablet|pill)) (for|do)|why (is|does) she|dose (too|right)|diagnos\w*|what'?s wrong|what is wrong|is (her|the) (bp|sugar|pressure|blood pressure|cholesterol|\w+ level) (serious|normal|high|low|ok|okay|bad|dangerous)|is she (dying|serious)|what (disease|illness))\b/i],
  ["warning", /\b(warnings?|alerts?|emergency|emergencies|urgent|108|anything (serious|worrying|bad)|red flags?|dangers?|danger signs?)\b/i],
  ["message", /\b(ask|asked|want|wants|wanted) (me|us|you to tell (me|us)) to\b/i],
  ["questions", /\b(questions?|what did she ask|did she ask|asked (orma|anything)|ask(ed)? anything)\b/i],
  ["message", /\b(message|did she (say|tell) (me|us|anything)|say anything (to|for) (me|us)|tell (me|us) anything|anything for (me|us)|what did (amma|mom|she) say)\b|സന്ദേശം|എന്തെങ്കിലും പറഞ്ഞോ/i],
  ["missed", /\b(missed|miss(ed)? (a |any )?(dose|tablet|medicine)s?|skipp?(ed)?|forgot|forget|forgotten|not taken|not (take|took|had)|didn't (take|have)|did not (take|have))\b/i],
  ["tablets", /\b((did|has|have) (she|amma|mom|mother|dad|achan|achchan) (take|taken|took|had|have)|tablets? (today|taken)|taken (her|the) (tablets?|medicines?|pills?)|take (her|the) (tablets?|medicines?)|(is|was) (she|amma|mom|mother) taking .*\b(properly|regularly|on time|correctly)|taking (her|the) (tablets?|pills?|medicines?) (properly|regularly|on time|correctly))\b|ഗുളിക കഴിച്ചോ|മരുന്ന് കഴിച്ചോ/i],
  ["list", /\b((what|which) (tablets|medicines|pills|meds)|her (tablets|medicines|meds|pills)|how many (tablets|medicines)|list|prescription|what is she taking|what('s| is) she on)\b|ഏതൊക്കെ ഗുളിക/i],
  ["nextVisit", /\b(next (visit|appointment|checkup|check-up|review)|when .*(doctor|hospital|visit|appointment)|appointment|follow ?-?up|tests?|scan)\b|ഡോക്ടറെ എന്ന|അടുത്ത തവണ/i],
  ["changed", /\b(what (did|has) the doctor (change|changed|stop|add)|what changed|anything (new|changed)|any changes?|what('s| is) new)\b/i],
  ["lastCall", /\b(last (call|spoke|talked|time)|when did (she|orma) (last )?(call|talk|speak)|did orma call|has orma called)\b/i],
  ["howIs", /\b(how (is|was|'s) (she|amma|mom|mother|achan|achchan|dad|her|grandma|ammachi)|is (she|amma|mom) (ok|okay|fine|alright|all right|well|good|better|sick|unwell)|how('s| is) (her )?(health|day|today)|how (she|amma) (is|feels)|feeling|any (problem|issue|symptom|complaint)s?|update|status|news)\b|എങ്ങനെയുണ്ട്|സുഖമാണോ/i],
];

/** Whatever the family calls her ("Mummy", "Achan", "grandma") is "she"; common typos fixed. */
const FAMILY_NAMES = /\b(amma|ammachi|ammumma|amme|mummy|mumma|mommy|mom|mum|mother|mama|grandma|granny|grandmother|nani|dad|daddy|papa|father|achan|achchan|acchan|appa|appachan|appooppan|grandpa|grandfather|muthassi|muthashi|my mother|my mom)\b/gi;
function normaliseFamily(q: string): string {
  return q
    .replace(/\b(my|our) (she)\b/gi, "she")
    .replace(FAMILY_NAMES, "she")
    .replace(/\b(my|our) she\b/gi, "she")
    .replace(/\btablet'?s\b/gi, "tablets")
    .replace(/\btabl?ts?\b/gi, "tablets")
    .replace(/\bmedicin(e)?ss?\b/gi, (m) => (/ss$/i.test(m) ? "medicines" : m))
    .replace(/\bpill'?s\b/gi, "pills")
    .replace(/\s+/g, " ");
}

export function familyIntent(q: string): FamilyIntent {
  const text = normaliseFamily(q.trim());
  if (!text) return "help";
  for (const [intent, re] of R) if (re.test(text)) return intent;
  // Any other wording: go by the words that matter. Tablets win over "tell/say".
  const t = text.toLowerCase();
  const tablets = /\b(tablets?|medicines?|medication|pills?|meds|capsules?|dose|doses|prescription|drugs?)\b|ഗുളിക|മരുന്ന്/.test(t);
  if (tablets && /\b(take|taken|took|taking|had|today|this morning|tonight|properly|regularly|on time)\b|കഴിച്ച|കഴിക്കുന്നുണ്ടോ/.test(t)) return "tablets";
  if (tablets) return "list";
  if (/\b(doctor|visit|hospital|clinic|appointment|checkup|review|test)\b|ഡോക്ടർ|ഡോക്ടറ|ആശുപത്രി|ടെസ്റ്റ്/.test(t)) return "nextVisit";
  if (/\b(message|said|say|says|tell|told|wants?|asked me)\b|പറഞ്ഞ/.test(t)) return "message";
  if (/\b(feel|feeling|felt|health|sick|ill|pain|fine|well|okay|ok|doing|condition|today)\b|സുഖ|വയ്യ|എങ്ങനെ/.test(t)) return "howIs";
  return "help";
}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
const time = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toUpperCase();
const sameDay = (a: number, b: Date) => new Date(a).toDateString() === b.toDateString();
const en = (s: string) => (isEnglishText(s) ? s : glossInline(s) || s);
const nameOf = (s: string) => referTo(en(s));
const cap = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());
const KIND: Record<CallLog["kind"], string> = { visit: "a doctor-visit call", dose: "a dose reminder", previsit: "a day-before-visit call", checkin: "a daily check-in", ask: "a call where she asked questions" };

/** One spoken answer for the family: in Malayalam if they asked in Malayalam, else English. */
export function familyAnswer(question: string, calls: CallLog[], patient: Patient, now: Date = new Date()): { intent: FamilyIntent; text: string; lang: "en" | "ml" } {
  if (/[\u0D00-\u0D7F]/.test(question)) return { ...familyAnswerMl(question, calls, patient, now), lang: "ml" };
  return { ...familyAnswerEn(question, calls, patient, now), lang: "en" };
}

/** "this morning at 11:00 AM", "yesterday evening at 7:00 PM", "on Friday, 11 Dec at 9:00 AM". */
export function whenSaid(ms: number, now: Date): string {
  const d = new Date(ms);
  const part = d.getHours() < 12 ? "morning" : d.getHours() < 17 ? "afternoon" : "evening";
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return `this ${part} at ${time(ms)}`;
  if (d.toDateString() === yest.toDateString()) return `yesterday ${part} at ${time(ms)}`;
  return `on ${day(ms)} at ${time(ms)}`;
}

/** Every intent in a question, in the order asked: "How is she and did she take her tablets?" */
export function familyIntents(q: string): FamilyIntent[] {
  const parts = q.split(/\?|\band also\b|\balso\b|\band\b|,|;|\bplus\b/i).map((x) => x.trim()).filter((x) => x.length > 2);
  const found: FamilyIntent[] = [];
  for (const p of parts.length > 1 ? parts : [q]) {
    const i = familyIntent(p);
    if (i !== "help" && !found.includes(i)) found.push(i);
  }
  return found.length ? found.slice(0, 3) : [familyIntent(q)];
}

const SLOT_WORD: Record<string, string> = { morning: "in the morning", afternoon: "in the afternoon", night: "at night" };
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** How she takes one tablet, in plain words: "in the morning, after food". */
function howEn(m: { dose?: string | null; frequency?: string | null; foodKind?: string | null; when?: string | null; spokenName: string; label?: string; status: string }): string {
  const slots = slotsFor(m as never);
  const parts: string[] = [];
  if (m.dose && isEnglishText(m.dose)) parts.push(/^\d+$|^(one|two|three|half)$/i.test(m.dose) ? `${m.dose} at a time` : m.dose);
  if (m.when === "as_needed") parts.push("only when needed");
  else if (m.when === "weekly") parts.push("once a week");
  else if (slots && slots.length) parts.push(list(slots.map((x) => SLOT_WORD[x])));
  else if (m.frequency) parts.push(en(m.frequency));
  if (m.foodKind) parts.push(`${m.foodKind} food`);
  return parts.join(", ");
}

function familyAnswerEn(question: string, calls: CallLog[], patient: Patient, now: Date): { intent: FamilyIntent; text: string } {
  const intents = familyIntents(question);
  if (intents.length > 1) {
    const texts = intents.map((i) => answerOne(i, calls, patient, now, false));
    return { intent: intents[0], text: texts.join(" ") };
  }
  // "Is she okay?" gets a yes/mostly/no first; "How is she?" gets the facts.
  const yesNo = /^\s*(is|are|was|does|did|has|have)\b/i.test(question);
  return { intent: intents[0], text: answerOne(intents[0], calls, patient, now, yesNo) };
}

function answerOne(intent: FamilyIntent, calls: CallLog[], patient: Patient, now: Date, yesNo = false): string {
  const who = patient.callsThem || "She";
  const real = calls.filter((c) => !c.sample);
  const newest = [...real].reverse();
  const latestVisit = newest.find((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const record = latestVisit?.record ?? newest.find((c) => c.record.medicines.length > 0)?.record;

  if (intent === "thanks") return "You're welcome.";
  if (intent === "medical") return `I can't answer that. Orma doesn't give medical advice, so please ask ${who}'s doctor. Her own questions for the doctor are on the printout.`;
  if (intent === "help") return `I can only tell you about ${who}: how she is, whether she took her tablets today, what she's taking, her next visit, what the doctor changed, or a message from her.`;
  if (real.length === 0) return `There's nothing from ${who} yet. Once she talks to Orma, I can tell you how she is.`;

  if (intent === "howIs") {
    const c = newest.find((x) => x.kind === "checkin" && x.checkin);
    if (!c?.checkin) {
      const mention = latestVisit?.record.mentions?.[0];
      return mention
        ? `There's no daily check-in yet. On the doctor-visit call she mentioned: "${en(mention)}".`
        : `${who} hasn't had a daily check-in yet, so I don't know how she's feeling. Orma asks her every day once check-ins start.`;
    }
    const k = c.checkin;
    const at = whenSaid(c.startedAt, now);
    if (k.symptoms.length === 0 && !(k.readings ?? []).length) return `${yesNo ? "Yes. " : ""}${who} said she's feeling fine. She told Orma ${at}.`;
    const symptoms = list(k.symptoms);
    const since = k.since ? ` ${/^(since|for|today)/i.test(en(k.since)) ? en(k.since) : `since ${en(k.since)}`}` : "";
    const trend = k.trend === "worse" ? ", and worse than the day before" : k.trend === "better" ? ", and better than the day before" : k.trend === "same" ? ", about the same as the day before" : "";
    const readings = (k.readings ?? []).map((r) => `${r.kind === "sugar" ? "sugar" : "BP"} ${r.value}${r.flag ? ` (${r.flag})` : ""}`);
    const body = `${who} said she has ${symptoms}${since}${trend}.${readings.length ? ` Her reading: ${list(readings)}.` : ""} She told Orma ${at}.`;
    if (k.level === "now") return `${who} reported a warning sign: ${symptoms}. Orma told her to call her doctor or 108 if it gets worse. Please call her now. She told Orma ${at}.`;
    if (k.level === "today") return `${yesNo ? "Not fully. " : ""}${body} It's worth calling her today.`;
    return `${yesNo ? "Mostly. " : ""}${body}`;
  }

  if (intent === "tablets" || intent === "missed") {
    const today = newest.filter((c) => c.kind === "dose" && sameDay(c.startedAt, now));
    const outcomes = today.flatMap((c) => c.record.medicines.filter((m) => m.doseOutcome).map((m) => ({ name: m.label ?? m.spokenName, outcome: m.doseOutcome!, at: c.startedAt })));
    const taken = outcomes.filter((o) => o.outcome === "taken");
    const missed = outcomes.filter((o) => o.outcome === "missed");
    // The next reminder today, so "not yet" comes with when.
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const upcoming = record
      ? buildSchedule(record).reminders.filter((r) => r.time).find((r) => toMin(r.time!) > nowMin)
      : undefined;
    const nextLine = upcoming ? ` The next reminder is at ${upcoming.time} for ${nameOf(upcoming.medicine.label ?? upcoming.medicine.spokenName)}.` : "";
    if (intent === "missed") {
      const n = doctorNote(real).missedDoses;
      if (missed.length) return `Yes. Today ${who} said "later" twice for ${list(missed.map((o) => nameOf(o.name)))}, so it's marked missed. You might want to call her.`;
      return n ? `Nothing missed today. Since the last doctor visit, ${n} dose${n === 1 ? " was" : "s were"} missed.` : `No. She hasn't missed a dose since the last doctor visit.`;
    }
    if (!outcomes.length) return `I can't tell yet: no reminder call has been answered today.${nextLine}`;
    if (taken.length && !missed.length) return `Yes. ${who} said she took ${list(taken.map((o) => `${nameOf(o.name)} at ${time(o.at)}`))}.${nextLine}`;
    if (!taken.length) return `Not yet. ${who} said "later" for ${list(missed.map((o) => nameOf(o.name)))}, so it's marked missed. You might want to call her.${nextLine}`;
    return `Partly. ${who} took ${list(taken.map((o) => `${nameOf(o.name)} at ${time(o.at)}`))}, but ${list(missed.map((o) => nameOf(o.name)))} is marked missed.${nextLine}`;
  }

  if (!record) return `${who} hasn't told Orma about a doctor visit yet, so I don't have her medicines.`;

  if (intent === "list") {
    const taking = record.medicines.filter((m) => m.status !== "stopped");
    const stopped = record.medicines.filter((m) => m.status === "stopped");
    if (!taking.length) return `${who} isn't taking any medicines right now, as she told it.`;
    const words = ["no", "one", "two", "three", "four", "five", "six"];
    const items = taking.map((m) => {
      const how = howEn(m);
      return `${nameOf(m.label ?? m.spokenName)}${how ? `, ${how}` : ""}`;
    });
    const unsure = taking.filter((m) => m.confirmation !== "confirmed");
    return `${who} takes ${words[taking.length] ?? taking.length} tablet${taking.length === 1 ? "" : "s"}: ${items.join("; ")}.${stopped.length ? ` The doctor stopped ${list(stopped.map((m) => nameOf(m.spokenName)))}.` : ""}${unsure.length ? ` ${cap(list(unsure.map((m) => nameOf(m.spokenName))))} wasn't fully clear on the call, so it's worth checking the slip.` : ""}`;
  }

  if (intent === "nextVisit") {
    const next = record.nextVisit ?? record.nextVisitRaw;
    const tests = record.tests.length ? ` She needs ${list(record.tests.map((t) => `a ${en(t)}`))} before it.` : "";
    return next ? `Her next doctor visit is ${en(next).replace(/^on /, "on ")}.${tests}` : `${who} didn't say when the next visit is. It should be on the doctor's slip.${tests}`;
  }

  if (intent === "changed") {
    const moved = record.medicines.filter((m) => m.status !== "continued");
    if (!moved.length) return `${who} said the doctor didn't change anything.`;
    const by = (st: string) => moved.filter((m) => m.status === st).map((m) => nameOf(m.spokenName));
    const parts: string[] = [];
    if (by("new").length) parts.push(`added ${list(by("new"))}`);
    if (by("changed").length) parts.push(`changed ${list(by("changed"))}`);
    if (by("stopped").length) parts.push(`stopped ${list(by("stopped"))}`);
    return `At the last visit, the doctor ${list(parts)}.`;
  }

  if (intent === "message") {
    const w = newest.find((c) => messageOf(c));
    const msg = w ? messageOf(w) : null;
    return msg && w ? `Yes. ${who} left you a message ${whenSaid(w.startedAt, now)}: "${en(msg)}".` : `No, ${who} hasn't left you a message.`;
  }

  if (intent === "questions") {
    const qs = doctorNote(real).questions;
    return qs.length ? `${who} asked ${qs.length === 1 ? "one question" : `${qs.length} questions`} for her doctor: ${qs.map((q) => `"${en(q.text)}"`).join("; ")}. They're on the printout.` : `${who} hasn't asked any questions for her doctor.`;
  }

  if (intent === "warning") {
    const w = newest.find((c) => c.checkin?.level === "now" || c.ask?.urgent || (c.kind === "visit" && c.familyNotified));
    return w ? `Yes. ${whenSaid(w.startedAt, now).replace(/^./, (x) => x.toUpperCase())}, ${who} reported ${w.checkin ? list(w.checkin.symptoms) : "a warning sign"}. Please call her.` : `No warning signs since the last doctor visit.`;
  }

  if (intent === "lastCall") {
    const c = newest[0];
    return `The last call was ${KIND[c.kind]}, ${whenSaid(c.startedAt, now)}.`;
  }
  return `You can ask me how ${who} is, or whether she took her tablets.`;
}

function toMin(t: string): number {
  const m = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return 0;
  const h = (Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  return h * 60 + Number(m[2]);
}

// ── Malayalam, for a family member who asks in Malayalam ─────────────────
const ST_ML: Record<string, string> = { new: "പുതിയത്", changed: "മാറ്റി", stopped: "നിർത്തി", continued: "പഴയതുപോലെ" };
const dayMl = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

function familyAnswerMl(question: string, calls: CallLog[], patient: Patient, now: Date): { intent: FamilyIntent; text: string } {
  const intent = familyIntent(question);
  const ML_NAMES: Record<string, string> = { amma: "അമ്മ", achan: "അച്ഛൻ", achchan: "അച്ഛൻ", acchan: "അച്ഛൻ", ammachi: "അമ്മച്ചി", appachan: "അപ്പച്ചൻ", ammumma: "അമ്മൂമ്മ", appooppan: "അപ്പൂപ്പൻ", muthassi: "മുത്തശ്ശി" };
  const who = ML_NAMES[(patient.callsThem || "").toLowerCase()] ?? (patient.callsThem || "അമ്മ");
  const real = calls.filter((c) => !c.sample);
  const newest = [...real].reverse();
  const latestVisit = newest.find((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const record = latestVisit?.record ?? newest.find((c) => c.record.medicines.length > 0)?.record;
  const say = (text: string) => ({ intent, text });
  const nm = (m: { label?: string; spokenName: string }) => m.label ?? m.spokenName;

  if (intent === "thanks") return say("ശരി.");
  if (intent === "medical") return say(`അതിന് ഉത്തരം പറയാൻ എനിക്ക് പറ്റില്ല. ഓർമ മെഡിക്കൽ ഉപദേശം തരില്ല. ${who}യുടെ ഡോക്ടറോട് ചോദിക്കണം.`);
  if (intent === "help") return say(`${who}ക്ക് എങ്ങനെയുണ്ട്, ഇന്ന് ഗുളിക കഴിച്ചോ, ഏതൊക്കെ ഗുളിക, അടുത്ത തവണ ഡോക്ടറെ എന്ന്, ${who} എന്തെങ്കിലും പറഞ്ഞോ. ഇതൊക്കെ എന്നോട് ചോദിക്കാം.`);
  if (real.length === 0) return say(`${who} ഇതുവരെ ഓർമയോട് ഒന്നും പറഞ്ഞിട്ടില്ല.`);

  if (intent === "howIs") {
    const c = newest.find((x) => x.kind === "checkin" && x.checkin);
    if (!c?.checkin) return say(`${who}യുമായി ഇതുവരെ ദിവസേനയുള്ള ചെക്ക്-ഇൻ നടന്നിട്ടില്ല.`);
    const k = c.checkin;
    const when = sameDay(c.startedAt, now) ? "ഇന്ന്" : dayMl(c.startedAt);
    if (k.symptoms.length === 0 && !(k.readings ?? []).length) return say(`${when} ചോദിച്ചപ്പോൾ ${who} സുഖമാണെന്ന് പറഞ്ഞു.`);
    const urgent = k.level === "now" ? " ഇത് അപകട സൂചനയാണ്. ഉടനെ വിളിക്കണം." : k.level === "today" ? " ഇന്ന് ഒന്ന് വിളിച്ചു നോക്കണം." : "";
    return say(`${when} ${who} പറഞ്ഞത്: “${k.said.join(" … ")}”.${urgent}`);
  }

  if (intent === "tablets" || intent === "missed") {
    const today = newest.filter((c) => c.kind === "dose" && sameDay(c.startedAt, now));
    const outcomes = today.flatMap((c) => c.record.medicines.filter((m) => m.doseOutcome).map((m) => ({ name: nm(m), outcome: m.doseOutcome!, at: c.startedAt })));
    const taken = outcomes.filter((o) => o.outcome === "taken");
    const missed = outcomes.filter((o) => o.outcome === "missed");
    if (intent === "missed") {
      const n = doctorNote(real).missedDoses;
      if (missed.length) return say(`ഇന്ന് ${missed.map((o) => o.name).join(", ")} കഴിച്ചിട്ടില്ല (രണ്ടു തവണ "പിന്നെ" എന്ന് പറഞ്ഞു). ഒന്ന് വിളിച്ചു നോക്കണം.`);
      return say(n ? `ഇന്ന് ഒന്നും മുടങ്ങിയിട്ടില്ല. കഴിഞ്ഞ തവണ ഡോക്ടറെ കണ്ടതിനു ശേഷം ${n} തവണ മുടങ്ങി.` : "കഴിഞ്ഞ തവണ ഡോക്ടറെ കണ്ടതിനു ശേഷം ഒന്നും മുടങ്ങിയിട്ടില്ല.");
    }
    if (!outcomes.length) return say(`ഇന്ന് ഓർമ്മിപ്പിക്കൽ കോളുകൾക്ക് ഇതുവരെ മറുപടി ഇല്ല. അതുകൊണ്ട് ${who} ഗുളിക കഴിച്ചോ എന്ന് പറയാൻ പറ്റില്ല.`);
    const parts: string[] = [];
    if (taken.length) parts.push(`${taken.map((o) => `${o.name} (${time(o.at)})`).join(", ")} കഴിച്ചു എന്ന് ${who} പറഞ്ഞു`);
    if (missed.length) parts.push(`${missed.map((o) => o.name).join(", ")} കഴിച്ചിട്ടില്ല`);
    return say(`ഇന്ന്: ${parts.join(". ")}.`);
  }

  if (!record) return say(`${who} ഡോക്ടറെ കണ്ടതിനെക്കുറിച്ച് ഇതുവരെ ഓർമയോട് പറഞ്ഞിട്ടില്ല.`);

  if (intent === "list") {
    const taking = record.medicines.filter((m) => m.status !== "stopped");
    const stopped = record.medicines.filter((m) => m.status === "stopped");
    const food = (k?: string | null) => (k === "before" ? "ഭക്ഷണത്തിന് മുമ്പ്" : k === "after" ? "ഭക്ഷണം കഴിഞ്ഞ്" : null);
    const one = (m: (typeof taking)[number]) => [nm(m), m.dose, m.frequency, food(m.foodKind)].filter(Boolean).join(", ");
    return say(
      taking.length
        ? `${who} ${taking.length} ഗുളിക കഴിക്കുന്നുണ്ട്: ${taking.map(one).join("; ")}.${stopped.length ? ` ${stopped.map(nm).join(", ")} നിർത്തി.` : ""}`
        : `${who} ഇപ്പോൾ ഗുളികയൊന്നും കഴിക്കുന്നില്ല എന്നാണ് പറഞ്ഞത്.`,
    );
  }
  if (intent === "nextVisit") {
    const next = record.nextVisit ?? record.nextVisitRaw;
    const tests = record.tests.length ? ` അതിനു മുമ്പ്: ${record.tests.join(", ")}.` : "";
    return say(next ? `അടുത്ത തവണ ഡോക്ടറെ കാണേണ്ടത്: ${next}.${tests}` : `അടുത്ത തവണ എന്നാണ് എന്ന് ${who} പറഞ്ഞിട്ടില്ല.${tests}`);
  }
  if (intent === "changed") {
    const moved = record.medicines.filter((m) => m.status !== "continued");
    return say(moved.length ? `കഴിഞ്ഞ തവണ: ${moved.map((m) => `${nm(m)}, ${ST_ML[m.status] ?? m.status}`).join("; ")}.` : "ഡോക്ടർ ഒന്നും മാറ്റിയില്ല എന്നാണ് പറഞ്ഞത്.");
  }
  if (intent === "message") {
    const w = newest.find((c) => messageOf(c));
    const msg = w ? messageOf(w) : null;
    return say(msg && w ? `${dayMl(w.startedAt)} ${time(w.startedAt)}ന് ${who} പറഞ്ഞു: “${msg}”.` : `${who} സന്ദേശം ഒന്നും പറഞ്ഞിട്ടില്ല.`);
  }
  if (intent === "questions") {
    const qs = doctorNote(real).questions;
    return say(qs.length ? `ഡോക്ടറോട് ചോദിക്കാൻ ${who} ചോദിച്ചത്: ${qs.map((q) => `“${q.text}”`).join("; ")}.` : `ഡോക്ടറോട് ചോദിക്കാൻ ${who} ഒന്നും ചോദിച്ചിട്ടില്ല.`);
  }
  if (intent === "warning") {
    const w = newest.find((c) => c.checkin?.level === "now" || c.ask?.urgent || (c.kind === "visit" && c.familyNotified));
    return say(w ? `ഉണ്ട്. ${dayMl(w.startedAt)} ${time(w.startedAt)}ന്: “${w.checkin?.said.join(" … ") ?? (w.ask ? "ചോദ്യങ്ങൾക്കിടയിൽ ഒരു അപകട സൂചന പറഞ്ഞു" : "എങ്ങനെയുണ്ടെന്ന് പറഞ്ഞു")}”. ഉടനെ വിളിക്കണം.` : "കഴിഞ്ഞ തവണ ഡോക്ടറെ കണ്ടതിനു ശേഷം അപകട സൂചനകൾ ഒന്നുമില്ല.");
  }
  if (intent === "lastCall") {
    const c = newest[0];
    return say(`അവസാന കോൾ ${dayMl(c.startedAt)} ${time(c.startedAt)}ന് ആയിരുന്നു.`);
  }
  return say(`${who}ക്ക് എങ്ങനെയുണ്ട്, ഗുളിക കഴിച്ചോ എന്നൊക്കെ എന്നോട് ചോദിക്കാം.`);
}
