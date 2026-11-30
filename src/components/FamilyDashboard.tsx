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
import { buildSchedule, SLOT_LABEL, type Reminder, type Slot } from "@/lib/schedule";
import { En, Said } from "./Said";
import { Icon, type IconName } from "./Icon";

/**
 * The family's side: English, read at leisure, on any phone or laptop.
 * Everything here comes from the calls saved in history.
 */

const KIND: Record<CallLog["kind"], { title: string; icon: IconName; tag: "Call" | "Reminder" }> = {
  visit: { title: "Doctor-visit call", icon: "stethoscope", tag: "Call" },
  dose: { title: "Dose reminder", icon: "pill", tag: "Reminder" },
  previsit: { title: "Day-before-visit reminder", icon: "calendar", tag: "Reminder" },
};

const SLOT_ICON: Record<Slot, IconName> = { morning: "sunrise", afternoon: "sun", night: "moon" };
const SLOT_ORDER: Slot[] = ["morning", "afternoon", "night"];
const COLS: Record<number, string> = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" };
const FILTERS = ["all", "calls", "reminders"] as const;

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
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid size-16 shrink-0 place-items-center rounded-full bg-halo/25 text-[1.7rem] font-bold text-st-changed">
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
              <p className="text-[1.8rem] font-bold leading-tight tracking-[-0.02em] text-ink">
                {patient.callsThem} <span className="font-normal text-ink-2">· {patient.name}</span>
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
        <div className="self-start rounded-full bg-white px-4 py-2 text-[0.9rem] text-ink-2 ring-1 ring-rule sm:self-auto">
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
          {latest && (
            <TodayStrip
              who={patient.callsThem}
              record={latest.record}
              missed={showMissed && missedAlert ? missedAlert : null}
            />
          )}

          {latest && <ReminderSchedule record={latest.record} who={patient.callsThem} />}

          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1.1fr]">
            {/* Current medicines */}
            <section>
              <h2 className="text-[1.35rem] font-bold tracking-[-0.01em] text-ink">Current medicines</h2>
              <p className="text-[0.95rem] text-ink-2">
                What {patient.callsThem} told Orma the doctor said
                {lastVisit && <> · {fmtDate(lastVisit.startedAt)}</>}
              </p>
              {latest && (
                <>
                  <ul className="mt-4 space-y-3">
                    {latest.record.medicines.map((m, i) => (
                      <MedicineCard key={m.id} m={m} index={i} />
                    ))}
                  </ul>
                </>
              )}
            </section>

            {/* History */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[1.35rem] font-bold tracking-[-0.01em] text-ink">Call history</h2>
                  <p className="text-[0.95rem] text-ink-2">Every call and reminder Orma made</p>
                </div>
                <div className="relative grid grid-cols-3 rounded-full border border-rule bg-white p-0.5 text-[0.9rem]" role="tablist">
                  <span
                    aria-hidden="true"
                    className="tab-pill absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)] rounded-full bg-ink"
                    style={{ transform: `translateX(${FILTERS.indexOf(filter) * 100}%)` }}
                  />
                  {FILTERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="tab"
                      aria-selected={filter === f}
                      onClick={() => setFilter(f)}
                      className={`relative z-[1] cursor-pointer rounded-full px-3.5 py-1.5 font-bold capitalize transition-colors duration-300 ${
                        filter === f ? "text-paper" : "text-ink-2 hover:text-ink"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <ul className="mt-4 space-y-3">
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

/** Next reminder after now; if none are left today, the first one tomorrow. */
function nextReminder(reminders: Reminder[]): (Reminder & { tomorrow: boolean }) | null {
  const toMin = (t: string) => {
    const m = t.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!m) return 0;
    return ((Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(m[2]);
  };
  const timed = reminders.filter((r) => r.time).sort((a, b) => toMin(a.time!) - toMin(b.time!));
  if (timed.length === 0) return null;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const later = timed.find((r) => toMin(r.time!) > mins);
  return later ? { ...later, tomorrow: false } : { ...timed[0], tomorrow: true };
}

/**
 * The answer to the only question the family opens this page with:
 * is she all right today? A missed dose takes over the top of it.
 */
function TodayStrip({
  who,
  record,
  missed,
}: {
  who: string;
  record: CallLog["record"];
  missed: CallLog | null;
}) {
  const all = record.medicines.length;
  const confirmed = record.medicines.filter((m) => m.confirmation === "confirmed").length;
  const taking = record.medicines.filter((m) => m.status !== "stopped").length;
  const next = nextReminder(buildSchedule(record).reminders);
  const visit = record.nextVisit ?? record.nextVisitRaw;
  const missedMed = missed?.record.medicines.find((x) => x.doseOutcome === "missed");

  return (
    <section className="animate-card-in mt-6 overflow-hidden rounded-3xl bg-call-bg text-call-fg shadow-[0_12px_32px_-16px_rgb(15_20_18/0.6)]">
      {missed && (
        <div role="alert" className="flex items-start gap-3 border-b border-white/10 bg-st-stopped/30 px-6 py-4">
          <Icon name="alert" size={22} className="mt-0.5 text-red-200" />
          <div>
            <p className="text-[1.15rem] font-bold text-white">
              {who} may have missed a dose
              {missedMed && (
                <>
                  {" "}— <En text={missedMed.spokenName} />
                </>
              )}
            </p>
            <p className="text-[0.95rem] text-red-100/90">
              Orma reminded twice and heard “later” both times · {fmtDate(missed.startedAt)}. You might want to give{" "}
              {who} a call.
            </p>
          </div>
        </div>
      )}

      <p className="px-6 pt-5 text-[0.8rem] font-bold tracking-[0.12em] text-halo uppercase">{who} today</p>
      <dl className="grid divide-y divide-white/10 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat icon="pill" label="Medicines">
          <span className="tabular-nums">{confirmed}</span>
          <span className="text-call-dim"> / {all}</span>
          <Sub>confirmed on the call · {taking} still taking</Sub>
        </Stat>
        <Stat icon="alarm" label={next?.tomorrow ? "Next reminder · tomorrow" : "Next reminder call"}>
          {next ? next.time : "—"}
          <Sub>{next ? <En text={next.medicine.spokenName} /> : "No reminder times set yet"}</Sub>
        </Stat>
        <Stat icon="calendar" label="Next doctor visit">
          {visit ? <En text={visit} /> : "—"}
          <Sub>{record.tests.length > 0 ? <>Before it: <En text={record.tests.join(", ")} /></> : "No tests noted"}</Sub>
        </Stat>
      </dl>
    </section>
  );
}

function Stat({ icon, label, children }: { icon: IconName; label: string; children: React.ReactNode }) {
  return (
    <div className="px-6 pt-3 pb-5 sm:pt-4">
      <dt className="flex items-center gap-2 text-[0.85rem] text-call-dim">
        <Icon name={icon} size={16} className="text-halo" />
        {label}
      </dt>
      <dd className="mt-1.5 text-[1.9rem] leading-tight font-bold tracking-[-0.02em]">{children}</dd>
    </div>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return <span className="mt-1 block text-[0.92rem] font-normal tracking-normal text-call-dim">{children}</span>;
}

/** The day as Orma will ring through it: morning, afternoon, night. */
function ReminderSchedule({ record, who }: { record: CallLog["record"]; who: string }) {
  const { reminders, unscheduled } = buildSchedule(record);
  if (reminders.length === 0 && unscheduled.length === 0) return null;
  const slots = SLOT_ORDER.filter((slot) => reminders.some((r) => r.slot === slot));

  return (
    <section className="mt-10">
      <h2 className="text-[1.35rem] font-bold tracking-[-0.01em] text-ink">Reminder calls</h2>
      <p className="text-[0.95rem] text-ink-2">Orma rings {who} at these times, every day, to remind them to take each tablet.</p>

      {slots.length > 0 && (
        <div
          className={`mt-4 grid divide-y divide-rule overflow-hidden rounded-2xl border border-rule bg-white sm:divide-x sm:divide-y-0 ${COLS[slots.length]}`}
        >
          {slots.map((slot) => (
            <div key={slot} className="p-5">
              <p className="flex items-center gap-2 text-[0.8rem] font-bold tracking-[0.1em] text-ink-2 uppercase">
                <Icon name={SLOT_ICON[slot]} size={16} />
                {SLOT_LABEL[slot]}
              </p>
              <ol className="mt-3 space-y-3.5">
                {reminders
                  .filter((r) => r.slot === slot)
                  .map((r, i) => (
                    <li key={i} className="flex items-baseline gap-3">
                      <span className="w-[4.8rem] shrink-0 text-[1.1rem] font-bold text-ink tabular-nums">
                        {r.time ?? "—"}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-bold text-ink">
                          <En text={r.medicine.spokenName} />
                        </span>
                        <span className={`block text-[0.9rem] ${r.food ? "text-ink-2" : "font-bold text-open-fg"}`}>
                          {r.food === "before" ? "Before food" : r.food === "after" ? "After food" : "Before/after food not clear — time not set"}
                        </span>
                      </span>
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      {unscheduled.length > 0 && (
        <p className="mt-3 flex items-start gap-2 text-[0.95rem] font-bold text-open-fg">
          <Icon name="circleDashed" size={17} className="mt-0.5" />
          <span>
            No reminder set for{" "}
            {unscheduled.map((u, i) => (
              <span key={u.medicine.id}>
                {i > 0 && ", "}
                <En text={u.medicine.spokenName} />
              </span>
            ))}{" "}
            — how many times a day isn&apos;t clear. Worth checking with {who}.
          </span>
        </p>
      )}
      <p className="mt-3 text-[0.85rem] text-ink-2">
        Default times from what {who} said (e.g. twice a day = morning and night). Not medical advice.
      </p>
    </section>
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
    <li className="overflow-hidden rounded-2xl border border-rule bg-white transition-shadow duration-200 hover:shadow-[0_2px_10px_rgb(27_26_23/0.06)]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full cursor-pointer items-start gap-3 p-4 text-left">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${k.tag === "Reminder" ? "bg-blue-50 text-st-new" : "bg-stone-100 text-ink"}`}>
          <Icon name={k.icon} size={18} />
        </span>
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
        <Icon name="chevronDown" size={20} className={`mt-1 text-ink-2 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="animate-fade-in border-t border-rule bg-stone-50 px-4 py-3">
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
        Reminded about <En text={m.spokenName} /> — said it was taken.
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
