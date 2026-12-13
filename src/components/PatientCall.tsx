"use client";

import { useEffect, useRef, useState } from "react";
import { STRINGS } from "@/strings";
import { useCall } from "@/lib/useCall";
import { loadPatient, DEFAULT_PATIENT, PATIENT_EVENT, type Patient } from "@/lib/history";
import { Halo } from "./Halo";
import { photoKey, usePhotos } from "@/lib/photos";
import { CallTimer } from "./CallTimer";
import { DebugReadout } from "./DebugReadout";
import { MedicineCard } from "./MedicineCard";
import { buildSchedule } from "@/lib/schedule";
import { symptomLabels } from "@/lib/malayalam";
import { En, Said } from "./Said";
import { Icon } from "./Icon";
import { normalizeMl } from "@/lib/malayalam";
import { useEnglish } from "@/lib/useEnglish";
import { canSpeakInBrowser, finishTurn, type CallLang } from "@/lib/io";
import { syncPhoneCalls } from "@/lib/phoneSync";

const MODE_TITLE = {
  demo: "Demo · scripted voice",
  voice: "Your voice · Chrome recognition",
  live: "Live · real voice",
  phone: "Real phone call",
} as const;

const KIND_TITLE = {
  visit: "After the doctor visit",
  dose: "Dose reminder call",
  previsit: "Day-before-visit reminder",
  checkin: "Daily check-in",
  ask: "She asks Orma",
} as const;

/**
 * The patient's side. On her keypad phone this is only a voice call — she sees
 * nothing. The screen is for whoever is watching the demo: the call, with every
 * line in Malayalam and an English subtitle, and what Orma is writing down.
 */
export function PatientCall({ onOpenDashboard }: { onOpenDashboard: () => void }) {
  const haloRef = useRef<HTMLDivElement>(null);
  const { view, start, startPhone, hangUp } = useCall(haloRef);
  const [debug, setDebug] = useState(false);
  // Known only in the browser, so decided after mount.
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => setCanSpeak(canSpeakInBrowser()), []);
  // Real phone calls need Exotel and Sarvam set on the server; hidden otherwise.
  const [phoneReady, setPhoneReady] = useState(false);
  useEffect(() => {
    fetch("/api/phone/status")
      .then((r) => r.json())
      .then((d: { ready?: boolean }) => setPhoneReady(Boolean(d.ready)))
      .catch(() => setPhoneReady(false));
  }, []);
  // Calls placed or answered on the phone land in the family's history.
  useEffect(() => {
    if (!phoneReady) return;
    void syncPhoneCalls();
    const t = setInterval(() => void syncPhoneCalls(), 5000);
    return () => clearInterval(t);
  }, [phoneReady]);
  // Which language the caller speaks. Malayalam is the product; English lets a
  // visitor (a mentor, a doctor) try it themselves. Remembered in this browser.
  const [lang, setLang] = useState<CallLang>("ml");
  useEffect(() => {
    try {
      if (window.localStorage.getItem("orma-lang") === "en") setLang("en");
    } catch {
      /* storage blocked: Malayalam */
    }
  }, []);
  const chooseLang = (next: CallLang) => {
    setLang(next);
    try {
      window.localStorage.setItem("orma-lang", next);
    } catch {
      /* not remembered, still used */
    }
  };
  const ringPhone = (kind: "visit" | "dose" | "checkin" | "ask") => void startPhone(kind, patient.phone, lang);
  const [patient, setPatient] = useState<Patient>(DEFAULT_PATIENT);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { phase, record, lines, mode, kind, listening, problem, interim, hint } = view;
  const photos = usePhotos();
  // The tablet the dose call is about: the same choice runDoseFlow makes.
  const doseTarget =
    record.medicines.find((m) => m.status !== "stopped" && m.confirmation === "confirmed") ??
    record.medicines.find((m) => m.status !== "stopped") ??
    null;
  // SUMMARY means Orma has said goodbye: the call is over.
  const finished = phase === "SUMMARY" || phase === "ENDED";
  const idle = phase === "IDLE" || finished;
  const live = !idle;
  const haloMode = idle ? "idle" : phase === "RINGING" ? "ringing" : "live";
  const hasRecord = record.medicines.length > 0;
  const notes = record.notes ?? [];
  const mentions = record.mentions ?? [];
  const confirmedCount = record.medicines.filter((m) => m.confirmation === "confirmed").length;

  // D shows the state machine (presenter aid).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "d" || e.key === "D") && !(e.target instanceof HTMLInputElement)) setDebug((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Each visit to the page starts with an empty call screen. Past calls live
  // on the family dashboard, not here.
  useEffect(() => {
    const reload = () => setPatient(loadPatient());
    reload();
    window.addEventListener(PATIENT_EVENT, reload);
    return () => window.removeEventListener(PATIENT_EVENT, reload);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [lines.length]);

  const status =
    phase === "RINGING"
      ? STRINGS.call.incoming
      : phase === "PROCESSING"
          ? STRINGS.call.oneMoment
          : null;

  const asked = view.question && view.question.kind !== "nextVisit" ? view.question : null;
  // What Orma picked out of her sentence — underlined in her bubble the moment
  // extraction runs, just before each appears as a row.
  const picks = hasRecord
    ? [...record.medicines.map((m) => m.spokenName), ...record.tests, record.nextVisitRaw ?? ""].filter(Boolean)
    : [];
  const reminderTimes = hasRecord
    ? [...new Set(buildSchedule(record).reminders.filter((r) => r.time).map((r) => r.time as string))]
    : [];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-10 sm:px-8 lg:grid-cols-[360px_1fr] lg:gap-[72px] lg:py-12">
      {debug && <DebugReadout phase={phase} />}

      {/* ── The phone ─────────────────────────────────────────── */}
      <section aria-label="Phone call" className="lg:sticky lg:top-28 lg:self-start">
        <div className="rounded-[40px] bg-call-bg p-2.5 shadow-[0_30px_60px_-30px_rgb(17_21_19/0.55)]">
          <div className="flex h-[min(76vh,700px)] min-h-[540px] flex-col overflow-hidden rounded-[32px] bg-call-bg text-call-fg">
            {/* Call header */}
            <div className="flex items-center gap-3.5 border-b border-white/[0.07] px-6 pt-6 pb-4">
              <div className="relative size-[42px] shrink-0">
                {phase === "RINGING" && (
                  <>
                    <span aria-hidden="true" className="animate-ripple absolute inset-0 rounded-full border border-halo" />
                    <span aria-hidden="true" className="animate-ripple absolute inset-0 rounded-full border border-halo" style={{ animationDelay: "0.9s" }} />
                  </>
                )}
                <div
                  ref={live ? haloRef : undefined}
                  className="halo-ring absolute inset-0 rounded-full border-2 border-halo shadow-[0_0_0_6px_rgb(232_176_74/0.10)]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[1.5rem] leading-none font-semibold">Orma</p>
                <p className="mt-1 text-[0.82rem] text-call-dim">
                  {live ? `${KIND_TITLE[kind]}${mode === "demo" ? "" : ` · ${mode === "voice" ? "your voice" : mode === "phone" ? "on her phone" : "live"}`}` : MODE_TITLE[mode]}
                </p>
              </div>
              {live && (
                <div className="font-serif text-call-dim">
                  <CallTimer connectedAt={view.connectedAt} />
                </div>
              )}
            </div>

            {/* Conversation */}
            <div ref={scrollRef} className="flex-1 space-y-3.5 overflow-y-auto px-[18px] py-5" aria-live="polite">
              {lines.length === 0 && !live && (
                <div className="flex min-h-full flex-col items-center justify-center text-center">
                  <Halo mode={haloMode} ringRef={haloRef} />
                  <p className="mt-8 max-w-[17rem] font-serif text-[1.25rem] leading-snug text-call-fg/90 italic">
                    {hasRecord
                      ? "Start a new visit call, or try one of the reminder calls."
                      : `${patient.name} has just left the doctor, and calls Orma to tell it what the doctor said.`}
                  </p>
                </div>
              )}

              {/* Dose reminder: the family's photo of this tablet, big, so she knows which one. */}
              {live && kind === "dose" && doseTarget && photos[photoKey(doseTarget)] && (
                <div className="animate-rise mx-auto w-full max-w-[17rem] overflow-hidden rounded-2xl border border-halo/40 bg-white/[0.04]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photos[photoKey(doseTarget)]} alt={`Photo of ${doseTarget.spokenName}`} className="aspect-[4/3] w-full object-cover" />
                  <div className="px-4 py-2.5 text-center">
                    <p className="text-[0.75rem] font-bold tracking-wide text-halo uppercase">This one now</p>
                    <p lang="ml" className="text-[1.05rem] text-call-fg">{doseTarget.label ?? doseTarget.spokenName}</p>
                  </div>
                </div>
              )}

              {lines.map((line, i) => (
                <Bubble key={i} who={line.who} ml={line.ml} en={line.en} name={patient.name} latest={i === lines.length - 1 && live} picks={picks} />
              ))}

              {listening && live && (
                <div className="animate-rise rounded-2xl border border-halo/35 bg-halo/[0.08] px-4 py-3.5 text-center" role="status">
                  <Icon name="mic" size={20} className="mx-auto mb-1.5 text-halo" />
                  <p lang="ml" className="text-[1.05rem] text-call-fg">{STRINGS.call.listening.ml}</p>
                  <p className="text-[0.85rem] text-call-dim">
                    {mode === "voice" ? "Speak in Malayalam, then pause" : mode === "phone" ? "Recording her answer on the phone" : "Speak now, then pause, or tap Done speaking"}
                  </p>
                  <div className="mx-auto mt-2.5 h-1.5 w-40 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                    <div className="mic-bar h-full rounded-full bg-halo" />
                  </div>
                  {mode === "live" && (
                    <button
                      type="button"
                      onClick={() => finishTurn()}
                      className="mt-3 cursor-pointer rounded-full border border-halo/60 px-4 py-1.5 text-[0.85rem] font-semibold text-call-fg hover:bg-halo/15"
                    >
                      Done speaking
                    </button>
                  )}
                  {mode === "voice" && interim && (
                    <p lang="ml" className="mt-3 text-[1rem] leading-relaxed text-call-fg">{interim}</p>
                  )}
                  {mode === "voice" && hint && !interim && (
                    <div className="mt-3 border-t border-white/10 pt-3 text-left">
                      <p className="text-[0.75rem] font-bold tracking-wide text-halo uppercase">Try saying</p>
                      <p lang={hint.ml ? "ml" : "en"} className="mt-1 text-[0.98rem] leading-relaxed text-call-fg">{hint.ml ?? hint.en}</p>
                      {hint.ml && hint.en && hint.en !== hint.ml && (
                        <p className="mt-1 font-serif text-[0.95rem] text-call-dim italic">{hint.en}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {problem && (
                <div className="animate-rise flex items-start gap-2.5 rounded-2xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-[0.92rem] text-red-100" role="alert">
                  <Icon name="alert" size={18} className="mt-0.5" />
                  <span>{problem}</span>
                </div>
              )}

              {status && (
                <div className="animate-fade py-2 text-center text-call-dim">
                  <p lang="ml" className="text-[1.05rem]">{status.ml}</p>
                  <p className="font-serif text-[1rem] italic opacity-80">{status.en}</p>
                </div>
              )}
            </div>

            {/* Call button */}
            <div className="px-[18px] pt-3 pb-5">
              {live ? (
                <button
                  type="button"
                  onClick={hangUp}
                  className="flex h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-end text-[1.05rem] font-bold text-white transition-transform active:scale-[0.98]"
                >
                  <PhoneIcon className="rotate-[135deg]" /> End call
                </button>
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-center gap-2 text-[0.85rem] text-call-fg/70">
                    <span>Caller speaks</span>
                    {(["ml", "en"] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => chooseLang(l)}
                        aria-pressed={lang === l}
                        className={`cursor-pointer rounded-full border px-3 py-1 font-semibold transition-colors ${
                          lang === l ? "border-halo bg-halo/15 text-call-fg" : "border-white/15 text-call-fg/70 hover:border-halo/60"
                        }`}
                      >
                        {l === "ml" ? "മലയാളം" : "English"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void start("visit", { lang })}
                    className="flex h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-halo text-[1.05rem] font-bold text-call-bg transition-transform active:scale-[0.98]"
                  >
                    <PhoneIcon /> {hasRecord ? "New visit call" : "Call Orma"}
                  </button>
                  {canSpeak && (
                    <button
                      type="button"
                      onClick={() => void start("visit", { speak: true, lang })}
                      className="mt-2.5 flex h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 text-[0.95rem] font-semibold text-call-fg transition-colors hover:border-halo/60 active:scale-[0.98]"
                    >
                      <Icon name="mic" size={17} className="text-halo" /> Speak to Orma yourself
                    </button>
                  )}
                  {phoneReady && (
                    <button
                      type="button"
                      onClick={() => ringPhone("visit")}
                      disabled={!patient.phone}
                      title={patient.phone ? undefined : "Add her phone number: Family dashboard → Edit"}
                      className="mt-2.5 flex h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-halo/50 text-[0.95rem] font-semibold text-call-fg transition-colors hover:border-halo disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
                    >
                      <PhoneIcon /> Ring {patient.name}&apos;s phone
                    </button>
                  )}
                  {/* Two more calls, available any time: same shape as the buttons above. */}
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void start("checkin", { speak: canSpeak, lang })}
                      title="Orma asks how she is feeling today"
                      className="flex h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 text-[0.9rem] font-semibold whitespace-nowrap text-call-fg transition-colors hover:border-halo/60 active:scale-[0.98]"
                    >
                      <Icon name="mic" size={15} className="text-halo" /> Daily check-in
                    </button>
                    <button
                      type="button"
                      onClick={() => void start("ask", { speak: canSpeak, lang })}
                      title="She asks a question; Orma answers from what she said"
                      className="flex h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 text-[0.9rem] font-semibold whitespace-nowrap text-call-fg transition-colors hover:border-halo/60 active:scale-[0.98]"
                    >
                      <Icon name="mic" size={15} className="text-halo" /> Ask Orma
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        <p className="mt-4 text-center text-[0.9rem] text-ink-2">
          On {patient.name}&apos;s keypad phone this is only a voice. The subtitles are for you.
        </p>
      </section>

      {/* ── What Orma is writing down ─────────────────────────── */}
      <section aria-label="What Orma is writing down" className="min-w-0">
        <h2 className="font-serif text-[2.4rem] leading-[1.05] font-semibold tracking-[-0.015em] text-ink sm:text-[2.9rem]">
          What Orma is writing down
        </h2>
        <p className="mt-2.5 text-[1.05rem] text-ink-2">
          In {patient.name}&apos;s own words — never turned into a drug name.
        </p>

        {!hasRecord && notes.length === 0 && mentions.length === 0 ? (
          <div className="mt-10 border-t border-rule pt-10">
            <p className="font-serif text-[1.6rem] text-ink-3 italic">Nothing written down yet.</p>
            <p className="mt-2 max-w-[40ch] text-ink-2">
              Press <b className="text-ink">Call Orma</b>. Each medicine appears here the moment Orma hears it.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-8" aria-label={`${confirmedCount} of ${record.medicines.length} confirmed`}>
              <p className="flex items-baseline gap-2.5">
                <span className="font-serif text-[1.9rem] leading-none font-semibold text-ink tabular-nums">
                  <span className="inline-block overflow-hidden align-bottom">
                    <span key={confirmedCount} className="animate-roll inline-block">
                      {confirmedCount}
                    </span>
                  </span>{" "}
                  of {record.medicines.length}
                </span>
                <span className="text-[0.95rem] text-ink-2">confirmed on the call</span>
              </p>
              <div className="mt-3 h-[2px] bg-rule">
                <div
                  className="h-full bg-ok transition-[width] duration-700 ease-[cubic-bezier(0.65,0,0.35,1)]"
                  style={{ width: `${(confirmedCount / record.medicines.length) * 100}%` }}
                />
              </div>
            </div>

            <ul>
              {record.medicines.map((m, i) => (
                <MedicineCard
                  key={m.id}
                  m={m}
                  index={i}
                  asking={live && view.askingId === m.id}
                  question={live && view.askingId === m.id ? asked : null}
                />
              ))}
            </ul>

            <div className="mt-8 grid gap-8 sm:grid-cols-2">
              {record.tests.length > 0 && <Fact label="Before the next visit" value={record.tests.join(", ")} />}
              <Fact
                label="Next doctor visit"
                value={record.nextVisit ?? record.nextVisitRaw}
                note={finished && record.nextVisitConfirmation !== "confirmed" ? "Not confirmed yet" : undefined}
              />
            </div>

            {mentions.length > 0 && (
              <div className="animate-rise mt-8 rounded-2xl border border-st-stopped/40 bg-st-stopped/[0.06] p-5" role="alert">
                <p className="text-[0.95rem] font-bold text-st-stopped">
                  {patient.name} said how she is feeling. Orma doesn&apos;t give advice: the family has been told.
                </p>
                <ul className="mt-2 space-y-3">
                  {mentions.map((n, i) => (
                    <li key={i}>
                      <p lang="ml" className="text-[1.05rem] leading-relaxed text-ink">{n}</p>
                      <p className="font-serif text-[1rem] text-ink-2 italic">
                        {symptomLabels(n).length > 0 ? `Mentioned: ${symptomLabels(n).join(", ")}` : <En text={n} />}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {notes.length > 0 && (
              <div className="animate-rise mt-8 border-t border-rule pt-5">
                <p className="text-[0.9rem] text-ink-2">
                  Also said — no tablet Orma could name, so kept word for word
                </p>
                <ul className="mt-2 space-y-3">
                  {notes.map((n, i) => (
                    <li key={i}>
                      <p lang="ml" className="text-[1.05rem] leading-relaxed text-ink">{n}</p>
                      <p className="font-serif text-[1rem] text-ink-2 italic"><En text={n} /></p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {hasRecord && idle && (
          <div className="animate-rise mt-14 border-t border-ink pt-6">
            <h3 className="font-serif text-[1.6rem] font-semibold text-ink">Later, Orma calls back</h3>
            {reminderTimes.length > 0 && (
              <p className="mt-1.5 text-[1rem] text-ink-2">
                Every day at{" "}
                {reminderTimes.map((t, i) => (
                  <span key={t}>
                    {i > 0 && (i === reminderTimes.length - 1 ? " and " : ", ")}
                    <span className="font-serif text-[1.15em] font-semibold text-accent">{t}</span>
                  </span>
                ))}
                . In the real product these ring on their own — try them here.
              </p>
            )}
            <div className="mt-4">
              <FollowUp onClick={() => void start("ask", { speak: mode === "voice", lang })} title="Ask Orma" sub="She asks “which tablet now?”, “when is my visit?” and Orma answers from what she said" />
              <FollowUp onClick={() => void start("checkin", { speak: mode === "voice", lang })} title="Daily check-in" sub="“How are you feeling today?” — she talks, Orma keeps it for the doctor" />
              <FollowUp onClick={() => void start("dose", { speak: mode === "voice", lang })} title="Dose reminder" sub="“Time for your tablet — have you taken it?”" />
              <FollowUp onClick={() => void start("previsit", { speak: mode === "voice", lang })} title="Day-before-visit call" sub="Reads out only what changed since the last visit" />
              {phoneReady && patient.phone && (
                <FollowUp onClick={() => ringPhone("dose")} title="Dose reminder, on her real phone" sub={`Orma rings ${patient.phone} now`} />
              )}
              {phoneReady && patient.phone && (
                <FollowUp onClick={() => ringPhone("ask")} title="Ask Orma, on her real phone" sub={`Orma rings ${patient.phone}; she asks her questions`} />
              )}
              {phoneReady && patient.phone && (
                <FollowUp onClick={() => ringPhone("checkin")} title="Daily check-in, on her real phone" sub={`Orma rings ${patient.phone} and asks how she is`} />
              )}
            </div>
          </div>
        )}

        {finished && hasRecord && (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="group animate-rise mt-8 inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-ink px-6 py-3.5 text-[1rem] font-bold text-paper"
          >
            See it on the family dashboard
            <Icon name="arrowRight" size={18} className="transition-transform duration-300 group-hover:translate-x-1" />
          </button>
        )}

        <p className="mt-12 text-[0.88rem] text-ink-3">
          Orma records what the patient told it the doctor said. It gives no medical advice.
        </p>
      </section>
    </div>
  );
}

function Bubble({
  who,
  ml,
  en,
  name,
  latest,
  picks,
}: {
  who: "orma" | "patient";
  ml?: string;
  en?: string;
  name: string;
  latest: boolean;
  picks: string[];
}) {
  const orma = who === "orma";
  return (
    <div className={`animate-rise flex ${orma ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[86%] px-3.5 py-3 transition-shadow duration-500 ${
          orma ? "rounded-[18px_18px_18px_6px] bg-white/[0.06]" : "rounded-[18px_18px_6px_18px] bg-halo/[0.14]"
        } ${latest ? "shadow-[inset_0_0_0_1px_rgb(232_176_74/0.45)]" : ""}`}
      >
        <p className="mb-1 text-[0.75rem] text-call-dim/80">{orma ? "Orma" : name}</p>
        {!orma && ml ? (
          <Heard text={ml} picks={picks} />
        ) : (
          <Said
            ml={ml}
            en={en}
            mlClass="text-[1.04rem] leading-relaxed text-call-fg"
            enClass="animate-caption mt-0.5 text-[0.86rem] leading-snug text-call-dim"
          />
        )}
      </div>
    </div>
  );
}

/**
 * What she said, resolving word by word as Orma hears it. When extraction
 * runs, the words Orma picked out get underlined in reading order.
 */
function Heard({ text, picks }: { text: string; picks: string[] }) {
  const english = useEnglish(text);
  const parts = text.split(/(\s+)/);
  const words = parts.flatMap((p, i) => (p && !/^\s+$/.test(p) ? [i] : []));
  const clean = (w: string) => normalizeMl(w.replace(/[.,!?।]/g, "")).toLowerCase();

  const picked = new Set<number>();
  for (const phrase of picks) {
    const target = normalizeMl(phrase).toLowerCase().split(/\s+/).filter(Boolean);
    if (target.length === 0) continue;
    for (let k = 0; k + target.length <= words.length; k += 1) {
      if (target.every((t, j) => clean(parts[words[k + j]]) === t)) {
        for (let j = 0; j < target.length; j += 1) {
          picked.add(words[k + j]);
          if (j < target.length - 1) picked.add(words[k + j] + 1);
        }
      }
    }
  }

  let n = 0;
  return (
    <>
      <p lang="ml" className="text-[1.04rem] leading-relaxed text-call-fg">
        {parts.map((p, i) => {
          if (!p) return null;
          if (/^\s+$/.test(p)) return <span key={i} className={picked.has(i) ? "picked" : undefined}>{p}</span>;
          const delay = `${n++ * 32}ms`;
          return (
            <span key={i} className={`animate-word inline-block ${picked.has(i) ? "picked" : ""}`} style={{ animationDelay: delay }}>
              {p}
            </span>
          );
        })}
      </p>
      {english && english !== text && (
        <p className="animate-caption mt-0.5 text-[0.86rem] leading-snug text-call-dim">{english}</p>
      )}
    </>
  );
}

function Fact({ label, value, note }: { label: string; value: string | null; note?: string }) {
  return (
    <div className="animate-rise">
      <p className="text-[0.9rem] text-ink-2">{label}</p>
      <p className="animate-ink-in mt-0.5 font-serif text-[1.65rem] leading-tight font-semibold text-ink">
        {value ? <En text={value} /> : "—"}
      </p>
      {value && (
        <p lang="ml" className="text-[0.9rem] text-ink-3">
          {value}
        </p>
      )}
      {note && <p className="mt-1 text-[0.9rem] font-bold text-accent">{note}</p>}
    </div>
  );
}

function FollowUp({ onClick, title, sub }: { onClick: () => void; title: string; sub: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full cursor-pointer items-center gap-4 border-b border-rule py-4 text-left"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-call-bg text-halo transition-transform duration-300 group-hover:scale-105">
        <PhoneIcon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-[1.3rem] leading-tight font-semibold text-ink">{title}</span>
        <span className="block text-[0.92rem] text-ink-2">{sub}</span>
      </span>
      <Icon name="arrowRight" size={20} className="text-ink-3 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-ink" />
    </button>
  );
}

function PhoneIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
    </svg>
  );
}
