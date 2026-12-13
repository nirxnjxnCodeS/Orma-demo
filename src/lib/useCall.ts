"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STRINGS } from "@/strings";
import { isFiller, isRepeatRequest } from "./malayalam";
import { applyAnswer, extraAfterNothing, gentle, keepWhatSheSaid, nextQuestion, recapLines, saysNothingMore, type Question } from "./conversation";
import { DEMO_ANSWERS, DEMO_ANSWERS_FOLLOW_UP, DEMO_DOSE_ANSWERS, demoAnswer } from "./demoScript";
import { createBrowserIO, createDemoIO, createLiveIO, inLanguage, type CallIO, type CallLang, type CallMode, type Spoken } from "./io";
import { extract } from "./extract";
import { carryForward } from "./changes";
import { referTo, tookItEn, tookIt } from "./englishInput";
import { askForFamilyMessage, runAskFlow, runCheckinFlow } from "./flows";
import type { CheckIn } from "./checkin";
import { glossInline } from "./english";
import { emptyRecord, type VisitRecord } from "./types";
import type { Phase } from "./machine";
import { loadCalls, saveCall, type CallKind, type Line } from "./history";
import { compareVisits } from "./changes";
import { loadNote, markNotePlayed, playNote } from "./note";
import { syncPhoneCalls } from "./phoneSync";
import type { LiveState } from "./server/phone";

export type { CallKind };

export type CallView = {
  phase: Phase;
  kind: CallKind;
  connectedAt: number | null;
  subtitle: Spoken | null;
  heard: string | null;
  record: VisitRecord;
  askingId: string | null;
  question: Question | null;
  sheetOpen: boolean;
  mode: CallMode;
  familyNotified: boolean;
  /** The conversation so far: what Orma said and what she answered. */
  lines: Line[];
  /** Orma is waiting for her to speak. */
  listening: boolean;
  /** Something the person running the demo needs to fix (mic blocked, STT failed). */
  problem: string | null;
  /** VOICE: words recognised so far, and an example of what to say. */
  interim: string;
  hint: Spoken | null;
};

const RING_MS = 1500;

/** What to say, for someone trying Orma in English with no idea what it expects. */
const EN_HINTS: Record<string, string> = {
  utterance: "Two white tablets twice a day after food. Stop the pink tablet. Come back next month.",
  whichTablets: "One white tablet in the morning.",
  medicine: "Twice a day",
  "checkin-open": "I've been feeling dizzy since yesterday",
  "checkin-more": "No, nothing",
  "checkin-since": "Since yesterday",
  "checkin-trend": "A bit worse",
  "family-message": "Tell my daughter to call me this evening / No",
  "ask-open": "Which tablet should I take now?",
  "ask-more": "Can I take it with tea? / No, that's all",
  food: "After food",
  nextVisit: "Next month",
  anythingElse: "No, that's all",
  dose: "Yes, I took it / Later",
};
/** The scripted check-in: dizzy since yesterday, a little worse. */
const DEMO_CHECKIN: Record<string, string> = {
  "checkin-open": "തലകറക്കം ഉണ്ട്, ഇന്നലെ മുതൽ",
  "checkin-more": "ഒന്നുമില്ല",
  "checkin-since": "ഇന്നലെ മുതൽ",
  "checkin-trend": "കുറച്ച് കൂടുതലാണ്",
};
/** Her scripted message to the family: "tell my daughter to call me this evening". */
const DEMO_FAMILY_MESSAGE = "മോളോട് ഇന്ന് വൈകിട്ട് വിളിക്കാൻ പറയണം";
/** The scripted "Ask Orma" call: which tablet now, a question for the doctor, then done. */
const DEMO_ASK = ["ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം?", "വെള്ള ഗുളിക ചായയുടെ കൂടെ കഴിക്കാമോ?", "ഇല്ല"];
let demoAskTurn = 0;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function useCall(haloRef: React.RefObject<HTMLDivElement | null>) {
  const [phase, setPhase] = useState<Phase>("IDLE");
  const [kind, setKind] = useState<CallKind>("visit");
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [subtitle, setSubtitle] = useState<Spoken | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [record, setRecord] = useState<VisitRecord>(emptyRecord);
  // Her last visit, from the saved calls: the reminder, check-in and Ask
  // buttons stay available after a page reload or a trip to the dashboard.
  const lastVisitRecord = (): VisitRecord | null =>
    [...loadCalls()].reverse().find((c) => c.kind === "visit" && c.record.medicines.length > 0)?.record ?? null;
  useEffect(() => {
    const last = lastVisitRecord();
    if (last) setRecord((r) => (r.medicines.length ? r : last));
  }, []);
  // "Clear demo history" on the dashboard empties this screen too.
  useEffect(() => {
    const onHistory = () => {
      if (loadCalls().length === 0) setRecord(emptyRecord);
    };
    window.addEventListener("orma:history", onHistory);
    return () => window.removeEventListener("orma:history", onHistory);
  }, []);
  const [askingId, setAskingId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mode, setMode] = useState<CallMode>("demo");
  const [familyNotified, setFamilyNotified] = useState(false);

  const [lines, setLines] = useState<Line[]>([]);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [interim, setInterim] = useState("");
  const [hint, setHint] = useState<Spoken | null>(null);
  const linesRef = useRef<Line[]>([]);
  const endedEarlyRef = useRef(false);
  const pushLine = useCallback((line: Line) => {
    linesRef.current = [...linesRef.current, line];
    setLines(linesRef.current);
  }, []);

  const ioRef = useRef<CallIO | null>(null);
  const frameRef = useRef<number | null>(null);
  /** Polls the server while a real phone call is in progress. */
  const phonePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** The live phone call's id, so hanging up on screen also ends her call. */
  const phoneCallRef = useRef<string | null>(null);

  /** Drives the halo straight from the audio level, outside React's render path. */
  const pumpAmplitude = useCallback(() => {
    const tick = () => {
      const level = ioRef.current?.amplitude() ?? 0;
      haloRef.current?.style.setProperty("--amp", level.toFixed(3));
      // Also on the root, for the "speak now" level bar.
      document.documentElement.style.setProperty("--mic", level.toFixed(3));
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [haloRef]);

  useEffect(() => {
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      if (phonePollRef.current) clearInterval(phonePollRef.current);
      ioRef.current?.stop();
    };
  }, []);

  const makeIO = useCallback(
    (callMode: CallMode, current: () => VisitRecord, followUp = false, lang: CallLang = "ml"): CallIO => {
      const onSubtitle = (line: Spoken | null) => {
        setSubtitle(line);
        if (line) pushLine({ who: "orma", ml: line.ml, en: line.en, at: Date.now() });
      };
      const onHeard = (text: string) => {
        setHeard(text);
        if (text.trim()) pushLine({ who: "patient", ml: text, at: Date.now() });
      };
      const hooks = { onListening: setListening, onProblem: setProblem, onInterim: setInterim, onHint: setHint };
      if (callMode === "live") return inLanguage(createLiveIO(onSubtitle, onHeard, hooks, lang), lang);
      if (callMode === "voice" && lang === "en") {
        return inLanguage(
          createBrowserIO(onSubtitle, onHeard, (key): Spoken | null => {
            const example = EN_HINTS[key.startsWith("dose") ? "dose" : key.startsWith("food") ? "food" : key.startsWith("m") ? "medicine" : key];
            return example ? { en: example } : null;
          }, hooks, "en"),
          "en",
        );
      }
      if (callMode === "voice") {
        // An example of a good answer, so someone who has never used Orma
        // knows what to say. The scripted answer, but never the deliberately
        // ambiguous one.
        return createBrowserIO(onSubtitle, onHeard, (key): Spoken | null => {
          if (key === "utterance") return followUp ? STRINGS.demo.seedTranscriptFollowUp : STRINGS.demo.seedTranscript;
          if (key === "family-message") return { ml: DEMO_FAMILY_MESSAGE, en: EN_HINTS[key] };
          if (key.startsWith("checkin")) return DEMO_CHECKIN[key] ? { ml: DEMO_CHECKIN[key], en: EN_HINTS[key] } : null;
          if (key.startsWith("ask")) return { ml: key === "ask-open" ? DEMO_ASK[0] : `${DEMO_ASK[1]} / ${DEMO_ASK[2]}`, en: EN_HINTS[key] };
          if (key.startsWith("dose")) {
            const { taken, later } = STRINGS.doseCall;
            return { ml: `${taken.ml} / ${later.ml}`, en: `${taken.en} / ${later.en}` };
          }
          const set = (followUp ? DEMO_ANSWERS_FOLLOW_UP : DEMO_ANSWERS)[key] ?? [];
          const ml = set[set.length - 1];
          return ml ? { ml, en: glossInline(ml) } : null;
        }, hooks);
      }
      return createDemoIO(onSubtitle, onHeard, (key, attempt) => {
        // Demo visits alternate, so the dashboard always has two different
        // visits to compare.
        if (key === "utterance") {
          return followUp ? STRINGS.demo.seedTranscriptFollowUp.ml : STRINGS.demo.seedTranscript.ml;
        }
        if (key.startsWith("dose")) {
          return DEMO_DOSE_ANSWERS[Math.min(attempt, DEMO_DOSE_ANSWERS.length - 1)];
        }
        if (key === "family-message") return DEMO_FAMILY_MESSAGE;
        if (key.startsWith("checkin")) return DEMO_CHECKIN[key] ?? "";
        if (key.startsWith("ask")) {
          if (key === "ask-open") demoAskTurn = 0;
          return DEMO_ASK[Math.min(demoAskTurn++, DEMO_ASK.length - 1)];
        }
        void current;
        return demoAnswer(key, attempt, followUp ? DEMO_ANSWERS_FOLLOW_UP : DEMO_ANSWERS);
      }, hooks);
    },
    [pushLine],
  );

  const runVisit = useCallback(
    async (io: CallIO, previous?: VisitRecord | null): Promise<VisitRecord> => {
      setPhase("LISTENING");
      await io.say(STRINGS.call.prompt);

      let transcript = await io.listen("utterance", 0);
      // Heard nothing: ask once more instead of hanging up on her.
      if (!transcript.trim()) {
        await io.say(STRINGS.confirm.didntCatch);
        transcript = await io.listen("utterance", 1);
      }
      if (!transcript.trim()) {
        await io.say(STRINGS.confirm.goodbye);
        setPhase("ENDED");
        return emptyRecord;
      }

      setPhase("PROCESSING");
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

      // Demo-only limit: Orma says so aloud rather than going silent, then shows
      // the record and stops.
      if (draft.dominantLanguage === "other") {
        setRecord(draft);
        setSheetOpen(true);
        await io.say({ en: STRINGS.unsupportedLanguage.en });
        setPhase("SUMMARY");
        return draft;
      }

      /** Fold a later answer into the draft; anything unrecognised is kept as a note. */
      const merge = (said: string): boolean => {
        const extra = extract(said);
        const found = extra.medicines.length > 0 || extra.tests.length > 0 || Boolean(extra.nextVisitRaw);
        if (!found) {
          draft = keepWhatSheSaid(draft, said, false);
          setRecord(draft);
          return false;
        }
        // A tablet from last time that she now names herself replaces its carried row.
        const named = new Set(extra.medicines.map((x) => x.spokenName));
        const kept = draft.medicines.filter((x) => !(x.fromLastVisit && x.confirmation !== "confirmed" && named.has(x.spokenName)));
        const offset = kept.reduce((n, x) => Math.max(n, Number(x.id.replace(/\D/g, "")) || 0), 0);
        draft = {
          ...draft,
          medicines: [
            ...kept,
            ...extra.medicines.map((m, i) => ({ ...m, id: `m${offset + i + 1}` })),
          ],
          tests: [...draft.tests, ...extra.tests.filter((t) => !draft.tests.includes(t))],
          mentions: [...(draft.mentions ?? []), ...(extra.mentions ?? [])],
          notes: [...(draft.notes ?? []), ...(extra.notes ?? [])],
          ...(extra.nextVisitRaw && !draft.nextVisit
            ? { nextVisitRaw: extra.nextVisitRaw, nextVisitConfirmation: "unconfirmed" as const, nextVisitReasks: 0 }
            : {}),
        };
        setRecord(draft);
        return true;
      };

      // Nothing recognised as a tablet (speech-to-text can hear ഗുളിക as കുളി).
      // Keep her words, and ask for the tablets directly rather than reading
      // back an empty list.
      if (draft.medicines.length === 0) {
        draft = { ...draft, notes: draft.notes?.length || draft.mentions?.length ? draft.notes : [transcript.trim()] };
      }
      setRecord(draft);
      setSheetOpen(true);
      await wait(600);

      // Tablets from the last visit she didn't mention: asked about, not dropped.

      draft = carryForward(draft, previous);

      await saySymptomOnce();

      setPhase("CONFIRMING");
      for (let attempt = 0; attempt < 2 && draft.medicines.length === 0; attempt += 1) {
        await io.say(STRINGS.confirm.whichTablets);
        const answer = await io.listen("whichTablets", attempt);
        if (answer.trim()) merge(answer);
      }
      if (draft.medicines.length > 0) await io.say(STRINGS.confirm.opening);

      /** Ask every open question: each row, its before/after food, the next visit. */
      const confirmAll = async () => {
        // One row is "asking" at a time; two re-asks then it stays unconfirmed.
        for (let guard = 0; guard < 60; guard += 1) {
          const q = nextQuestion(draft);
          if (!q) break;

          const key =
            q.kind === "nextVisit" ? "nextVisit" : q.kind === "food" ? `food-${q.medicineId}` : q.medicineId;
          const target =
            q.kind !== "nextVisit" ? draft.medicines.find((m) => m.id === q.medicineId) : null;
          const attempt =
            q.kind === "food" ? (target?.foodReasks ?? 0) : q.kind === "medicine" ? (target?.reasks ?? 0) : draft.nextVisitReasks;

          setQuestion(q);
          setAskingId(q.kind !== "nextVisit" ? q.medicineId : null);
          if (q.kind === "medicine") {
            draft = {
              ...draft,
              medicines: draft.medicines.map((m) =>
                m.id === q.medicineId ? { ...m, confirmation: "asking" as const } : m,
              ),
            };
            setRecord(draft);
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
          setRecord(draft);

          if (result.outcome === "reask") {
            await io.say({ ...STRINGS.confirm.didntCatch, slow: true });
          } else if (result.outcome === "gaveup" && q.kind === "medicine") {
            // Left visibly unconfirmed rather than guessing a number.
            draft = {
              ...draft,
              medicines: draft.medicines.map((m) =>
                m.id === q.medicineId ? { ...m, confirmation: "unconfirmed" as const } : m,
              ),
            };
            setRecord(draft);
          }
        }
        setAskingId(null);
        setQuestion(null);
      };

      await confirmAll();

      // "Did the doctor say anything else?" — up to two rounds.
      for (let round = 0; round < 2 && !gaveUpOnSilence; round += 1) {
        await io.say(STRINGS.confirm.anythingElse);
        const more = await io.listen("anythingElse", round);
        if (saysNothingMore(more)) {
          // "Nothing else, but eat less sugar": the advice is kept as a note.
          const extra = extraAfterNothing(more);
          if (extra) {
            draft = { ...draft, notes: [...(draft.notes ?? []), extra] };
            setRecord(draft);
          }
          break;
        }

        // Silence is "didn't catch". Words that aren't a medicine — "diet and
        // exercise" — were heard: keep them as a note and move on.
        if (!more.trim()) {
          await io.say(STRINGS.confirm.didntCatch);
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
          setRecord(draft);
        }
      }
      await io.say(STRINGS.confirm.closing);
      if (draft.medicines.some((m) => m.status !== "stopped")) {
        await io.say(STRINGS.confirm.reminderPromise);
      }
      await io.say(STRINGS.confirm.goodbye);
      setPhase("SUMMARY");
      return draft;
    },
    [],
  );

  const runDoseCall = useCallback(
    async (io: CallIO, current: VisitRecord): Promise<{ record: VisitRecord; notified: boolean }> => {
      const target =
        current.medicines.find((m) => m.status !== "stopped" && m.confirmation === "confirmed") ??
        current.medicines.find((m) => m.status !== "stopped");
      if (!target) {
        setPhase("ENDED");
        return { record: current, notified: false };
      }
      const mark = (outcome: "taken" | "missed"): VisitRecord => ({
        ...current,
        medicines: current.medicines.map((m) =>
          m.id === target.id ? { ...m, doseOutcome: outcome } : m,
        ),
      });

      setPhase("CONFIRMING");

      // A voice note from the family plays first, once.
      const note = loadNote();
      if (note && !note.playedAt) {
        await io.say(STRINGS.familyNote.intro);
        pushLine({ who: "orma", en: `Voice note from ${note.from} · ${note.seconds}s`, at: Date.now() });
        await playNote(note.data);
        markNotePlayed();
      }

      let laters = 0;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const name = target.label ?? target.spokenName;
        const short = { ml: `${name}. കഴിച്ചോ?`, en: `${referTo(name).replace(/^[a-z]/, (c) => c.toUpperCase())}. Have you taken it?`, slow: true };
        await io.say(
          attempt === 0
            ? { ml: STRINGS.doseCall.opening.ml.replaceAll("{name}", name), en: STRINGS.doseCall.opening.en.replaceAll("{name}", referTo(name)) }
            : short, // second time: shorter and slower
        );
        let answer = await io.listen(`dose-${target.id}`, attempt);
        if (isRepeatRequest(answer)) {
          await io.say(short);
          answer = await io.listen(`dose-${target.id}`, attempt);
        }
        if (tookIt(answer)) {
          const next = mark("taken");
          setRecord(next);
          setPhase("SUMMARY");
          return { record: next, notified: false };
        }
        laters += 1;
      }

      // Two "later" answers, or none at all: the dose is missed and family told.
      if (laters >= 2) {
        const next = mark("missed");
        setRecord(next);
        setFamilyNotified(true);
        setPhase("SUMMARY");
        return { record: next, notified: true };
      }
      setPhase("SUMMARY");
      return { record: current, notified: false };
    },
    [pushLine],
  );

  const runPreVisitCall = useCallback(
    async (io: CallIO, current: VisitRecord) => {
      setPhase("CONFIRMING");
      await io.say(STRINGS.preVisitCall.opening);

      // Only what changed since the visit before: new, changed, stopped. With
      // just one visit, what she said that time is what's new.
      const visits = loadCalls().filter((c) => c.kind === "visit" && c.record.medicines.length > 0);
      const previous = visits.length >= 2 ? visits[visits.length - 2].record : null;
      const changes = previous
        ? compareVisits(previous, current).filter((c) => c.kind === "new" || c.kind === "changed" || c.kind === "stopped")
        : current.medicines
            .filter((m) => m.status === "new" || m.status === "changed" || m.status === "stopped")
            .map((m) => ({ kind: m.status as "new" | "changed" | "stopped", medicine: m }));
      for (const c of changes) {
        const label = STRINGS.status[c.kind];
        await io.say({
          ml: `${c.medicine.spokenName}, ${label.ml}.`,
          en: `${c.medicine.spokenName}, ${label.en.toLowerCase()}.`,
        });
      }
      for (const m of current.medicines.filter((x) => x.confirmation !== "confirmed")) {
        await io.say({
          ml: `${m.spokenName}, ${STRINGS.confirmation.unconfirmed.ml}.`,
          en: `${m.spokenName}, ${STRINGS.confirmation.unconfirmed.en.toLowerCase()}.`,
        });
      }
      if (current.nextVisit) {
        await io.say({
          ml: `${STRINGS.record.nextVisit.ml}, ${current.nextVisit}`,
          en: `${STRINGS.record.nextVisit.en}, ${current.nextVisit}`,
        });
      }
      setPhase("SUMMARY");
      return current;
    },
    [],
  );

  const start = useCallback(
    async (nextKind: CallKind, opts: { speak?: boolean; lang?: CallLang } = {}) => {
      ioRef.current?.stop();
      if (frameRef.current) cancelAnimationFrame(frameRef.current);

      setKind(nextKind);
      setSubtitle(null);
      setHeard(null);
      setQuestion(null);
      setAskingId(null);
      linesRef.current = [];
      setLines([]);
      setProblem(null);
      setListening(false);
      setInterim("");
      setHint(null);
      endedEarlyRef.current = false;
      if (nextKind === "visit") {
        setRecord(emptyRecord);
        setSheetOpen(false);
        setFamilyNotified(false);
      }
      if (nextKind === "checkin" || nextKind === "ask") setFamilyNotified(false);

      // Live only when the server says a key is present. Otherwise demo, which
      // is the whole point: the prototype must run with nothing configured.
      let live = false;
      try {
        const res = await fetch("/api/speak");
        const data = await res.json();
        live = Boolean(data.ready);
      } catch {
        live = false;
      }
      // With a key, speaking goes through Sarvam; without one, through Chrome.
      const callMode: CallMode = live ? "live" : opts.speak ? "voice" : "demo";
      setMode(callMode);

      const priorVisits = loadCalls().filter((c) => c.kind === "visit" && c.record.medicines.length > 0).length;
      // The scripted demo is always Malayalam; English is for speaking yourself.
      const lang: CallLang = callMode === "demo" ? "ml" : opts.lang ?? "ml";
      const io = makeIO(callMode, () => record, nextKind === "visit" && priorVisits % 2 === 1, lang);
      ioRef.current = io;
      pumpAmplitude();

      setPhase("RINGING");
      setConnectedAt(null);
      setSubtitle(STRINGS.call.incoming);
      await wait(RING_MS);
      const startedAt = Date.now();
      setConnectedAt(startedAt);
      setSubtitle(null);

      let finalRecord: VisitRecord = record;
      let notified = false;
      let checkin: CheckIn | undefined;
      let ask: { questions: string[]; forDoctor: string[]; urgent: boolean; familyMessage?: string } | undefined;
      if (nextKind === "visit") {
        const lastVisit = [...loadCalls()].reverse().find((c) => c.kind === "visit" && c.record.medicines.length > 0);
        finalRecord = await runVisit(io, lastVisit?.record ?? null);
        // She said how she feels: the family is told, as for a missed dose.
        notified = (finalRecord.mentions ?? []).length > 0;
        if (notified) setFamilyNotified(true);
      }
      else if (nextKind === "dose") {
        const out = await runDoseCall(io, record.medicines.length ? record : (lastVisitRecord() ?? record));
        finalRecord = out.record;
        notified = out.notified;
      } else if (nextKind === "ask") {
        // Her latest record and the reminder log: all Orma answers from.
        const all = loadCalls();
        const lastVisit = [...all].reverse().find((c) => c.kind === "visit" && c.record.medicines.length > 0);
        const doses = all
          .filter((c) => c.kind === "dose")
          .flatMap((c) => c.record.medicines.filter((m) => m.doseOutcome).map((m) => ({ at: c.startedAt, name: m.label ?? m.spokenName, outcome: m.doseOutcome as "taken" | "missed" })));
        ask = await runAskFlow(io, { record: lastVisit?.record ?? record, doses, now: new Date() }, { onPhase: setPhase });
        notified = ask.urgent;
        if (notified) setFamilyNotified(true);
      } else if (nextKind === "checkin") {
        checkin = await runCheckinFlow(io, { onPhase: setPhase });
        notified = checkin.level === "now" || checkin.level === "today";
        if (notified) setFamilyNotified(true);
      } else finalRecord = await runPreVisitCall(io, record.medicines.length ? record : (lastVisitRecord() ?? record));

      // Every call leaves a log behind for the family dashboard.
      if (linesRef.current.length > 0) {
        saveCall({
          id: `${startedAt}-${nextKind}`,
          kind: nextKind,
          startedAt,
          endedAt: Date.now(),
          lines: linesRef.current,
          record: finalRecord,
          familyNotified: notified,
          mode: callMode,
          endedEarly: endedEarlyRef.current,
          checkin,
          ask,
        });
      }
    },
    [makeIO, pumpAmplitude, record, runVisit, runDoseCall, runPreVisitCall],
  );

  /**
   * A real phone call: Exotel rings her phone and the server runs the same
   * conversation over the line. This screen mirrors it — every line, with
   * subtitles, and the record as it fills in — by polling the server.
   */
  const startPhone = useCallback(
    async (nextKind: CallKind, to: string, lang: CallLang = "ml") => {
      ioRef.current?.stop();
      if (phonePollRef.current) clearInterval(phonePollRef.current);
      setKind(nextKind);
      setHeard(null);
      setQuestion(null);
      setAskingId(null);
      linesRef.current = [];
      setLines([]);
      setProblem(null);
      setListening(false);
      setInterim("");
      setHint(null);
      endedEarlyRef.current = false;
      if (nextKind === "visit") {
        setRecord(emptyRecord);
        setSheetOpen(false);
        setFamilyNotified(false);
      }
      setMode("phone");
      setConnectedAt(null);
      setPhase("RINGING");
      setSubtitle({ en: `Ringing ${to}…` });

      let placed: { ok?: boolean; error?: string; contextId?: string } = {};
      try {
        const res = await fetch("/api/phone/call", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: nextKind,
            record,
            to,
            lang,
            // "Ask Orma" on the phone answers "did I take it?" from this log.
            doses: loadCalls()
              .filter((c) => c.kind === "dose")
              .flatMap((c) => c.record.medicines.filter((m) => m.doseOutcome).map((m) => ({ at: c.startedAt, name: m.label ?? m.spokenName, outcome: m.doseOutcome }))),
          }),
        });
        placed = await res.json();
      } catch {
        placed = { ok: false, error: "Couldn't reach the server." };
      }
      if (!placed.ok || !placed.contextId) {
        setProblem(placed.error ?? "Couldn't place the call.");
        setSubtitle(null);
        setPhase("ENDED");
        return;
      }

      const id = placed.contextId;
      phoneCallRef.current = id;
      phonePollRef.current = setInterval(async () => {
        let s: LiveState | null = null;
        try {
          const res = await fetch(`/api/phone/live?id=${id}`, { cache: "no-store" });
          if (res.ok) s = (await res.json()) as LiveState;
        } catch {
          /* try again next tick */
        }
        if (!s) return;
        const state = s;
        if (state.status !== "ringing") {
          setConnectedAt((c) => c ?? state.startedAt);
          setSubtitle(null);
        }
        linesRef.current = state.lines;
        setLines(state.lines);
        setRecord(state.record);
        if (state.record.medicines.length > 0) setSheetOpen(true);
        setQuestion(state.question);
        setAskingId(state.askingId);
        setListening(state.listening);
        setFamilyNotified(state.familyNotified);
        setPhase(state.status === "ringing" ? "RINGING" : state.phase);
        if (state.problem) {
          setProblem(state.problem);
          setSubtitle(null);
        }
        if (state.status === "done") {
          if (phonePollRef.current) clearInterval(phonePollRef.current);
          phonePollRef.current = null;
          setListening(false);
          setQuestion(null);
          setAskingId(null);
          void syncPhoneCalls();
        }
      }, 1000);
    },
    [record],
  );

  const hangUp = useCallback(() => {
    // A real phone call keeps going unless the server closes it (audit M5).
    if (phonePollRef.current && phoneCallRef.current) {
      void fetch("/api/phone/hangup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ contextId: phoneCallRef.current }),
      }).catch(() => {});
    }
    phoneCallRef.current = null;
    if (phonePollRef.current) clearInterval(phonePollRef.current);
    phonePollRef.current = null;
    endedEarlyRef.current = true;
    ioRef.current?.stop();
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    haloRef.current?.style.setProperty("--amp", "0");
    setPhase("ENDED");
    setSubtitle(null);
    setListening(false);
    setInterim("");
    setHint(null);
    setAskingId(null);
    setQuestion(null);
  }, [haloRef]);

  /** After a page refresh: bring back the last visit so follow-up calls still work. */
  const restore = useCallback((saved: VisitRecord) => {
    setRecord(saved);
    setSheetOpen(true);
    setPhase("ENDED");
  }, []);

  const view: CallView = {
    phase,
    kind,
    connectedAt,
    subtitle,
    heard,
    record,
    askingId,
    question,
    sheetOpen,
    mode,
    familyNotified,
    lines,
    listening,
    problem,
    interim,
    hint,
  };

  return { view, start, startPhone, hangUp, restore };
}
