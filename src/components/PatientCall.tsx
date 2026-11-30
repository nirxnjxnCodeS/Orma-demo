"use client";

import { useEffect, useRef, useState } from "react";
import { STRINGS } from "@/strings";
import { useCall } from "@/lib/useCall";
import { loadPatient, DEFAULT_PATIENT, type Patient } from "@/lib/history";
import { Halo } from "./Halo";
import { CallTimer } from "./CallTimer";
import { DebugReadout } from "./DebugReadout";
import { MedicineCard } from "./MedicineCard";
import { buildSchedule } from "@/lib/schedule";
import { En, Said } from "./Said";
import { Icon, type IconName } from "./Icon";

const KIND_TITLE = {
  visit: "After the doctor visit",
  dose: "Dose reminder call",
  previsit: "Day-before-visit reminder",
} as const;

/**
 * The patient's side. On her keypad phone this is only a voice call — she sees
 * nothing. The screen is for whoever is watching the demo: the call, with every
 * line in Malayalam and an English subtitle, and what Orma is writing down.
 */
export function PatientCall({ onOpenDashboard }: { onOpenDashboard: () => void }) {
  const haloRef = useRef<HTMLDivElement>(null);
  const { view, start, hangUp } = useCall(haloRef);
  const [debug, setDebug] = useState(false);
  const [patient, setPatient] = useState<Patient>(DEFAULT_PATIENT);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { phase, record, lines, mode, kind, listening, problem } = view;
  // SUMMARY means Orma has said goodbye: the call is over.
  const finished = phase === "SUMMARY" || phase === "ENDED";
  const idle = phase === "IDLE" || finished;
  const live = !idle;
  const haloMode = idle ? "idle" : phase === "RINGING" ? "ringing" : "live";
  const hasRecord = record.medicines.length > 0;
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
    setPatient(loadPatient());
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

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[400px_1fr] lg:gap-10">
      {debug && <DebugReadout phase={phase} />}

      {/* ── The phone ─────────────────────────────────────────── */}
      <section aria-label="Phone call" className="flex flex-col">
        <p className="mb-2 text-[0.95rem] text-ink-2">
          On {patient.name}&apos;s keypad phone this is just a voice call. The subtitles are for you.
        </p>

        <div className="flex h-[min(78vh,720px)] min-h-[560px] flex-col overflow-hidden rounded-[2rem] border-4 border-stone-800 bg-call-bg text-call-fg shadow-xl">
          {/* Call header */}
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-3">
            <div className="relative size-9 shrink-0">
              <div
                ref={live ? haloRef : undefined}
                className="halo-ring absolute inset-0 rounded-full border-2 border-halo"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[1.1rem] font-bold leading-tight">Orma</p>
              <p className="text-[0.85rem] text-call-dim">{live ? KIND_TITLE[kind] : mode === "demo" ? "Demo mode · scripted voice" : "Live"}</p>
            </div>
            {live && <CallTimer connectedAt={view.connectedAt} />}
          </div>

          {/* Conversation */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {lines.length === 0 && !live && (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Halo mode={haloMode} ringRef={haloRef} />
                <p className="mt-6 max-w-[16rem] text-[1.05rem] text-call-dim">
                  {hasRecord
                    ? "Start a new visit call, or try one of the reminder calls below."
                    : `${patient.name} has just left the doctor and calls Orma to tell it what the doctor said.`}
                </p>
              </div>
            )}

            {lines.map((line, i) => (
              <Bubble key={i} who={line.who} ml={line.ml} en={line.en} name={patient.name} latest={i === lines.length - 1 && live} />
            ))}

            {listening && live && (
              <div className="animate-bubble-in rounded-xl border border-halo/40 bg-halo/10 px-4 py-3 text-center" role="status">
                <Icon name="mic" size={20} className="mx-auto mb-1 text-halo" />
                <p lang="ml" className="text-[1.05rem] text-call-fg">{STRINGS.call.listening.ml}</p>
                <p className="text-[0.9rem] text-call-dim">
                  {STRINGS.call.listening.en} speak now, then pause for 4 seconds
                </p>
                <div className="mx-auto mt-2 h-2 w-40 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div className="mic-bar h-full rounded-full bg-halo" />
                </div>
              </div>
            )}

            {problem && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-400/50 bg-red-500/15 px-4 py-3 text-[0.95rem] text-red-100" role="alert">
                <Icon name="alert" size={18} className="mt-0.5" />
                <span>{problem}</span>
              </div>
            )}

            {status && (
              <div className="py-2 text-center text-call-dim">
                <p lang="ml" className="text-[1.05rem]">{status.ml}</p>
                <p className="text-[0.85rem] opacity-80">{status.en}</p>
              </div>
            )}
          </div>

          {/* Call button */}
          <div className="border-t border-white/10 px-5 py-4">
            {live ? (
              <button
                type="button"
                onClick={hangUp}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-end text-[1.15rem] font-bold text-white active:scale-[0.98]"
              >
                <PhoneIcon className="rotate-[135deg]" /> End call
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void start("visit")}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-halo text-[1.15rem] font-bold text-call-bg active:scale-[0.98]"
              >
                <PhoneIcon /> {hasRecord ? "New visit call" : "Call Orma"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ── What Orma is writing down ─────────────────────────── */}
      <section aria-label="What Orma is writing down" className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h2 className="text-[1.6rem] font-bold leading-tight tracking-[-0.02em] text-ink">What Orma is writing down</h2>
            <p className="mt-1 max-w-[46ch] text-[1rem] text-ink-2">
              Built from the patient&apos;s own words — never turned into drug names. The family sees this on their dashboard.
            </p>
          </div>
          {hasRecord && <Progress done={confirmedCount} total={record.medicines.length} />}
        </div>

        {!hasRecord ? (
          <div className="mt-6 grid place-items-center rounded-2xl border border-dashed border-rule bg-white/50 px-6 py-14 text-center">
            <Icon name="pill" size={28} className="text-ink-2/60" />
            <p className="mt-3 text-[1.1rem] font-bold text-ink">Nothing written down yet</p>
            <p className="mt-1 max-w-[34ch] text-ink-2">
              Press <b>Call Orma</b>. Each medicine appears here the moment Orma hears it.
            </p>
          </div>
        ) : (
          <>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {record.medicines.map((m, i) => (
                <MedicineCard key={m.id} m={m} index={i} asking={live && view.askingId === m.id} />
              ))}
            </ul>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {record.tests.length > 0 && (
                <Fact icon="testTube" label="Tests to do" value={record.tests.join(", ")} />
              )}
              <Fact
                icon="calendar"
                label="Next visit"
                value={record.nextVisit ?? record.nextVisitRaw}
                note={finished && record.nextVisitConfirmation !== "confirmed" ? "Not confirmed yet" : undefined}
              />
            </div>
          </>
        )}

        {hasRecord && idle && (
          <div className="animate-card-in mt-6 rounded-2xl border border-rule bg-white p-5">
            <h3 className="text-[1.15rem] font-bold text-ink">Later, Orma calls back</h3>
            {buildSchedule(record).reminders.some((r) => r.time) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[0.95rem] text-ink">
                <Icon name="alarm" size={17} className="text-st-new" /> Reminder calls every day at{" "}
                <b>
                  {[...new Set(buildSchedule(record).reminders.filter((r) => r.time).map((r) => r.time))].join(", ")}
                </b>
              </p>
            )}
            <p className="mt-1 text-[0.95rem] text-ink-2">
              In the real product these happen on their own. Try them here:
            </p>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <FollowUp icon="pill" onClick={() => void start("dose")} title="Dose reminder" sub="“Time for your tablet — have you taken it?”" />
              <FollowUp icon="calendar" onClick={() => void start("previsit")} title="Day-before-visit call" sub="Reads out only what changed" />
            </div>
          </div>
        )}

        {finished && hasRecord && (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="group mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-ink px-6 py-3.5 text-[1.05rem] font-bold text-paper sm:w-auto"
          >
            See it on the family dashboard
            <Icon name="arrowRight" size={18} className="transition-transform duration-300 group-hover:translate-x-1" />
          </button>
        )}

        <p className="mt-6 text-[0.9rem] text-ink-2">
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
}: {
  who: "orma" | "patient";
  ml?: string;
  en?: string;
  name: string;
  latest: boolean;
}) {
  const orma = who === "orma";
  return (
    <div className={`animate-bubble-in flex ${orma ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-4 py-2.5 ${
          orma ? "rounded-bl-sm bg-white/10" : "rounded-br-sm bg-halo/20"
        } ${latest ? "ring-1 ring-halo/60" : ""}`}
      >
        <p className="mb-0.5 text-[0.75rem] font-bold tracking-wide text-call-dim uppercase">
          {orma ? "Orma" : name}
        </p>
        <Said
          ml={ml}
          en={en}
          mlClass="text-[1.15rem] leading-relaxed text-call-fg"
          enClass="mt-1 text-[0.95rem] leading-snug text-call-dim"
        />
      </div>
    </div>
  );
}

function Fact({
  icon,
  label,
  value,
  note,
}: {
  icon: IconName;
  label: string;
  value: string | null;
  note?: string;
}) {
  return (
    <div className="animate-card-in flex gap-3 rounded-2xl border border-rule bg-white p-4">
      <Icon name={icon} size={20} className="mt-0.5 text-ink-2" />
      <div className="min-w-0">
        <p className="text-[0.8rem] font-bold tracking-[0.08em] text-ink-2 uppercase">{label}</p>
        <p className="mt-0.5 text-[1.2rem] font-bold text-ink">{value ? <En text={value} /> : "—"}</p>
        {value && (
          <p className="text-[0.92rem] text-ink-2">
            Their words: <span lang="ml" className="text-ink">{value}</span>
          </p>
        )}
        {note && (
          <p className="mt-1 flex items-center gap-1.5 text-[0.9rem] font-bold text-open-fg">
            <Icon name="circleDashed" size={15} /> {note}
          </p>
        )}
      </div>
    </div>
  );
}

/** "3 of 4 confirmed" — the confirmation loop, visible at a glance. */
function Progress({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className="min-w-[11rem]" aria-label={`${done} of ${total} confirmed`}>
      <p className="text-right text-[0.95rem] text-ink-2">
        <span className="text-[1.35rem] font-bold text-ink tabular-nums">{done}</span>
        <span className="text-ink-2"> / {total} confirmed</span>
      </p>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-rule/70">
        <div
          className="h-full rounded-full bg-ok transition-[width] duration-500 ease-[var(--ease-arrive)]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function FollowUp({
  icon,
  onClick,
  title,
  sub,
}: {
  icon: IconName;
  onClick: () => void;
  title: string;
  sub: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-1 cursor-pointer items-center gap-3 rounded-xl border border-rule bg-paper/40 px-4 py-3 text-left transition-[border-color,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-ink-2/40 hover:bg-white"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-call-bg text-halo">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[1.05rem] font-bold text-ink">{title}</span>
        <span className="block text-[0.9rem] text-ink-2">{sub}</span>
      </span>
      <Icon name="arrowRight" size={18} className="text-ink-2 transition-transform duration-200 group-hover:translate-x-1" />
    </button>
  );
}

function PhoneIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
    </svg>
  );
}
