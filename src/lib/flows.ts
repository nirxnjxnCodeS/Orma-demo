/**
 * The calls, as plain async functions over a CallIO.
 *
 * The same conversation the browser runs (useCall.ts), with the React state
 * replaced by optional hooks, so a server can run it too — for a real phone
 * call, where say() becomes audio played into the call and listen() becomes
 * the caller's recorded answer.
 *
 * Kept in step with useCall.ts by hand for now; nothing here is new behaviour.
 */

import { STRINGS } from "@/strings";
import { isFiller, isNoise, isRepeatRequest } from "./malayalam";
import { applyAnswer, extraAfterNothing, gentle, keepWhatSheSaid, nextQuestion, recapLines, saysNothingMore, type Question } from "./conversation";
import { extract } from "./extract";
import { carryForward } from "./changes";
import { referTo, tookItEn, tookIt } from "./englishInput";
import { buildCheckIn, checkinSymptoms, readSince, type CheckIn } from "./checkin";
import { answer, intentOf, LINES, type AskContext } from "./ask";
import { FAMILY_LINES, readFamilyMessage } from "./family";
import { emptyRecord, type VisitRecord } from "./types";
import type { Phase } from "./machine";
import type { CallIO } from "./io";

export type FlowHooks = {
  onPhase?: (phase: Phase) => void;
  onRecord?: (record: VisitRecord) => void;
  /** The question being asked now, and the medicine row it is about. */
  onQuestion?: (question: Question | null, askingId: string | null) => void;
};

export async function runVisitFlow(io: CallIO, hooks: FlowHooks = {}, previous?: VisitRecord | null): Promise<VisitRecord> {
  const phase = (p: Phase) => hooks.onPhase?.(p);
  const show = (r: VisitRecord) => hooks.onRecord?.(r);

  phase("LISTENING");
  await io.say(STRINGS.call.prompt);

  let transcript = await io.listen("utterance", 0);
  if (!transcript.trim()) {
    await io.say(STRINGS.confirm.didntCatch);
    transcript = await io.listen("utterance", 1);
  }
  if (!transcript.trim()) {
    await io.say(STRINGS.confirm.goodbye);
    phase("ENDED");
    return emptyRecord;
  }

  phase("PROCESSING");
  await io.say(STRINGS.call.oneMoment);

  let draft = extract(transcript);

  let silent = 0;

  let gaveUpOnSilence = false;

  let toldAboutSymptom = false;

  /** She said how she feels: on an English call, Orma says to tell family or a doctor. Never advice. */

  const saySymptomOnce = async () => {

    if (toldAboutSymptom || !(draft.mentions ?? []).length) return;

    toldAboutSymptom = true;

    if (draft.dominantLanguage === "en") await io.say({ en: STRINGS.symptom.en });

  };

  if (draft.dominantLanguage === "other") {
    show(draft);
    await io.say({ en: STRINGS.unsupportedLanguage.en });
    phase("SUMMARY");
    return draft;
  }

  /** Fold a later answer into the draft; anything unrecognised is kept as a note. */
  const merge = (said: string): boolean => {
    const extra = extract(said);
    const found = extra.medicines.length > 0 || extra.tests.length > 0 || Boolean(extra.nextVisitRaw);
    if (!found) {
      draft = keepWhatSheSaid(draft, said, false);
      show(draft);
      return false;
    }
    // A tablet from last time that she now names herself replaces its carried row.
    const named = new Set(extra.medicines.map((x) => x.spokenName));
    const kept = draft.medicines.filter((x) => !(x.fromLastVisit && x.confirmation !== "confirmed" && named.has(x.spokenName)));
    const offset = kept.reduce((n, x) => Math.max(n, Number(x.id.replace(/\D/g, "")) || 0), 0);
    draft = {
      ...draft,
      medicines: [...kept, ...extra.medicines.map((m, i) => ({ ...m, id: `m${offset + i + 1}` }))],
      tests: [...draft.tests, ...extra.tests.filter((t) => !draft.tests.includes(t))],
      mentions: [...(draft.mentions ?? []), ...(extra.mentions ?? [])],
      notes: [...(draft.notes ?? []), ...(extra.notes ?? [])],
      ...(extra.nextVisitRaw && !draft.nextVisit
        ? { nextVisitRaw: extra.nextVisitRaw, nextVisitConfirmation: "unconfirmed" as const, nextVisitReasks: 0 }
        : {}),
    };
    show(draft);
    return true;
  };

  if (draft.medicines.length === 0) draft = { ...draft, notes: draft.notes?.length || draft.mentions?.length ? draft.notes : [transcript.trim()] };
  show(draft);

  // Tablets from the last visit she didn't mention: asked about, not dropped.

  draft = carryForward(draft, previous);

  await saySymptomOnce();

  phase("CONFIRMING");
  for (let attempt = 0; attempt < 2 && draft.medicines.length === 0; attempt += 1) {
    await io.say(STRINGS.confirm.whichTablets);
    const answer = await io.listen("whichTablets", attempt);
    if (answer.trim()) merge(answer);
  }
  if (draft.medicines.length > 0) await io.say(STRINGS.confirm.opening);

  const confirmAll = async () => {
    for (let guard = 0; guard < 60; guard += 1) {
      const q = nextQuestion(draft);
      if (!q) break;

      const key = q.kind === "nextVisit" ? "nextVisit" : q.kind === "food" ? `food-${q.medicineId}` : q.medicineId;
      const target = q.kind !== "nextVisit" ? draft.medicines.find((m) => m.id === q.medicineId) : null;
      const attempt =
        q.kind === "food" ? (target?.foodReasks ?? 0) : q.kind === "medicine" ? (target?.reasks ?? 0) : draft.nextVisitReasks;

      hooks.onQuestion?.(q, q.kind !== "nextVisit" ? q.medicineId : null);
      if (q.kind === "medicine") {
        draft = {
          ...draft,
          medicines: draft.medicines.map((m) => (m.id === q.medicineId ? { ...m, confirmation: "asking" as const } : m)),
        };
        show(draft);
      }

      // A second try is asked shorter and slower: she didn't catch it the first time.
      await io.say(attempt > 0 ? gentle(q, draft) : { ml: q.ml, en: q.en });
      let answer = await io.listen(key, attempt);
      // "ഒന്നുകൂടി പറയാമോ?", "മനസ്സിലായില്ല": she wants the question again. Repeat
      // it, shorter and slower, without using up one of her two tries.
      for (let again = 0; again < 2 && isRepeatRequest(answer); again += 1) {
        await io.say(gentle(q, draft));
        answer = await io.listen(key, attempt);
      }

      const result = applyAnswer(draft, q, answer);
      draft = result.record;

      // Her own question, a symptom or words Orma couldn't place are kept.

      draft = keepWhatSheSaid(draft, answer, result.outcome === "confirmed");

      await saySymptomOnce();

      // Three non-answers in a row (silence, "yes", "I don't know"): she may have
      // stepped away or can't hear. Stop asking; rows stay unconfirmed, the call closes politely.

      // A "yes" to "white tablet, twice a day. Is that right?" is an answer, not silence.
      const answeredCheck = q.kind === "medicine" && q.stated && result.outcome === "confirmed";
      silent = answeredCheck || (answer.trim() && !isFiller(answer)) ? 0 : silent + 1;

      if (silent >= 3) {

        gaveUpOnSilence = true;

        break;

      }
      show(draft);

      if (result.outcome === "reask") {
        await io.say({ ...STRINGS.confirm.didntCatch, slow: true });
      } else if (result.outcome === "gaveup" && q.kind === "medicine") {
        draft = {
          ...draft,
          medicines: draft.medicines.map((m) => (m.id === q.medicineId ? { ...m, confirmation: "unconfirmed" as const } : m)),
        };
        show(draft);
      }
    }
    hooks.onQuestion?.(null, null);
  };

  await confirmAll();

  for (let round = 0; round < 2 && !gaveUpOnSilence; round += 1) {
    await io.say(STRINGS.confirm.anythingElse);
    const more = await io.listen("anythingElse", round);
    if (saysNothingMore(more)) {
      // "Nothing else, but eat less sugar": the advice is kept as a note.
      const extra = extraAfterNothing(more);
      if (extra) draft = { ...draft, notes: [...(draft.notes ?? []), extra] };
      show(draft);
      break;
    }
    if (!more.trim()) {
      await io.say({ ...STRINGS.confirm.didntCatch, slow: true });
      continue;
    }
    if (merge(more)) await confirmAll();
  }

  // Read back what was written down, in her words, before closing.
  for (const line of recapLines(draft)) await io.say(line);
  // Her voice message to the family, word for word (not if she had gone quiet).
  if (!gaveUpOnSilence) {
    const message = await askForFamilyMessage(io);
    if (message) {
      draft = { ...draft, familyMessage: message.text, mentions: message.urgent ? [...(draft.mentions ?? []), message.text] : draft.mentions };
      show(draft);
    }
  }
  await io.say(STRINGS.confirm.closing);
  if (draft.medicines.some((m) => m.status !== "stopped")) await io.say(STRINGS.confirm.reminderPromise);
  await io.say(STRINGS.confirm.goodbye);
  phase("SUMMARY");
  return draft;
}

/**
 * The reminder call. "Later" twice — or no answer — marks the dose missed and
 * tells the family. (The family voice note is browser-only for now: on the
 * phone it is skipped.)
 */
export async function runDoseFlow(
  io: CallIO,
  current: VisitRecord,
  hooks: FlowHooks = {},
): Promise<{ record: VisitRecord; notified: boolean }> {
  const target =
    current.medicines.find((m) => m.status !== "stopped" && m.confirmation === "confirmed") ??
    current.medicines.find((m) => m.status !== "stopped");
  if (!target) {
    hooks.onPhase?.("ENDED");
    return { record: current, notified: false };
  }
  const mark = (outcome: "taken" | "missed"): VisitRecord => ({
    ...current,
    medicines: current.medicines.map((m) => (m.id === target.id ? { ...m, doseOutcome: outcome } : m)),
  });

  hooks.onPhase?.("CONFIRMING");
  hooks.onQuestion?.(null, target.id);

  let laters = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const name = target.label ?? target.spokenName;
    await io.say(
      attempt === 0
        ? { ml: STRINGS.doseCall.opening.ml.replaceAll("{name}", name), en: STRINGS.doseCall.opening.en.replaceAll("{name}", referTo(name)) }
        : // Second time: shorter and slower.
          { ml: `${name}. കഴിച്ചോ?`, en: `${referTo(name).replace(/^[a-z]/, (c) => c.toUpperCase())}. Have you taken it?`, slow: true },
    );
    let answer = await io.listen(`dose-${target.id}`, attempt);
    if (isRepeatRequest(answer)) {
      await io.say({ ml: `${name}. കഴിച്ചോ?`, en: `${referTo(name).replace(/^[a-z]/, (c) => c.toUpperCase())}. Have you taken it?`, slow: true });
      answer = await io.listen(`dose-${target.id}`, attempt);
    }
    if (tookIt(answer)) {
      const next = mark("taken");
      hooks.onRecord?.(next);
      await io.say(STRINGS.confirm.goodbye);
      hooks.onPhase?.("SUMMARY");
      return { record: next, notified: false };
    }
    laters += 1;
  }

  const next = laters >= 2 ? mark("missed") : current;
  hooks.onRecord?.(next);
  await io.say(STRINGS.confirm.goodbye);
  hooks.onPhase?.("SUMMARY");
  return { record: next, notified: laters >= 2 };
}


/**
 * "Anything you'd like me to tell your family?" Her answer, word for word, or
 * null. One repeat if she asks; silence or a "no" is no message.
 */
export async function askForFamilyMessage(io: CallIO): Promise<{ text: string; urgent: boolean } | null> {
  await io.say(FAMILY_LINES.ask);
  let heard = await io.listen("family-message", 0);
  let read = readFamilyMessage(heard);
  if (read.kind === "repeat") {
    await io.say({ ...FAMILY_LINES.ask, slow: true });
    heard = await io.listen("family-message", 1);
    read = readFamilyMessage(heard);
  }
  if (read.kind !== "message") return null;
  if (read.urgent) await io.say(LINES.urgent);
  else await io.say(FAMILY_LINES.will);
  return { text: read.text, urgent: read.urgent };
}

/**
 * The daily check-in. "How are you today?", then, if she names something:
 * since when, and better or worse than yesterday. Orma writes it down for the
 * doctor and never says what the cause might be. A warning sign (chest pain,
 * a fall, breathlessness, fainting, bleeding) is passed to the family at once.
 */
export async function runCheckinFlow(io: CallIO, hooks: FlowHooks = {}): Promise<CheckIn> {
  hooks.onPhase?.("CONFIRMING");
  const answers: string[] = [];
  const ask = async (line: { ml: string; en: string }, key: string) => {
    await io.say(line);
    let a = await io.listen(key, 0);
    for (let again = 0; again < 2 && isRepeatRequest(a); again += 1) {
      await io.say({ ...line, slow: true });
      a = await io.listen(key, 0);
    }
    if (!a.trim() || isNoise(a)) {
      await io.say({ ...STRINGS.confirm.didntCatch, slow: true });
      await io.say({ ...line, slow: true });
      a = await io.listen(key, 1);
    }
    if (isNoise(a)) a = "";
    if (a.trim()) answers.push(a);
    return a;
  };

  const first = await ask(STRINGS.checkin.opening, "checkin-open");
  let found = checkinSymptoms(first);
  // "I'm okay" but not a clear no: one gentle, specific question.
  if (found.length === 0 && first.trim()) {
    const more = await ask(STRINGS.checkin.anything, "checkin-more");
    found = checkinSymptoms(more);
  }
  if (found.length > 0) {
    if (!readSince(answers.join(" "))) await ask(STRINGS.checkin.since, "checkin-since");
    await ask(STRINGS.checkin.trend, "checkin-trend");
  }
  const checkin = buildCheckIn(answers);
  if (checkin.level === "now") await io.say(STRINGS.checkin.urgent);
  else if (checkin.level === "today") await io.say(STRINGS.checkin.today);
  else if (checkin.symptoms.length > 0 || (checkin.readings ?? []).length > 0) await io.say(STRINGS.checkin.noted);
  // Her voice message to the family, word for word.
  const message = await askForFamilyMessage(io);
  if (message) {
    checkin.familyMessage = message.text;
    if (message.urgent && checkin.level !== "now") {
      checkin.level = "now";
      checkin.urgent = true;
    }
  }
  await io.say(checkin.symptoms.length === 0 && (checkin.readings ?? []).length === 0 && !message?.urgent ? STRINGS.checkin.glad : STRINGS.checkin.close);
  hooks.onPhase?.("SUMMARY");
  return checkin;
}

/**
 * "Ask Orma": she calls and asks. Orma answers from her record, then asks
 * "anything else?" until she's done. Three tries without a usable question
 * (silence or something Orma can't place) and it says what she can ask, then
 * closes politely. A warning sign tells the family at once.
 */
export async function runAskFlow(
  io: CallIO,
  ctx: AskContext,
  hooks: FlowHooks = {},
): Promise<{ questions: string[]; forDoctor: string[]; urgent: boolean; familyMessage?: string }> {
  hooks.onPhase?.("CONFIRMING");
  const questions: string[] = [];
  const forDoctor: string[] = [];
  let urgent = false;
  let last: { ml: string; en: string } = LINES.opening;
  let misses = 0;
  await io.say(LINES.opening);
  for (let turn = 0; turn < 8; turn += 1) {
    const heard = await io.listen(turn === 0 ? "ask-open" : "ask-more", 0);
    const intent = intentOf(heard, ctx.record.medicines);
    if (intent === "repeat") {
      await io.say({ ...last, slow: true });
      if (turn > 0 || last !== LINES.opening) await io.say({ ...LINES.more, slow: true });
      continue;
    }
    if (intent === "empty" || intent === "help") {
      misses += 1;
      if (misses >= 3) break;
      await io.say({ ...(intent === "empty" && misses === 1 ? STRINGS.confirm.didntCatch : LINES.help), slow: true });
      continue;
    }
    misses = 0;
    const a = answer(heard, ctx);
    if (a.end) break;
    questions.push(heard.trim());
    if (a.forDoctor) forDoctor.push(a.forDoctor);
    if (a.urgent) urgent = true;
    last = { ml: a.ml, en: a.en };
    await io.say(last);
    await io.say(LINES.more);
  }
  // Only after a real conversation: not after three silences.
  const message = misses >= 3 ? null : await askForFamilyMessage(io);
  if (message?.urgent) urgent = true;
  await io.say(LINES.bye);
  hooks.onPhase?.("SUMMARY");
  return { questions, forDoctor, urgent, familyMessage: message?.text };
}
