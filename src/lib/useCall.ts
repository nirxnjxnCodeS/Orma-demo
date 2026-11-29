"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STRINGS } from "@/strings";
import { applyAnswer, nextQuestion, type Question } from "./conversation";
import { DEMO_DOSE_ANSWERS, demoAnswer } from "./demoScript";
import { createDemoIO, createLiveIO, type CallIO, type Spoken } from "./io";
import { extract } from "./extract";
import { emptyRecord, type VisitRecord } from "./types";
import type { Phase } from "./machine";

export type CallKind = "visit" | "dose" | "previsit";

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
  mode: "demo" | "live";
  familyNotified: boolean;
};

const RING_MS = 1500;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function useCall(haloRef: React.RefObject<HTMLDivElement | null>) {
  const [phase, setPhase] = useState<Phase>("IDLE");
  const [kind, setKind] = useState<CallKind>("visit");
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [subtitle, setSubtitle] = useState<Spoken | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [record, setRecord] = useState<VisitRecord>(emptyRecord);
  const [askingId, setAskingId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mode, setMode] = useState<"demo" | "live">("demo");
  const [familyNotified, setFamilyNotified] = useState(false);

  const ioRef = useRef<CallIO | null>(null);
  const frameRef = useRef<number | null>(null);

  /** Drives the halo straight from the audio level, outside React's render path. */
  const pumpAmplitude = useCallback(() => {
    const tick = () => {
      const level = ioRef.current?.amplitude() ?? 0;
      haloRef.current?.style.setProperty("--amp", level.toFixed(3));
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  }, [haloRef]);

  useEffect(() => {
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      ioRef.current?.stop();
    };
  }, []);

  const makeIO = useCallback(
    (live: boolean, current: () => VisitRecord): CallIO => {
      const onSubtitle = (line: Spoken | null) => setSubtitle(line);
      const onHeard = (text: string) => setHeard(text);
      if (live) return createLiveIO(onSubtitle, onHeard);
      return createDemoIO(onSubtitle, onHeard, (key, attempt) => {
        if (key === "utterance") return STRINGS.demo.seedTranscript.ml;
        if (key.startsWith("dose")) {
          return DEMO_DOSE_ANSWERS[Math.min(attempt, DEMO_DOSE_ANSWERS.length - 1)];
        }
        void current;
        return demoAnswer(key, attempt);
      });
    },
    [],
  );

  const runVisit = useCallback(
    async (io: CallIO) => {
      setPhase("LISTENING");
      await io.say(STRINGS.call.prompt);

      const transcript = await io.listen("utterance", 0);
      if (!transcript) {
        setPhase("ENDED");
        return;
      }

      setPhase("PROCESSING");
      await io.say(STRINGS.call.oneMoment);

      let draft = extract(transcript);

      // Demo-only limit: Orma says so aloud rather than going silent, then shows
      // the record and stops.
      if (draft.dominantLanguage !== "ml") {
        setRecord(draft);
        setSheetOpen(true);
        await io.say({ en: STRINGS.unsupportedLanguage.en });
        setPhase("SUMMARY");
        return;
      }

      setRecord(draft);
      setSheetOpen(true);
      await wait(600);

      setPhase("CONFIRMING");
      await io.say(STRINGS.confirm.opening);

      // One row is "asking" at a time; two re-asks then it stays unconfirmed.
      let guard = 0;
      for (;;) {
        guard += 1;
        if (guard > 40) break;

        const q = nextQuestion(draft);
        if (!q) break;

        const key = q.kind === "nextVisit" ? "nextVisit" : q.medicineId;
        const target =
          q.kind === "medicine" ? draft.medicines.find((m) => m.id === q.medicineId) : null;
        const attempt = target?.reasks ?? 0;

        setQuestion(q);
        setAskingId(q.kind === "medicine" ? q.medicineId : null);
        if (q.kind === "medicine") {
          draft = {
            ...draft,
            medicines: draft.medicines.map((m) =>
              m.id === q.medicineId ? { ...m, confirmation: "asking" as const } : m,
            ),
          };
          setRecord(draft);
        }

        await io.say({ ml: q.ml, en: q.en });
        const answer = await io.listen(key, attempt);

        const result = applyAnswer(draft, q, answer);
        draft = result.record;
        setRecord(draft);

        if (result.outcome === "reask") {
          await io.say(STRINGS.confirm.didntCatch);
        } else if (result.outcome === "gaveup") {
          // Left visibly unconfirmed rather than guessing a number.
          draft = {
            ...draft,
            medicines: draft.medicines.map((m) =>
              m.id === (q.kind === "medicine" ? q.medicineId : "")
                ? { ...m, confirmation: "unconfirmed" as const }
                : m,
            ),
          };
          setRecord(draft);
        }
      }

      setAskingId(null);
      setQuestion(null);
      await io.say(STRINGS.confirm.closing);
      setPhase("SUMMARY");
    },
    [],
  );

  const runDoseCall = useCallback(
    async (io: CallIO, current: VisitRecord) => {
      const target =
        current.medicines.find((m) => m.status !== "stopped" && m.confirmation === "confirmed") ??
        current.medicines.find((m) => m.status !== "stopped");
      if (!target) {
        setPhase("ENDED");
        return;
      }

      setPhase("CONFIRMING");
      let laters = 0;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await io.say({
          ml: STRINGS.doseCall.opening.ml.replaceAll("{name}", target.spokenName),
          en: STRINGS.doseCall.opening.en.replaceAll("{name}", target.spokenName),
        });
        const answer = await io.listen(`dose-${target.id}`, attempt);
        if (answer.includes(STRINGS.doseCall.taken.ml)) {
          setRecord((r) => ({
            ...r,
            medicines: r.medicines.map((m) =>
              m.id === target.id ? { ...m, doseOutcome: "taken" as const } : m,
            ),
          }));
          setPhase("SUMMARY");
          return;
        }
        laters += 1;
      }

      // Two "later" answers, or none at all: the dose is missed and family told.
      if (laters >= 2) {
        setRecord((r) => ({
          ...r,
          medicines: r.medicines.map((m) =>
            m.id === target.id ? { ...m, doseOutcome: "missed" as const } : m,
          ),
        }));
        setFamilyNotified(true);
      }
      setPhase("SUMMARY");
    },
    [],
  );

  const runPreVisitCall = useCallback(
    async (io: CallIO, current: VisitRecord) => {
      setPhase("CONFIRMING");
      await io.say(STRINGS.preVisitCall.opening);

      // Only what changed: new → changed → stopped. Nothing about unchanged rows.
      const order: Array<VisitRecord["medicines"][number]["status"]> = [
        "new",
        "changed",
        "stopped",
      ];
      for (const status of order) {
        for (const m of current.medicines.filter((x) => x.status === status)) {
          const label = STRINGS.status[status === "continued" ? "same" : status];
          await io.say({
            ml: `${m.spokenName} — ${label.ml}`,
            en: `${m.spokenName} — ${label.en}`,
          });
        }
      }
      for (const m of current.medicines.filter((x) => x.confirmation !== "confirmed")) {
        await io.say({
          ml: `${m.spokenName} — ${STRINGS.confirmation.unconfirmed.ml}`,
          en: `${m.spokenName} — ${STRINGS.confirmation.unconfirmed.en}`,
        });
      }
      if (current.nextVisit) {
        await io.say({
          ml: `${STRINGS.record.nextVisit.ml} — ${current.nextVisit}`,
          en: `${STRINGS.record.nextVisit.en} — ${current.nextVisit}`,
        });
      }
      setPhase("SUMMARY");
    },
    [],
  );

  const start = useCallback(
    async (nextKind: CallKind) => {
      ioRef.current?.stop();
      if (frameRef.current) cancelAnimationFrame(frameRef.current);

      setKind(nextKind);
      setSubtitle(null);
      setHeard(null);
      setQuestion(null);
      setAskingId(null);
      if (nextKind === "visit") {
        setRecord(emptyRecord);
        setSheetOpen(false);
        setFamilyNotified(false);
      }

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
      setMode(live ? "live" : "demo");

      const io = makeIO(live, () => record);
      ioRef.current = io;
      pumpAmplitude();

      setPhase("RINGING");
      setConnectedAt(null);
      setSubtitle(STRINGS.call.incoming);
      await wait(RING_MS);
      setConnectedAt(Date.now());
      setSubtitle(null);

      if (nextKind === "visit") await runVisit(io);
      else if (nextKind === "dose") await runDoseCall(io, record);
      else await runPreVisitCall(io, record);
    },
    [makeIO, pumpAmplitude, record, runVisit, runDoseCall, runPreVisitCall],
  );

  const hangUp = useCallback(() => {
    ioRef.current?.stop();
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    haloRef.current?.style.setProperty("--amp", "0");
    setPhase("ENDED");
    setSubtitle(null);
    setAskingId(null);
    setQuestion(null);
  }, [haloRef]);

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
  };

  return { view, start, hangUp };
}
