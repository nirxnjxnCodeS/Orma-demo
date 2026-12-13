"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  clearCalls,
  loadCalls,
  loadPatient,
  messageOf,
  onHistoryChange,
  savePatient,
  DEFAULT_PATIENT,
  type CallLog,
  type Patient,
} from "@/lib/history";
import { MedicineCard } from "./MedicineCard";
import { buildSchedule, SLOT_LABEL, type Reminder, type Slot } from "@/lib/schedule";
import { symptomLabels } from "@/lib/malayalam";
import { En, Said } from "./Said";
import { Icon } from "./Icon";
import { Reveal } from "./Ink";
import { NoteRecorder } from "./NoteRecorder";
import { compareVisits, type Change } from "@/lib/changes";
import { doctorNote, sampleWeek } from "@/lib/checkin";
import { photoKey, savePhoto, shrinkImage, usePhotos } from "@/lib/photos";
import { doctorNoteText, familySummary, whatsappLink } from "@/lib/share";
import { familyAnswer } from "@/lib/familyAsk";
import { saveCall } from "@/lib/history";
import { emptyRecord as emptyRecordForSample } from "@/lib/types";

/**
 * The family's side: English, read at leisure, on any phone or laptop.
 *
 * It opens on a sentence, not a grid of stats, because the person opening it
 * has one question — is she all right today? — and a sentence is how anyone
 * would answer it. When a dose is missed, the sentence says so, in red.
 */

const KIND: Record<CallLog["kind"], { title: string; tag: string }> = {
  visit: { title: "Doctor-visit call", tag: "Visit" },
  dose: { title: "Dose reminder", tag: "Reminder" },
  previsit: { title: "Day-before-visit call", tag: "Reminder" },
  checkin: { title: "Daily check-in", tag: "Check-in" },
  ask: { title: "She asked Orma", tag: "Question" },
};

const SLOTS: Slot[] = ["morning", "afternoon", "night"];
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const FILTERS = [
  { id: "all", label: "All" },
  { id: "calls", label: "Visits" },
  { id: "reminders", label: "Reminders" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

export function FamilyDashboard({ onOpenCall }: { onOpenCall: () => void }) {
  const [calls, setCalls] = useState<CallLog[]>([]);
  const [patient, setPatient] = useState<Patient>(DEFAULT_PATIENT);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const photos = usePhotos();
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const addPhoto = async (key: string, file: File) => {
    try {
      const ok = savePhoto(key, await shrinkImage(file));
      setPhotoProblem(ok ? null : "This browser is out of space for photos. Remove an old one first.");
    } catch (e) {
      setPhotoProblem((e as Error).message);
    }
  };

  useEffect(() => {
    const sync = () => {
      setCalls(loadCalls());
      setPatient(loadPatient());
    };
    sync();
    return onHistoryChange(sync);
  }, []);

  const newestFirst = useMemo(() => [...calls].reverse(), [calls]);
  const latest = newestFirst.find((c) => c.record.medicines.length > 0) ?? null;
  const lastVisit = newestFirst.find((c) => c.kind === "visit") ?? null;
  const missedAlert = newestFirst.find((c) => c.kind === "dose" && c.familyNotified) ?? null;
  const lastDose = newestFirst.find((c) => c.kind === "dose") ?? null;
  const missed = missedAlert && lastDose && missedAlert.id === lastDose.id ? missedAlert : null;
  const visits = newestFirst.filter((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const previousVisit = visits[1] ?? null;
  const lastCheckin = newestFirst.find((c) => c.kind === "checkin" && c.checkin) ?? null;
  const urgentCheckin = lastCheckin?.checkin?.urgent && !lastCheckin.sample ? lastCheckin : null;
  const withMessage = newestFirst.find((c) => messageOf(c)) ?? null;
  const familyMessage = withMessage ? messageOf(withMessage) : null;
  const todayCheckin = !urgentCheckin && lastCheckin?.checkin?.level === "today" && !lastCheckin.sample ? lastCheckin : null;

  const shown = newestFirst.filter((c) =>
    filter === "all" ? true : filter === "calls" ? c.kind === "visit" : c.kind !== "visit",
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-10 pb-20 sm:px-8 sm:pt-12">
      {/* Who this is about, and who is looking */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-[0.95rem] text-ink-2">
        {editing ? (
          <PatientForm
            patient={patient}
            onDone={(p) => {
              if (p) savePatient(p);
              setEditing(false);
            }}
          />
        ) : (
          <p>
            <b className="text-ink">{patient.callsThem}</b> · {patient.name}, {patient.age} · {patient.place} · keypad
            phone ·{" "}
            <button type="button" className="cursor-pointer underline underline-offset-2 hover:text-ink" onClick={() => setEditing(true)}>
              Edit
            </button>
          </p>
        )}
        <p>
          Signed in as <b className="text-ink">{patient.viewer}</b>
          <span className="ml-2 text-[0.75rem] font-bold tracking-wide text-accent">DEMO</span>
        </p>
      </div>

      {calls.length === 0 || !latest ? (
        <section className="mt-12 max-w-3xl">
          <h1 className="font-serif text-[2.6rem] leading-[1.1] font-normal tracking-[-0.015em] text-ink-3 italic sm:text-[3.4rem]">
            Nothing from {patient.callsThem} yet.
          </h1>
          <p className="mt-4 max-w-[60ch] text-[1.05rem] text-ink-2">
            When {patient.callsThem} talks to Orma after a doctor visit, what the doctor said shows up here.
          </p>
          <button
            type="button"
            onClick={onOpenCall}
            className="group mt-6 inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-ink px-6 py-3.5 font-bold text-paper"
          >
            Go to the patient&apos;s call
            <Icon name="arrowRight" size={18} className="transition-transform duration-300 group-hover:translate-x-1" />
          </button>
          {/* Check-ins can come before any visit call: show them anyway. */}
          {(() => {
            const w = [...calls].reverse().find((c) => messageOf(c));
            const t = w ? messageOf(w) : null;
            return t && w ? <MessageFromHer who={patient.callsThem} text={t} at={w.startedAt} /> : null;
          })()}
          <HowSheIs calls={calls} who={patient.callsThem} record={emptyRecordForSample} />
        </section>
      ) : (
        <>
          {lastVisit && (lastVisit.record.mentions ?? []).length > 0 && (
            <section className="animate-rise mt-10 max-w-[58rem] rounded-2xl border border-st-stopped/40 bg-st-stopped/[0.06] p-6" role="alert">
              <p className="font-serif text-[1.6rem] leading-snug text-st-stopped">
                {`${patient.callsThem} mentioned how she is feeling on the call on ${fmtDate(lastVisit.startedAt)}.`}
              </p>
              <ul className="mt-3 space-y-2">
                {(lastVisit.record.mentions ?? []).map((m, i) => (
                  <li key={i} className="text-[1.05rem] text-ink">
                    {symptomLabels(m).length > 0 ? (
                      <>
                        <span className="font-semibold">{symptomLabels(m).join(", ")}</span>
                        <span lang="ml" className="ml-2 text-ink-2">“{m}”</span>
                      </>
                    ) : (
                      <>“<En text={m} />”</>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[0.98rem] text-ink-2">
                Orma doesn&apos;t give medical advice. You might want to call {patient.callsThem}
                {patient.phone ? (
                  <>
                    {" "}on{" "}
                    <a className="font-bold text-st-stopped underline underline-offset-4" href={`tel:${patient.phone.replace(/[^\d+]/g, "")}`}>
                      {patient.phone}
                    </a>
                  </>
                ) : null}{" "}
                or her doctor.
              </p>
            </section>
          )}

          {urgentCheckin && (
            <section className="animate-rise mt-10 max-w-[58rem] rounded-2xl border border-st-stopped/40 bg-st-stopped/[0.06] p-6" role="alert">
              <p className="font-serif text-[1.6rem] leading-snug text-st-stopped">
                {`${patient.callsThem} reported ${urgentCheckin.checkin!.symptoms.join(", ")} on the check-in at ${fmtTime(urgentCheckin.startedAt)}.`}
              </p>
              <ul className="mt-3 space-y-1">
                {urgentCheckin.checkin!.said.map((m, i) => (
                  <li key={i} className="text-[1.02rem] text-ink-2">“<En text={m} />”</li>
                ))}
              </ul>
              <p className="mt-3 text-[0.98rem] text-ink-2">
                Orma told her to call her doctor or 108 if it gets worse. Orma doesn&apos;t give medical advice. Please call {patient.callsThem}
                {patient.phone ? (
                  <>
                    {" "}on{" "}
                    <a className="font-bold text-st-stopped underline underline-offset-4" href={`tel:${patient.phone.replace(/[^\d+]/g, "")}`}>
                      {patient.phone}
                    </a>
                  </>
                ) : null}
                .
              </p>
            </section>
          )}

          {familyMessage && withMessage && <MessageFromHer who={patient.callsThem} text={familyMessage} at={withMessage.startedAt} />}

          {todayCheckin && (
            <section className="animate-rise mt-10 max-w-[58rem] rounded-2xl border border-accent/40 bg-wash p-6" role="status">
              <p className="font-serif text-[1.5rem] leading-snug text-accent">
                {`${patient.callsThem} mentioned ${todayCheckin.checkin!.symptoms.join(", ") || "a reading"} on today's check-in.`}
              </p>
              {todayCheckin.checkin!.summary && <p className="mt-2 text-[1.02rem] text-ink">{todayCheckin.checkin!.summary}</p>}
              <p className="mt-2 text-[0.95rem] text-ink-2">Not an emergency sign, but worth a call today. Orma doesn&apos;t give medical advice.</p>
            </section>
          )}

          <Hero
            who={patient.callsThem}
            phone={patient.phone}
            latest={latest}
            lastVisit={lastVisit}
            missed={missed}
            onAddPhone={() => setEditing(true)}
          />

          {previousVisit && visits[0] && (
            <SinceLastVisit previous={previousVisit} latest={visits[0]} who={patient.callsThem} />
          )}

          <AskAboutHer calls={calls} patient={patient} />

          <HowSheIs calls={calls} who={patient.callsThem} record={latest.record} />

          <Today record={latest.record} who={patient.callsThem} />

          <NoteRecorder who={patient.callsThem} from={patient.viewer} />

          <div className="mt-16 grid gap-16 border-t border-rule pt-12 lg:grid-cols-2 lg:gap-[72px]">
            <section>
              <h2 className="font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">Medicines</h2>
              <p className="mt-1 text-[0.95rem] text-ink-2">
                What {patient.callsThem} told Orma the doctor said{lastVisit && <> · {fmtDate(lastVisit.startedAt)}</>}
              </p>
              <ul className="mt-5">
                {latest.record.medicines.map((m, i) => (
                  <MedicineCard
                    key={m.id}
                    m={m}
                    index={i}
                    variant="compact"
                    photo={photos[photoKey(m)] ?? null}
                    onPhoto={(f) => void addPhoto(photoKey(m), f)}
                  />
                ))}
              </ul>
              <p className="mt-3 text-[0.88rem] text-ink-3">
                Tap a box to photograph each strip once. Orma shows that photo when it calls about that tablet, and her own words stay the name.
              </p>
              {photoProblem && <p className="mt-1 text-[0.88rem] text-st-stopped">{photoProblem}</p>}
            </section>

            <section>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">Calls</h2>
                  <p className="mt-1 text-[0.95rem] text-ink-2">Every call and reminder Orma made</p>
                </div>
                <div className="flex gap-5 text-[0.95rem]" role="tablist">
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={filter === f.id}
                      onClick={() => setFilter(f.id)}
                      className={`cursor-pointer border-b-2 pb-1 transition-colors duration-300 ${
                        filter === f.id ? "border-ink font-bold text-ink" : "border-transparent text-ink-2 hover:text-ink"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <ul className="mt-5">
                {shown.map((c, i) => (
                  <HistoryItem
                    key={c.id}
                    log={c}
                    who={patient.name}
                    index={i}
                    open={open === c.id}
                    onToggle={() => setOpen(open === c.id ? null : c.id)}
                  />
                ))}
                {shown.length === 0 && (
                  <li className="border-t border-rule py-6 font-serif text-[1.2rem] text-ink-3 italic">Nothing here yet.</li>
                )}
              </ul>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Clear all saved calls from this browser?")) clearCalls();
                }}
                className="mt-5 cursor-pointer text-[0.85rem] text-ink-3 underline underline-offset-2 hover:text-ink-2"
              >
                Clear demo history
              </button>
            </section>
          </div>
        </>
      )}

      <p className="mt-20 text-[0.88rem] text-ink-3">
        Orma records what {patient.callsThem} told it the doctor said. It is not a prescription and gives no medical
        advice — check with the doctor or pharmacist if anything looks wrong.
      </p>
    </div>
  );
}

/* ── The sentence ──────────────────────────────────────────────────────── */

function Hero({
  who,
  phone,
  latest,
  lastVisit,
  missed,
  onAddPhone,
}: {
  who: string;
  phone: string;
  latest: CallLog;
  lastVisit: CallLog | null;
  missed: CallLog | null;
  onAddPhone: () => void;
}) {
  const record = latest.record;
  const meds = record.medicines;
  const taking = meds.filter((m) => m.status !== "stopped").length;
  const confirmed = meds.filter((m) => m.confirmation === "confirmed").length;
  const next = nextReminder(buildSchedule(record).reminders);
  const visit = record.nextVisit ?? record.nextVisitRaw;
  const missedMed = missed?.record.medicines.find((x) => x.doseOutcome === "missed");
  const count = `${NUM[taking] ?? taking} medicine${taking === 1 ? "" : "s"}`;

  // Keyed so the sentence settles in again whenever it changes.
  const key = missed ? `missed-${missed.id}` : `ok-${latest.id}-${next?.time ?? ""}`;

  return (
    <section key={key} className="mt-10 max-w-[58rem]">
      {missed ? (
        <>
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.018em] text-balance text-st-stopped sm:text-[3.5rem]">
            <Reveal>
              {`${who} may have missed the `}
              {missedMed ? <En text={missedMed.spokenName} /> : "tablet"}
              {"."}
            </Reveal>
          </h1>
          <p className="animate-rise mt-5 max-w-[62ch] text-[1.08rem] leading-relaxed text-ink-2" style={{ animationDelay: "500ms" }}>
            Orma rang at {fmtTime(missed.startedAt)} and heard “later” twice. You might want to give {who} a call.
          </p>
          <div className="animate-rise mt-7 flex flex-wrap items-center gap-x-6 gap-y-3" style={{ animationDelay: "700ms" }}>
            {phone ? (
              <a
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                className="group inline-flex items-center gap-3 rounded-full bg-st-stopped py-3 pr-6 pl-3 font-bold text-white shadow-[0_10px_24px_-12px_rgb(163_40_28/0.7)]"
              >
                <span className="grid size-9 place-items-center rounded-full bg-white/15 transition-transform duration-300 group-hover:scale-110">
                  <Icon name="phone" size={17} />
                </span>
                Call {who}
              </a>
            ) : (
              <button type="button" onClick={onAddPhone} className="cursor-pointer font-bold text-st-stopped underline underline-offset-4">
                Add {who}&apos;s number to call from here
              </button>
            )}
            <PrintLink />
          </div>
        </>
      ) : (
        <>
          <h1 className="font-serif text-[2.5rem] leading-[1.1] font-normal tracking-[-0.018em] text-balance text-ink sm:text-[3.5rem]">
            {taking === 0 ? (
              <Reveal>{`${who} isn't taking any medicines right now.`}</Reveal>
            ) : next ? (
              <Reveal>
                {`${who} is taking ${count}. The next reminder call is ${next.tomorrow ? "tomorrow " : ""}at `}
                <em className="font-semibold text-accent not-italic">{next.time}</em>
                {" — the "}
                <En text={next.medicine.spokenName} />
                {"."}
              </Reveal>
            ) : (
              <Reveal>{`${who} is taking ${count}. No reminder times are set yet.`}</Reveal>
            )}
          </h1>
          <p className="animate-rise mt-5 max-w-[62ch] text-[1.08rem] leading-relaxed text-ink-2" style={{ animationDelay: "650ms" }}>
            {lastVisit && <>From the doctor-visit call on {fmtDate(lastVisit.startedAt)}. </>}
            {confirmed === meds.length ? `All ${NUM[meds.length] ?? meds.length} confirmed on the call.` : `${confirmed} of ${meds.length} confirmed on the call.`}
            {visit && (
              <>
                {" "}Next doctor visit: <En text={visit} />
                {record.tests.length > 0 && (
                  <>
                    , with a <En text={record.tests.join(", ")} /> before it
                  </>
                )}
                .
              </>
            )}
          </p>
          <div className="animate-rise mt-7" style={{ animationDelay: "800ms" }}>
            <PrintLink />
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The family asks by voice (or types): "How is Amma today?" Orma answers out
 * loud from what is recorded, and shows the answer. Never advice.
 */
function AskAboutHer({ calls, patient }: { calls: CallLog[]; patient: Patient }) {
  const [q, setQ] = useState("");
  const [thread, setThread] = useState<Array<{ id: number; q: string; a: string }>>([]);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [micProblem, setMicProblem] = useState<string | null>(null);
  const [micLang, setMicLang] = useState<"en-IN" | "ml-IN">("en-IN");
  const who = patient.callsThem;

  const speak = async (text: string) => {
    const lang = /[\u0D00-\u0D7F]/.test(text) ? "ml" : "en";
    setSpeaking(true);
    try {
      const res = await fetch("/api/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang }) });
      const data = (await res.json()) as { audio?: string | null };
      if (data.audio) {
        const audio = new Audio(`data:audio/mp3;base64,${data.audio}`);
        audio.onended = () => setSpeaking(false);
        audio.onerror = () => setSpeaking(false);
        await audio.play().catch(() => setSpeaking(false));
        return;
      }
    } catch {
      /* fall back to the browser's voice */
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === "ml" ? "ml-IN" : "en-IN";
      u.onend = () => setSpeaking(false);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      setSpeaking(false); // no voice available: the answer is on screen
    }
  };

  const ask = (question: string) => {
    const text = question.trim();
    if (!text) return;
    const out = familyAnswer(text, loadCallsSafe(calls), patient, new Date());
    setThread((t) => [...t.slice(-3), { id: Date.now(), q: text, a: out.text }]);
    setQ("");
    void speak(out.text);
  };

  // Keeps listening while they speak; the words show in the box as they come.
  // Sends after about 2 s with no new words, or when the mic is tapped again.
  const recRef = useRef<{ stop: () => void } | null>(null);
  const finalRef = useRef("");
  const idleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentRef = useRef(false);

  const finish = () => {
    if (idleRef.current) clearTimeout(idleRef.current);
    idleRef.current = null;
    try {
      recRef.current?.stop();
    } catch {
      /* already stopped */
    }
    recRef.current = null;
    setListening(false);
    const text = finalRef.current.trim();
    finalRef.current = "";
    if (text && !sentRef.current) {
      sentRef.current = true;
      ask(text);
    }
  };

  const listen = () => {
    if (listening) {
      finish();
      return;
    }
    type Result = { isFinal: boolean; 0: { transcript: string } };
    type Rec = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (e: { resultIndex: number; results: ArrayLike<Result> }) => void;
      onerror: (e: { error: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      setMicProblem("Voice input needs Chrome. You can type the question instead.");
      return;
    }
    const rec = new Ctor();
    rec.lang = micLang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    sentRef.current = false;
    rec.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i += 1) text += `${e.results[i][0].transcript} `;
      finalRef.current = text.replace(/\s+/g, " ").trim();
      setQ(finalRef.current);
      if (idleRef.current) clearTimeout(idleRef.current);
      idleRef.current = setTimeout(finish, 2000);
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech") setMicProblem("Didn't hear anything. Tap the mic and speak, or type the question.");
      else if (e.error === "not-allowed") setMicProblem("Microphone is blocked for this page. Allow it, or type the question.");
      else if (e.error !== "aborted") setMicProblem("Didn't catch that. Try again, or type it.");
    };
    // Chrome can end the session on its own; send whatever was heard.
    rec.onend = () => {
      if (recRef.current) finish();
    };
    setMicProblem(null);
    setQ("");
    setListening(true);
    recRef.current = rec;
    rec.start();
    // Nothing at all for 8 s: stop listening.
    idleRef.current = setTimeout(finish, 8000);
  };

  const examples =
    micLang === "ml-IN"
      ? [`${who}ക്ക് എങ്ങനെയുണ്ട്?`, "ഇന്ന് ഗുളിക കഴിച്ചോ?", "എന്തെങ്കിലും പറഞ്ഞോ?", "ഏതൊക്കെ ഗുളികയാണ്?"]
      : [`How is ${who} today?`, "Did she take her tablets?", "Any message from her?", "What tablets is she taking?"];

  return (
    <section className="mt-16 max-w-4xl" aria-labelledby="ask-about-her">
      <div className="overflow-hidden rounded-[28px] border border-rule bg-white shadow-[0_24px_60px_-40px_rgb(27_26_23/0.45)]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-6 py-5 sm:px-8">
          <div>
            <h2 id="ask-about-her" className="font-serif text-[1.7rem] leading-tight font-semibold text-ink">Ask about {who}</h2>
            <p className="mt-0.5 text-[0.9rem] text-ink-2">Orma answers out loud from what {who} told it. No medical advice.</p>
          </div>
          <div className="flex rounded-full bg-paper p-1 text-[0.85rem]" role="radiogroup" aria-label="Language you speak">
            {(["en-IN", "ml-IN"] as const).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={micLang === l}
                onClick={() => setMicLang(l)}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 font-semibold transition-colors duration-300 ${micLang === l ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"}`}
              >
                {l === "en-IN" ? "English" : "മലയാളം"}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation */}
        <div className="space-y-4 px-6 py-6 sm:px-8" aria-live="polite">
          {thread.length === 0 && (
            <p className="animate-fade font-serif text-[1.15rem] text-ink-3 italic">Ask anything about {who}&apos;s day, her tablets, or her next visit.</p>
          )}
          {thread.map((t, ti) => {
            const latest = ti === thread.length - 1;
            return (
              <div key={t.id} className="space-y-2">
                <div className="flex justify-end">
                  <p className="animate-rise max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[0.98rem] text-paper">{t.q}</p>
                </div>
                <div className="flex items-end gap-3">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full border-2 border-halo font-serif text-[1rem] font-semibold text-ink ${latest && speaking ? "animate-breathe" : ""}`} aria-hidden="true">
                    O
                  </span>
                  <p className="max-w-[85%] rounded-2xl rounded-bl-md bg-wash px-4 py-3 font-serif text-[1.12rem] leading-snug text-ink">
                    {latest
                      ? t.a.split(" ").map((w, i) => (
                          <span key={i} className="animate-word inline-block" style={{ animationDelay: `${Math.min(i * 35, 2400)}ms` }}>
                            {w}&nbsp;
                          </span>
                        ))
                      : t.a}
                  </p>
                </div>
                {latest && (
                  <div className="flex items-center gap-3 pl-12 text-[0.82rem] text-ink-3">
                    {speaking ? (
                      <span className="flex items-end gap-[3px]" aria-label="Orma is speaking">
                        {[0, 1, 2, 3].map((k) => (
                          <span key={k} className="animate-breathe block w-[3px] rounded-full bg-halo" style={{ height: `${8 + (k % 2) * 6}px`, animationDelay: `${k * 150}ms` }} />
                        ))}
                        <span className="ml-1.5">Speaking</span>
                      </span>
                    ) : (
                      <button type="button" onClick={() => void speak(t.a)} className="cursor-pointer underline underline-offset-2 hover:text-ink">
                        Say it again
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Input */}
        <form
          className="flex items-center gap-3 border-t border-rule bg-paper/60 px-4 py-4 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            ask(q);
          }}
        >
          <button
            type="button"
            onClick={listen}
            aria-label={listening ? "Stop and send" : "Ask by voice"}
            className={`relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-300 ${listening ? "bg-st-stopped text-white" : "bg-ink text-paper hover:bg-ink/85"}`}
          >
            {listening && (
              <>
                <span aria-hidden="true" className="animate-ripple absolute inset-0 rounded-full border-2 border-st-stopped" />
                <span aria-hidden="true" className="animate-ripple absolute inset-0 rounded-full border-2 border-st-stopped" style={{ animationDelay: "0.9s" }} />
              </>
            )}
            <Icon name="mic" size={20} />
          </button>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={listening ? (micLang === "ml-IN" ? "കേൾക്കുന്നു…" : "Listening…") : examples[0]}
            className="min-w-0 flex-1 rounded-full border border-rule bg-white px-5 py-3 text-[1rem] text-ink outline-none transition-colors focus:border-ink"
          />
          <button type="submit" aria-label="Ask" className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full bg-halo text-call-bg transition-transform hover:scale-105 active:scale-95">
            <Icon name="arrowRight" size={20} />
          </button>
        </form>
        <div className="flex flex-wrap gap-2 px-4 pb-4 sm:px-6">
          {examples.map((ex, i) => (
            <button
              key={ex}
              type="button"
              onClick={() => ask(ex)}
              className="animate-rise cursor-pointer rounded-full border border-rule bg-white px-3.5 py-1.5 text-[0.85rem] text-ink-2 transition-colors duration-300 hover:border-ink hover:text-ink"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              {ex}
            </button>
          ))}
        </div>
        {listening && <p className="px-6 pb-4 text-[0.85rem] text-ink-3">Listening… speak your whole question. It sends when you pause, or tap the mic.</p>}
        {micProblem && <p className="px-6 pb-4 text-[0.9rem] text-st-stopped">{micProblem}</p>}
      </div>
    </section>
  );
}

/** The freshest history: re-read so an answer includes a call that just finished. */
function loadCallsSafe(fallback: CallLog[]): CallLog[] {
  try {
    return loadCalls();
  } catch {
    return fallback;
  }
}

/** Her voice message to the family, word for word, with an English reading under it. */
function MessageFromHer({ who, text, at }: { who: string; text: string; at: number }) {
  return (
    <section className="animate-rise mt-10 max-w-[58rem] rounded-2xl border border-ok/40 bg-ok/[0.05] p-6" aria-label={`Message from ${who}`}>
      <p className="text-[0.8rem] font-bold tracking-wide text-ok uppercase">{who}&apos;s message for you · {fmtDate(at)}, {fmtTime(at)}</p>
      <p lang="ml" className="mt-2 font-serif text-[1.6rem] leading-snug text-ink">“{text}”</p>
      <p className="mt-1 text-[1rem] text-ink-2 italic"><En text={text} /></p>
    </section>
  );
}

/** WhatsApp: opens with the message filled in; the family picks who it goes to. */
function ShareLinks({ calls }: { calls: CallLog[] }) {
  const patient = loadPatient();
  const cls = "inline-flex items-center gap-2 rounded-full border border-ok/50 px-4 py-1.5 text-[0.9rem] font-bold text-ok hover:bg-ok/[0.06]";
  return (
    <>
      <a className={cls} href={whatsappLink(familySummary(calls, patient))} target="_blank" rel="noopener">
        WhatsApp: today&apos;s summary
      </a>
      <a className={cls} href={whatsappLink(doctorNoteText(calls, patient))} target="_blank" rel="noopener">
        WhatsApp: note for the doctor
      </a>
    </>
  );
}

/** The record the patient hands the doctor, opened in its own printable page. */
function PrintLink() {
  return (
    <a
      href="/print"
      target="_blank"
      rel="noopener"
      className="group inline-flex items-center gap-2.5 border-b border-ink pb-1 font-bold text-ink"
    >
      <Icon name="printer" size={18} />
      Print for the doctor
      <Icon name="arrowRight" size={16} className="transition-transform duration-300 group-hover:translate-x-1" />
    </a>
  );
}

/* ── How she's been: the daily check-ins ───────────────────────────────── */

/**
 * What she told Orma on the daily check-ins, newest first, and the facts the
 * doctor note will carry: which symptoms came back on which days. Counts and
 * dates only; never a cause.
 */
function HowSheIs({ calls, who, record }: { calls: CallLog[]; who: string; record: CallLog["record"] }) {
  const checkins = [...calls].reverse().filter((c) => c.kind === "checkin" && c.checkin);
  const note = doctorNote(calls);
  const hasSample = calls.some((c) => c.sample);
  return (
    <section className="mt-16 max-w-4xl border-t border-rule pt-12">
      <p className="text-[0.75rem] font-bold tracking-[0.14em] text-accent uppercase">Daily check-ins</p>
      <h2 className="mt-1 font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">How {who} has been</h2>
      <p className="mt-1 text-[0.95rem] text-ink-2">
        From Orma&apos;s daily check-in calls: “How are you feeling today?” In her words, for the doctor.
      </p>

      {note.patterns.length > 0 && (
        <ul className="mt-5 space-y-2 rounded-2xl border border-rule bg-wash/60 p-5">
          {note.patterns.map((p, i) => (
            <li key={i} className="flex gap-3 text-[1.02rem] text-ink">
              <Icon name="arrowRight" size={16} className="mt-1 shrink-0 text-accent" />
              {p}
            </li>
          ))}
          <li className="pt-1 text-[0.88rem] text-ink-3">Orma notes what she said and when. It doesn&apos;t say what the cause is: that&apos;s for her doctor.</li>
        </ul>
      )}

      {note.questions.length > 0 && (
        <div className="mt-5 rounded-2xl border border-rule p-5">
          <p className="font-semibold text-ink">Questions she asked Orma, for her doctor</p>
          <ul className="mt-2 space-y-1">
            {note.questions.map((q, i) => (
              <li key={i} className="text-[0.98rem] text-ink-2">
                {q.day}: “<En text={q.text} />”
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="mt-5">
        {checkins.slice(0, 7).map((c) => (
          <li key={c.id} className="grid gap-x-6 gap-y-1 border-t border-rule py-4 sm:grid-cols-[9rem_1fr]">
            <p className="text-[0.92rem] text-ink-2">
              {fmtDate(c.startedAt)}
              {c.sample && <span className="ml-2 text-[0.7rem] font-bold tracking-wide text-accent">SAMPLE</span>}
            </p>
            <div>
              <p className={`font-semibold ${c.checkin!.urgent ? "text-st-stopped" : c.checkin!.level === "today" ? "text-accent" : "text-ink"}`}>
                {c.checkin!.symptoms.length > 0 ? c.checkin!.symptoms.join(", ").replace(/^[a-z]/, (x) => x.toUpperCase()) : "Feeling fine"}
                {c.checkin!.trend && <span className="font-normal text-ink-2"> · {c.checkin!.trend === "worse" ? "worse than the day before" : c.checkin!.trend === "better" ? "better than the day before" : "same as the day before"}</span>}
              </p>
              {c.checkin!.summary && <p className="mt-0.5 text-[0.98rem] text-ink">{c.checkin!.summary}</p>}
              {c.checkin!.said.length > 0 && (
                <p className="mt-0.5 text-[0.92rem] text-ink-3">“{c.checkin!.said.join(" … ")}”</p>
              )}
            </div>
          </li>
        ))}
        {checkins.length === 0 && (
          <li className="border-t border-rule py-5 font-serif text-[1.15rem] text-ink-3 italic">No check-ins yet. Try “Daily check-in” on the call screen.</li>
        )}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <PrintLink />
        <ShareLinks calls={calls} />
        {!hasSample && (
          <button
            type="button"
            onClick={() => sampleWeek(Date.now(), record).forEach(saveCall)}
            className="cursor-pointer text-[0.9rem] text-ink-2 underline underline-offset-2 hover:text-ink"
          >
            Add a sample week of check-ins (marked as sample)
          </button>
        )}
      </div>
    </section>
  );
}

/* ── Between visits ────────────────────────────────────────────────────── */

/**
 * Like tracked changes in a document: new medicines underlined in green,
 * stopped ones struck through in red, a changed amount shown old → new.
 */
function SinceLastVisit({ previous, latest, who }: { previous: CallLog; latest: CallLog; who: string }) {
  const changes = compareVisits(previous.record, latest.record);
  const same = changes.filter((c) => c.kind === "same");
  const moved = changes.filter((c) => c.kind !== "same");

  return (
    <section className="mt-16 max-w-4xl border-t border-rule pt-12">
      <p className="text-[0.75rem] font-bold tracking-[0.14em] text-accent uppercase">Doctor visits</p>
      <h2 className="mt-1 font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">Since the last visit</h2>
      <p className="mt-1 text-[0.95rem] text-ink-2">
        What {who} said on {fmtDay(latest.startedAt)}, compared with {fmtDay(previous.startedAt)}.
      </p>

      <ul className="mt-6 border-t border-ink">
        {moved.length === 0 && (
          <li className="border-b border-rule py-5 font-serif text-[1.3rem] text-ink-3 italic">Nothing changed.</li>
        )}
        {moved.map((c, i) => (
          <ChangeRow key={`${c.kind}-${c.medicine.id}`} c={c} index={i} />
        ))}
      </ul>
      {same.length > 0 && (
        <p className="mt-4 text-[0.95rem] text-ink-2">
          No change:{" "}
          {same.map((c, i) => (
            <span key={c.medicine.id}>
              {i > 0 && (i === same.length - 1 ? " and " : ", ")}
              <En text={c.medicine.spokenName} />
            </span>
          ))}
          .
        </p>
      )}
    </section>
  );
}

function ChangeRow({ c, index }: { c: Change; index: number }) {
  const delay = { animationDelay: `${index * 140}ms` };
  const label =
    c.kind === "new"
      ? { text: "New", cls: "text-ok" }
      : c.kind === "stopped"
        ? { text: "Stopped", cls: "text-st-stopped" }
        : c.kind === "changed"
          ? { text: "Changed", cls: "text-accent" }
          : { text: "Not mentioned", cls: "text-ink-3" };

  return (
    <li className="animate-rise grid grid-cols-[7.5rem_1fr] items-baseline gap-4 border-b border-rule py-5" style={delay}>
      <span className={`text-[0.9rem] font-bold ${label.cls}`}>{label.text}</span>
      <div>
        <p className="font-serif text-[1.6rem] leading-tight font-semibold text-ink">
          <span
            className={c.kind === "new" ? "ins" : c.kind === "stopped" ? "strike del" : ""}
            style={{ animationDelay: `${index * 140 + 300}ms` }}
          >
            <En text={c.medicine.spokenName} />
          </span>
        </p>
        <p className="mt-1 text-[0.98rem] text-ink-2">
          {c.kind === "new" && (
            <>
              <span lang="ml">{c.medicine.spokenName}</span>
              {amount(c.medicine) && (
                <>
                  {" · "}
                  <En text={amount(c.medicine)} />
                </>
              )}
            </>
          )}
          {c.kind === "stopped" && (c.before ? <>Was <En text={c.before} /></> : "Stopped by the doctor")}
          {c.kind === "changed" && (
            <>
              <span className="text-st-stopped line-through">{c.before ? <En text={c.before} /> : "—"}</span>
              {"  →  "}
              <span className="font-bold text-ink">{c.after ? <En text={c.after} /> : "—"}</span>
            </>
          )}
          {c.kind === "unmentioned" && "Taken last time, not mentioned this time — worth asking about."}
        </p>
      </div>
    </li>
  );
}

function amount(m: Change["medicine"]) {
  return [m.dose, m.frequency, m.duration].filter(Boolean).join(" · ");
}

function fmtDay(ms: number) {
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Next reminder after now; if none are left today, the first one tomorrow. */
function nextReminder(reminders: Reminder[]): (Reminder & { tomorrow: boolean }) | null {
  const timed = reminders.filter((r) => r.time).sort((a, b) => toMin(a.time!) - toMin(b.time!));
  if (timed.length === 0) return null;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const later = timed.find((r) => toMin(r.time!) > mins);
  return later ? { ...later, tomorrow: false } : { ...timed[0], tomorrow: true };
}

function toMin(t: string) {
  const m = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return 0;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(m[2]);
}

/* ── The day ───────────────────────────────────────────────────────────── */

function Today({ record, who }: { record: CallLog["record"]; who: string }) {
  const { reminders, unscheduled } = buildSchedule(record);
  if (reminders.length === 0 && unscheduled.length === 0) return null;
  const next = nextReminder(reminders);

  return (
    <section className="mt-16 border-t border-rule pt-12">
      <p className="text-[0.75rem] font-bold tracking-[0.14em] text-accent uppercase">Reminders</p>
      <h2 className="mt-1 font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">Today</h2>
      <p className="mt-1 text-[0.95rem] text-ink-2">Orma rings {who} at these times to remind them.</p>

      <div className="mt-6 grid border-t border-ink sm:grid-cols-3">
        {SLOTS.map((slot, si) => {
          const items = reminders.filter((r) => r.slot === slot);
          const isNext = !!next && !next.tomorrow && next.slot === slot;
          return (
            <div
              key={slot}
              className={`relative py-5 sm:pr-7 ${si > 0 ? "border-t border-rule sm:border-t-0 sm:border-l sm:pl-7" : ""}`}
            >
              {isNext && (
                <span aria-hidden="true" className="animate-grow-x absolute inset-x-0 -top-px h-[3px] origin-left bg-halo" />
              )}
              <p className={`text-[0.92rem] ${isNext ? "font-bold text-accent" : "text-ink-2"}`}>
                {SLOT_LABEL[slot]}
                {isNext && <span className="ml-2 font-normal">· next</span>}
              </p>
              {items.length === 0 ? (
                <p className="mt-3 font-serif text-[1.3rem] text-ink-3 italic">Nothing</p>
              ) : (
                <ol className="mt-3 space-y-4">
                  {items.map((r, i) => {
                    const [clock, ampm] = (r.time ?? "—").split(" ");
                    return (
                      <li key={i} className="animate-rise grid grid-cols-[5.5rem_1fr] items-baseline" style={{ animationDelay: `${si * 120 + i * 80}ms` }}>
                        <span className="font-serif text-[1.75rem] leading-none font-semibold text-ink">
                          {clock}
                          {ampm && <span className="ml-1 text-[0.85rem] font-normal text-ink-3">{ampm.toLowerCase()}</span>}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold text-ink">
                            <En text={r.medicine.spokenName} />
                          </span>
                          <span className={`block text-[0.9rem] ${r.food ? "text-ink-2" : "font-bold text-accent"}`}>
                            {r.food === "before" ? "Before food" : r.food === "after" ? "After food" : "Before/after food not clear"}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          );
        })}
      </div>

      {unscheduled.length > 0 && (
        <p className="mt-4 text-[0.95rem] text-accent">
          No reminder set for{" "}
          {unscheduled.map((u, i) => (
            <span key={u.medicine.id}>
              {i > 0 && ", "}
              <b>
                <En text={u.medicine.spokenName} />
              </b>
            </span>
          ))}{" "}
          — how many times a day isn&apos;t clear. Worth checking with {who}.
        </p>
      )}
      <p className="mt-4 text-[0.85rem] text-ink-3">
        Default times from what {who} said — twice a day means morning and night. Not medical advice.
      </p>
    </section>
  );
}

/* ── Calls ─────────────────────────────────────────────────────────────── */

function HistoryItem({
  log,
  who,
  index,
  open,
  onToggle,
}: {
  log: CallLog;
  who: string;
  index: number;
  open: boolean;
  onToggle: () => void;
}) {
  const k = KIND[log.kind];
  const d = new Date(log.startedAt);
  const clock = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  const ampm = d.getHours() < 12 ? "am" : "pm";
  const day = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const bad = log.kind === "dose" && log.familyNotified;

  return (
    <li className="animate-rise border-b border-rule first:border-t" style={{ animationDelay: `${index * 70}ms` }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="group grid w-full cursor-pointer grid-cols-[5.5rem_1fr_auto] gap-4 py-5 text-left"
      >
        <span>
          <span className="block font-serif text-[1.5rem] leading-none font-semibold text-ink">{clock}</span>
          <span className="mt-1 block text-[0.82rem] text-ink-2">
            {ampm} · {day}
          </span>
        </span>
        <span className="min-w-0">
          <span className="text-[1.05rem] font-bold text-ink">{k.title}</span>
          <span className="ml-2 text-[0.85rem] text-ink-3">
            {k.tag}
            {log.endedEarly ? " · ended early" : ""}
          </span>
          <span className={`mt-1 block text-[0.95rem] leading-relaxed ${bad ? "text-st-stopped" : "text-ink-2"}`}>
            <Summary log={log} />
          </span>
        </span>
        <Icon
          name="chevronDown"
          size={20}
          className={`mt-1 text-ink-3 transition-transform duration-300 group-hover:text-ink ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ol className="animate-fade mb-5 ml-[6.5rem] space-y-3 border-l border-rule pl-5">
          {log.lines.map((l, i) => (
            <li key={i}>
              <p className="text-[0.8rem] text-ink-3">{l.who === "orma" ? "Orma" : who}</p>
              <Said ml={l.ml} en={l.en} mlClass="text-[0.92rem] text-ink-2" enClass="font-serif text-[1.05rem] text-ink" />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** One-line English summary of a call. */
function Summary({ log }: { log: CallLog }) {
  const meds = log.record.medicines;
  if (log.kind === "visit") {
    if (meds.length === 0) return <>No medicines were noted.</>;
    const count = (s: string) => meds.filter((m) => m.status === s).length;
    const parts = [
      count("new") && `${count("new")} new`,
      count("continued") && `${count("continued")} same`,
      count("changed") && `${count("changed")} changed`,
      count("stopped") && `${count("stopped")} stopped`,
    ].filter(Boolean);
    const confirmed = meds.filter((m) => m.confirmation === "confirmed").length;
    const next = log.record.nextVisit ?? log.record.nextVisitRaw;
    return (
      <>
        {meds.length} medicines noted ({parts.join(", ")}). {confirmed} of {meds.length} confirmed.
        {log.record.familyMessage && <> Message for you: “<En text={log.record.familyMessage} />”.</>}
        {next && (
          <>
            {" "}Next visit: <En text={next} />.
          </>
        )}
      </>
    );
  }
  if (log.kind === "dose") {
    const m = meds.find((x) => x.doseOutcome);
    if (!m) return <>Reminder call — no answer recorded.</>;
    return m.doseOutcome === "taken" ? (
      <>
        Reminded about <En text={m.spokenName} /> — said it was taken.
      </>
    ) : (
      <>
        Reminded about <En text={m.spokenName} /> — said “later” twice. Marked missed, family notified.
      </>
    );
  }
  if (log.kind === "ask" && log.ask) {
    const a = log.ask;
    if (a.questions.length === 0) return <>She called, but didn&apos;t ask anything Orma could answer.</>;
    return (
      <>
        Asked {a.questions.length} question{a.questions.length === 1 ? "" : "s"}: {a.questions.map((q) => `“${q}”`).join(", ")}.
        {a.forDoctor.length > 0 && ` ${a.forDoctor.length} saved for her doctor.`}
        {a.urgent && " Family notified."}
        {a.familyMessage && <> Message for you: “<En text={a.familyMessage} />”.</>}
      </>
    );
  }
  if (log.kind === "checkin" && log.checkin) {
    const c = log.checkin;
    if (c.symptoms.length === 0) return <>Asked how she was — feeling fine.</>;
    return (
      <>
        Reported {c.symptoms.join(", ")}
        {c.since && <> (<En text={c.since} />)</>}
        {c.trend && <>, {c.trend === "same" ? "same as the day before" : `${c.trend} than the day before`}</>}.
        {c.urgent ? " Family notified." : " Noted for the doctor."}
        {c.familyMessage && <> Message for you: “<En text={c.familyMessage} />”.</>}
      </>
    );
  }
  const changes = meds.filter((m) => m.status !== "continued").length;
  return <>Read out {changes} change{changes === 1 ? "" : "s"} since the last visit, and the next visit date.</>;
}

function PatientForm({ patient, onDone }: { patient: Patient; onDone: (p: Patient | null) => void }) {
  const [p, setP] = useState(patient);
  const field = (key: keyof Patient, label: string, placeholder: string) => (
    <label className="flex flex-col text-[0.85rem] text-ink-2">
      {label}
      <input
        value={p[key]}
        placeholder={placeholder}
        onChange={(e) => setP({ ...p, [key]: e.target.value })}
        className="mt-0.5 rounded-md border border-rule px-2 py-1.5 text-[1rem] text-ink"
      />
    </label>
  );
  return (
    <form
      className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(p);
      }}
    >
      {field("name", "Name", "Saraswathi")}
      {field("callsThem", "You call them", "Amma / Achchan")}
      {field("viewer", "You are their", "Daughter / Son")}
      {field("age", "Age", "72")}
      {field("place", "Place", "Thrissur")}
      {field("phone", "Phone", "+91 …")}
      <div className="flex items-end gap-2">
        <button type="submit" className="rounded-md bg-ink px-3 py-1.5 font-bold text-paper">Save</button>
        <button type="button" onClick={() => onDone(null)} className="px-2 py-1.5 text-ink-2">Cancel</button>
      </div>
    </form>
  );
}

function fmtDate(ms: number) {
  return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function fmtTime(ms: number) {
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
