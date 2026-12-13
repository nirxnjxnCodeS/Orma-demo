"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PATIENT, loadCalls, loadPatient, type CallLog, type Patient } from "@/lib/history";
import { amountOf, compareVisits } from "@/lib/changes";
import { doctorNote } from "@/lib/checkin";
import { loadPhotos, photoKey } from "@/lib/photos";
import { En } from "@/components/Said";
import { StatusWord } from "@/components/Ink";
import { Icon } from "@/components/Icon";

/**
 * One page the patient hands the doctor at the next visit: what she told Orma
 * the doctor said last time, in English with her own words beside it, and what
 * changed. This answers the question that started the project — "what has
 * changed since last time?" — before the doctor has to ask it.
 */
export default function PrintPage() {
  const [calls, setCalls] = useState<CallLog[] | null>(null);
  const [patient, setPatient] = useState<Patient>(DEFAULT_PATIENT);
  const [photos, setPhotos] = useState<Record<string, string>>({});

  useEffect(() => {
    setCalls(loadCalls());
    setPatient(loadPatient());
    setPhotos(loadPhotos());
  }, []);

  if (calls === null) return null;

  const visits = [...calls].reverse().filter((c) => c.kind === "visit" && c.record.medicines.length > 0);
  const latest = visits[0];
  const previous = visits[1];
  // Check-ins can come before the first visit call: the note still prints.
  const hasCheckins = calls.some((c) => c.kind === "checkin" && c.checkin);

  return (
    <div className="min-h-dvh bg-paper text-ink print:bg-white">
      <div className="sticky top-0 z-10 border-b border-rule bg-paper/90 backdrop-blur-md print:hidden">
        <div className="mx-auto flex max-w-[52rem] items-center justify-between gap-4 px-6 py-3">
          <a href="/" className="text-[0.95rem] text-ink-2 underline underline-offset-2 hover:text-ink">
            Back to Orma
          </a>
          {(latest || hasCheckins) && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-ink px-5 py-2.5 font-bold text-paper"
            >
              <Icon name="printer" size={17} /> Print
            </button>
          )}
        </div>
      </div>

      <article className="animate-rise mx-auto max-w-[52rem] bg-white px-10 py-12 shadow-[0_20px_50px_-30px_rgb(27_26_23/0.35)] sm:my-10 print:my-0 print:max-w-none print:px-0 print:py-0 print:shadow-none">
        {!latest && !hasCheckins ? (
          <p className="font-serif text-[1.6rem] text-ink-3 italic">No calls yet, so there is nothing to print.</p>
        ) : !latest ? (
          <>
            <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-5">
              <div>
                <p className="text-[0.85rem] text-ink-2">How the patient has been, in her own words</p>
                <h1 className="mt-1 font-serif text-[2.4rem] leading-none font-semibold">{patient.name}</h1>
                <p className="mt-2 text-[0.95rem] text-ink-2">
                  {patient.age} · {patient.place}
                  {patient.phone && <> · {patient.phone}</>}
                </p>
              </div>
              <div className="text-right text-[0.85rem] text-ink-2">
                <p className="font-serif text-[1.4rem] font-semibold text-ink">Orma</p>
                <p>Printed {fmt(Date.now())}</p>
              </div>
            </header>
            <CheckinNote calls={calls} title="What she told Orma on daily check-ins" />
            <p className="mt-10 border-t border-ink pt-4 text-[0.85rem] leading-relaxed text-ink-2">
              From daily voice check-in calls. Her words, by day, with plain labels. Orma gives no medical advice and
              does not suggest a cause.
            </p>
          </>
        ) : (
          <>
            <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-5">
              <div>
                <p className="text-[0.85rem] text-ink-2">Medicines as told by the patient</p>
                <h1 className="mt-1 font-serif text-[2.4rem] leading-none font-semibold">{patient.name}</h1>
                <p className="mt-2 text-[0.95rem] text-ink-2">
                  {patient.age} · {patient.place}
                  {patient.phone && <> · {patient.phone}</>}
                </p>
              </div>
              <div className="text-right text-[0.85rem] text-ink-2">
                <p className="font-serif text-[1.4rem] font-semibold text-ink">Orma</p>
                <p>Recorded {fmt(latest.startedAt)}</p>
              </div>
            </header>

            <table className="mt-6 w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-ink text-[0.8rem] text-ink-2">
                  <th className="py-2 pr-4 font-normal">Medicine</th>
                  <th className="py-2 pr-4 font-normal">Her words</th>
                  <th className="py-2 pr-4 font-normal">How she was told to take it</th>
                  <th className="py-2 font-normal">This visit</th>
                </tr>
              </thead>
              <tbody>
                {latest.record.medicines.map((m) => (
                  <tr key={m.id} className="border-b border-rule align-top">
                    <td className="py-3 pr-4 font-serif text-[1.25rem] font-semibold">
                      <div className="flex items-center gap-3">
                        {photos[photoKey(m)] && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={photos[photoKey(m)]} alt="" className="size-12 shrink-0 rounded-md object-cover" />
                        )}
                        <span className={m.status === "stopped" ? "text-ink-2 line-through" : ""}>
                          <En text={m.spokenName} />
                        </span>
                      </div>
                    </td>
                    <td lang="ml" className="py-3 pr-4 text-[0.95rem] text-ink-2">
                      {m.spokenName}
                    </td>
                    <td className="py-3 pr-4 text-[0.98rem]">
                      {m.status === "stopped" ? (
                        <span className="text-ink-2">Stop</span>
                      ) : (
                        <>
                          {amountOf(m) ? <En text={amountOf(m)} /> : <span className="text-ink-3">Not clear</span>}
                          {m.foodKind && <span className="text-ink-2"> · {m.foodKind} food</span>}
                          {m.confirmation !== "confirmed" && (
                            <span className="block text-[0.85rem] font-bold text-accent">Not confirmed on the call</span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3">
                      <StatusWord status={m.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {previous && (
              <section className="mt-8">
                <h2 className="font-serif text-[1.4rem] font-semibold">
                  Since the visit before ({fmtDay(previous.startedAt)})
                </h2>
                <ul className="mt-2 space-y-1.5 text-[0.98rem]">
                  {compareVisits(previous.record, latest.record)
                    .filter((c) => c.kind !== "same")
                    .map((c) => (
                      <li key={`${c.kind}-${c.medicine.id}`}>
                        <b>
                          <En text={c.medicine.spokenName} />
                        </b>{" "}
                        —{" "}
                        {c.kind === "new"
                          ? "new"
                          : c.kind === "stopped"
                            ? "stopped"
                            : c.kind === "changed"
                              ? (
                                <>
                                  changed from {c.before ? <En text={c.before} /> : "—"} to {c.after ? <En text={c.after} /> : "—"}
                                </>
                              )
                              : "not mentioned this time"}
                      </li>
                    ))}
                </ul>
              </section>
            )}

            <CheckinNote calls={calls} title="Since the last visit: what she told Orma" />

            <section className="mt-8 grid grid-cols-2 gap-8 border-t border-rule pt-5">
              <div>
                <p className="text-[0.85rem] text-ink-2">Tests ordered</p>
                <p className="mt-1 font-serif text-[1.3rem] font-semibold">
                  {latest.record.tests.length > 0 ? <En text={latest.record.tests.join(", ")} /> : "None mentioned"}
                </p>
              </div>
              <div>
                <p className="text-[0.85rem] text-ink-2">Next visit</p>
                <p className="mt-1 font-serif text-[1.3rem] font-semibold">
                  {latest.record.nextVisit ?? latest.record.nextVisitRaw ? (
                    <En text={latest.record.nextVisit ?? latest.record.nextVisitRaw} />
                  ) : (
                    "Not mentioned"
                  )}
                </p>
              </div>
            </section>

            {(latest.record.notes ?? []).length > 0 && (
              <section className="mt-8 border-t border-rule pt-5">
                <p className="text-[0.85rem] text-ink-2">Also said, in her words</p>
                <ul className="mt-1 space-y-2">
                  {(latest.record.notes ?? []).map((n, i) => (
                    <li key={i}>
                      <p lang="ml">{n}</p>
                      <p className="text-[0.9rem] text-ink-2 italic"><En text={n} /></p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="mt-10 border-t border-ink pt-4 text-[0.85rem] leading-relaxed text-ink-2">
              This is what the patient remembered the doctor saying, confirmed back to her by voice on a phone call
              after the visit. Names are in her own words and are never matched to a drug. It is not a prescription —
              please check it against your own notes.
            </p>
          </>
        )}
      </article>
    </div>
  );
}

function fmt(ms: number) {
  return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function fmtDay(ms: number) {
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Symptoms by day, missed doses and what changed: counts and dates, never a cause. */
function CheckinNote({ calls, title }: { calls: CallLog[]; title: string }) {
  const note = doctorNote(calls);
  const days = note.days.filter((d) => d.symptoms.length > 0 || d.doses.missed > 0);
  if (days.length === 0 && note.patterns.length === 0 && note.questions.length === 0) return null;
  return (
    <>
    {note.questions.length > 0 && (
      <section className="mt-8 border-t border-rule pt-5">
        <h2 className="font-serif text-[1.4rem] font-semibold">Questions she asked, for you</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[0.98rem]">
          {note.questions.map((q, i) => (
            <li key={i}>{q.day}: “<En text={q.text} />”</li>
          ))}
        </ul>
      </section>
    )}
                <section className="mt-8 border-t border-rule pt-5">
                  <h2 className="font-serif text-[1.4rem] font-semibold">{title}</h2>
                  <p className="text-[0.85rem] text-ink-2">From daily check-in calls and dose reminders. Her words, by day. No interpretation.</p>
                  {note.patterns.length > 0 && (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-[0.98rem]">
                      {note.patterns.map((p, i) => <li key={i}>{p}</li>)}
                      {note.changedAtLastVisit.length > 0 && (
                        <li>
                          Changed at the last visit: <En text={note.changedAtLastVisit.join(", ")} />.
                        </li>
                      )}
                    </ul>
                  )}
                  <table className="mt-4 w-full border-collapse text-left text-[0.95rem]">
                    <thead>
                      <tr className="border-b border-ink text-[0.8rem] text-ink-2">
                        <th className="py-1.5 pr-4 font-normal">Day</th>
                        <th className="py-1.5 pr-4 font-normal">What she reported</th>
                        <th className="py-1.5 pr-4 font-normal">Her words</th>
                        <th className="py-1.5 font-normal">Doses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {days.map((d) => (
                        <tr key={d.day} className="border-b border-rule align-top">
                          <td className="py-2 pr-4 whitespace-nowrap">{d.day}</td>
                          <td className={`py-2 pr-4 ${d.urgent ? "text-st-stopped" : ""}`}>{d.summary.length > 0 ? d.summary.join(" ") : d.symptoms.join(", ") || "—"}</td>
                          <td lang="ml" className="py-2 pr-4 text-ink-2">{d.said.join(" … ") || "—"}</td>
                          <td className="py-2 whitespace-nowrap">{d.doses.missed > 0 ? `${d.doses.missed} missed` : d.doses.taken > 0 ? `${d.doses.taken} taken` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
    </>
  );
}
