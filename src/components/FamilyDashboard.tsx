"use client";

import { useEffect, useMemo, useState } from "react";
import {
  clearCalls,
  loadCalls,
  loadPatient,
  onHistoryChange,
  savePatient,
  DEFAULT_PATIENT,
  type CallLog,
  type Patient,
} from "@/lib/history";
import { MedicineCard } from "./MedicineCard";
import { buildSchedule, SLOT_LABEL } from "@/lib/schedule";
import { En, Said } from "./Said";

/**
 * The family's side: English, read at leisure, on any phone or laptop.
 * Everything here comes from the calls saved in history.
 */

const KIND = {
  visit: { title: "Doctor-visit call", icon: "🩺", tag: "Call" },
  dose: { title: "Dose reminder", icon: "💊", tag: "Reminder" },
  previsit: { title: "Day-before-visit reminder", icon: "📅", tag: "Reminder" },
} as const;

type Filter = "all" | "calls" | "reminders";

export function FamilyDashboard({ onOpenCall }: { onOpenCall: () => void }) {
  const [calls, setCalls] = useState<CallLog[]>([]);
  const [patient, setPatient] = useState<Patient>(DEFAULT_PATIENT);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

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
  const showMissed = missedAlert && lastDose && missedAlert.id === lastDose.id;

  const shown = newestFirst.filter((c) =>
    filter === "all" ? true : filter === "calls" ? c.kind === "visit" : c.kind !== "visit",
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      {/* Patient + who is signed in */}
      <section className="flex flex-col gap-4 rounded-2xl border border-rule bg-white p-5 sm:flex-row sm:items-center">
        <div className="grid size-14 shrink-0 place-items-center rounded-full bg-halo/25 text-[1.5rem] font-bold text-st-changed">
          {patient.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <PatientForm
              patient={patient}
              onDone={(p) => {
                if (p) savePatient(p);
                setEditing(false);
              }}
            />
          ) : (
            <>
              <p className="text-[1.4rem] font-bold leading-tight text-ink">
                {patient.callsThem} · {patient.name}
              </p>
              <p className="text-[1rem] text-ink-2">
                {patient.age} · {patient.place} · uses a keypad phone ·{" "}
                <button type="button" className="underline" onClick={() => setEditing(true)}>
                  Edit
                </button>
              </p>
            </>
          )}
        </div>
        <div className="rounded-lg bg-stone-100 px-3 py-2 text-[0.9rem] text-ink-2">
          Signed in as <b className="text-ink">{patient.viewer}</b>
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[0.75rem] font-bold text-st-changed">DEMO LOGIN</span>
        </div>
      </section>

      {calls.length === 0 ? (
        <section className="mt-6 rounded-2xl border border-dashed border-rule bg-white/60 p-10 text-center">
          <p className="text-[1.25rem] font-bold text-ink">No calls yet</p>
          <p className="mt-1 text-ink-2">
            When {patient.callsThem} talks to Orma, the call and what was noted show up here.
          </p>
          <button
            type="button"
            onClick={onOpenCall}
            className="mt-4 rounded-xl bg-ink px-5 py-3 font-bold text-paper"
          >
            Go to the patient&apos;s call →
          </button>
        </section>
      ) : (
        <>
          {showMissed && missedAlert && <MissedBanner log={missedAlert} who={patient.callsThem} />}

          {latest && <ReminderSchedule record={latest.record} who={patient.callsThem} />}

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            {/* Current medicines */}
            <section>
              <h2 className="text-[1.3rem] font-bold text-ink">Current medicines</h2>
              <p className="text-[0.95rem] text-ink-2">
                What {patient.callsThem} told Orma the doctor said
                {lastVisit && <> · {fmtDate(lastVisit.startedAt)}</>}
              </p>
              {latest && (
                <>
                  <ul className="mt-3 space-y-3">
                    {latest.record.medicines.map((m) => (
                      <MedicineCard key={m.id} m={m} />
                    ))}
                  </ul>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <MiniFact label="Next visit" value={latest.record.nextVisit ?? latest.record.nextVisitRaw} />
                    <MiniFact label="Tests" value={latest.record.tests.join(", ") || null} />
                  </div>
                </>
              )}
            </section>

            {/* History */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[1.3rem] font-bold text-ink">Call history</h2>
                  <p className="text-[0.95rem] text-ink-2">Every call and reminder Orma made</p>
                </div>
                <div className="flex rounded-lg border border-rule bg-white p-0.5 text-[0.9rem]" role="tablist">
                  {(["all", "calls", "reminders"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="tab"
                      aria-selected={filter === f}
                      onClick={() => setFilter(f)}
                      className={`rounded-md px-3 py-1.5 font-bold capitalize ${
                        filter === f ? "bg-ink text-paper" : "text-ink-2"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <ul className="mt-3 space-y-3">
                {shown.map((c) => (
                  <HistoryItem
                    key={c.id}
                    log={c}
                    who={patient.name}
                    open={open === c.id}
                    onToggle={() => setOpen(open === c.id ? null : c.id)}
                  />
                ))}
                {shown.length === 0 && <li className="text-ink-2">Nothing here yet.</li>}
              </ul>

              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Clear all saved calls from this browser?")) clearCalls();
                }}
                className="mt-4 text-[0.85rem] text-ink-2 underline"
              >
                Clear demo history
              </button>
            </section>
          </div>
        </>
      )}

      <p className="mt-8 text-[0.9rem] text-ink-2">
        Orma records what {patient.callsThem} told it the doctor said. It is not a prescription and gives no medical
        advice — check with the doctor or pharmacist if anything looks wrong.
      </p>
    </div>
  );
}

function ReminderSchedule({ record, who }: { record: CallLog["record"]; who: string }) {
  const { reminders, unscheduled } = buildSchedule(record);
  if (reminders.length === 0 && unscheduled.length === 0) return null;
  return (
    <section className="mt-6 rounded-2xl border border-rule bg-white p-5">
      <h2 className="text-[1.3rem] font-bold text-ink">⏰ Today&apos;s reminder calls</h2>
      <p className="text-[0.95rem] text-ink-2">
        Orma calls {who} at these times to remind them to take each tablet.
      </p>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {reminders.map((r, i) => (
          <li key={i} className="flex items-start gap-3 rounded-xl border border-rule bg-paper/60 p-3">
            <span className="min-w-[5.5rem] text-[1.1rem] font-bold text-ink">
              {r.time ?? SLOT_LABEL[r.slot]}
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-ink">
                <En text={r.medicine.spokenName} />
              </span>
              <span className={`block text-[0.9rem] ${r.food ? "text-ink-2" : "font-bold text-open-fg"}`}>
                {r.food === "before"
                  ? `${SLOT_LABEL[r.slot]} · before food`
                  : r.food === "after"
                    ? `${SLOT_LABEL[r.slot]} · after food`
                    : "Before/after food not clear — time not set"}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {unscheduled.length > 0 && (
        <p className="mt-3 text-[0.95rem] font-bold text-open-fg">
          ◌ No reminder set for{" "}
          {unscheduled.map((u, i) => (
            <span key={u.medicine.id}>
              {i > 0 && ", "}
              <En text={u.medicine.spokenName} />
            </span>
          ))}{" "}
          — how many times a day isn&apos;t clear. Worth checking with {who}.
        </p>
      )}
      <p className="mt-3 text-[0.85rem] text-ink-2">
        Default times from what {who} said (e.g. twice a day = morning and night). Not medical advice.
      </p>
    </section>
  );
}

function MissedBanner({ log, who }: { log: CallLog; who: string }) {
  const m = log.record.medicines.find((x) => x.doseOutcome === "missed");
  return (
    <div className="mt-5 flex items-start gap-3 rounded-xl border-2 border-st-stopped/40 bg-red-50 p-4" role="alert">
      <span className="text-[1.4rem]" aria-hidden="true">⚠️</span>
      <div>
        <p className="text-[1.1rem] font-bold text-st-stopped">
          {who} may have missed a dose{m && <> — <En text={m.spokenName} /></>}
        </p>
        <p className="text-[0.95rem] text-ink">
          Orma reminded twice and heard “later” both times · {fmtDate(log.startedAt)}. You might want to give a call.
        </p>
      </div>
    </div>
  );
}

function HistoryItem({
  log,
  who,
  open,
  onToggle,
}: {
  log: CallLog;
  who: string;
  open: boolean;
  onToggle: () => void;
}) {
  const k = KIND[log.kind];
  const mins = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60000));
  return (
    <li className="overflow-hidden rounded-xl border border-rule bg-white">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 p-4 text-left">
        <span className="text-[1.4rem]" aria-hidden="true">{k.icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="text-[1.05rem] font-bold text-ink">{k.title}</span>
            <span className={`rounded px-1.5 py-0.5 text-[0.7rem] font-bold uppercase ${k.tag === "Reminder" ? "bg-blue-50 text-st-new" : "bg-stone-100 text-st-same"}`}>
              {k.tag}
            </span>
          </div>
          <p className="text-[0.85rem] text-ink-2">
            {fmtDate(log.startedAt)} · {mins} min{log.endedEarly ? " · ended early" : ""}
          </p>
          <p className="mt-1 text-[0.98rem] text-ink">
            <Summary log={log} />
          </p>
        </div>
        <span className="text-ink-2" aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="border-t border-rule bg-stone-50 px-4 py-3">
          <p className="mb-2 text-[0.8rem] font-bold tracking-wide text-ink-2 uppercase">Conversation</p>
          <ol className="space-y-2.5">
            {log.lines.map((l, i) => (
              <li key={i} className="text-[0.95rem]">
                <span className={`font-bold ${l.who === "orma" ? "text-st-same" : "text-st-changed"}`}>
                  {l.who === "orma" ? "Orma" : who}:
                </span>
                <div className="pl-3">
                  <Said ml={l.ml} en={l.en} mlClass="text-ink-2 text-[0.9rem]" enClass="text-ink" />
                </div>
              </li>
            ))}
          </ol>
        </div>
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
        Reminded about <En text={m.spokenName} /> — said it was taken ✓
      </>
    ) : (
      <>
        Reminded about <En text={m.spokenName} /> — said “later” twice. Marked missed, family notified.
      </>
    );
  }
  const changes = meds.filter((m) => m.status !== "continued").length;
  return <>Read out {changes} change{changes === 1 ? "" : "s"} since the last visit, and the next visit date.</>;
}

function MiniFact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-xl border border-rule bg-white p-3">
      <p className="text-[0.8rem] font-bold tracking-wide text-ink-2 uppercase">{label}</p>
      <p className="text-[1.05rem] font-bold text-ink">{value ? <En text={value} /> : "—"}</p>
    </div>
  );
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
      <div className="flex items-end gap-2">
        <button type="submit" className="rounded-md bg-ink px-3 py-1.5 font-bold text-paper">Save</button>
        <button type="button" onClick={() => onDone(null)} className="px-2 py-1.5 text-ink-2">Cancel</button>
      </div>
    </form>
  );
}

function fmtDate(ms: number) {
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
