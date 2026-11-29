"use client";

import { STRINGS } from "@/strings";
import type { Question } from "@/lib/conversation";
import type { VisitRecord } from "@/lib/types";
import { MedicineRow } from "./MedicineRow";

/**
 * The paper sheet: light, dense, meant to be read. It rises from the bottom
 * while the dark call surface shrinks to a strip, so the record feels like
 * something the call produced rather than another screen.
 */
export function RecordSheet({
  record,
  askingId,
  question,
  gloss,
  summary,
  familyNotified,
}: {
  record: VisitRecord;
  askingId: string | null;
  question: Question | null;
  gloss: boolean;
  summary: boolean;
  familyNotified: boolean;
}) {
  const unconfirmed = record.medicines.filter((m) => m.confirmation === "unconfirmed");
  const missed = record.medicines.filter((m) => m.doseOutcome === "missed");

  return (
    <section
      className="animate-sheet-in flex-1 overflow-y-auto rounded-t-2xl bg-paper pb-28 text-ink shadow-[0_-12px_32px_rgba(0,0,0,0.35)]"
      aria-label="Visit record"
    >
      <div className="mx-auto w-full max-w-xl px-5 pt-5">
      <header className="mb-4">
        <h2 lang="ml" className="text-rec-label font-bold tracking-wide text-ink-2">
          {STRINGS.record.header.ml}
          {gloss && <span className="ml-2 font-normal">({STRINGS.record.header.en})</span>}
        </h2>
        {gloss && (
          <>
            <p className="text-rec-label mt-1 text-ink-2 italic">
              Names are kept exactly as she said them — never resolved to a drug name.
            </p>
            {/* Presenter aid only. The frames are meant to read without it. */}
            <p className="text-rec-label mt-2 flex flex-wrap gap-x-4 gap-y-1 text-ink-2">
              <span><span className="mr-1 inline-block h-3 w-[3px] translate-y-px bg-rule" /> waiting</span>
              <span><span className="mr-1 inline-block h-3 w-[5px] translate-y-px bg-open-edge" /> being asked</span>
              <span><span className="mr-1 inline-block h-3 w-[5px] translate-y-px bg-ok" /> confirmed</span>
              <span><span className="hatch mr-1 inline-block h-3 w-[5px] translate-y-px" /> still unclear</span>
            </p>
          </>
        )}
      </header>

      <ul className="divide-y divide-rule">
        {record.medicines.map((m) => (
          <MedicineRow
            key={m.id}
            medicine={m}
            gloss={gloss}
            question={m.id === askingId && question?.kind === "medicine" ? question : null}
          />
        ))}
      </ul>

      {record.tests.length > 0 && (
        <p lang="ml" className="text-rec-body mt-5 border-t border-rule pt-4 text-ink">
          <span className="text-rec-label font-bold text-ink-2">
            {gloss ? "Tests · " : ""}
          </span>
          {record.tests.join(" · ")}
        </p>
      )}

      <p lang="ml" className="text-rec-body mt-3 text-ink">
        <span className="text-rec-label font-bold text-ink-2">
          {STRINGS.record.nextVisit.ml}
          {gloss && <span className="font-normal"> ({STRINGS.record.nextVisit.en})</span>} ·{" "}
        </span>
        {record.nextVisit ?? record.nextVisitRaw ?? "—"}
        {summary && record.nextVisitConfirmation !== "confirmed" && (
          <span className="ml-2 text-rec-label text-open-fg">
            <span aria-hidden="true">◌</span> {STRINGS.confirmation.unconfirmed.ml}
          </span>
        )}
      </p>

      {familyNotified && (
        <p
          lang="ml"
          className="text-rec-body mt-5 border-2 border-open-edge bg-open-bg px-4 py-3 font-bold text-open-fg"
        >
          {STRINGS.doseCall.familyNotified.ml}
          {gloss && <span className="ml-2 font-normal">({STRINGS.doseCall.familyNotified.en})</span>}
        </p>
      )}

      {summary && (
        <div className="mt-6 border-t-2 border-ink/15 pt-4">
          <dl className="grid grid-cols-3 gap-3 text-center">
            <Tally
              n={record.medicines.filter((m) => m.confirmation === "confirmed").length}
              label={STRINGS.confirmation.confirmed}
              gloss={gloss}
              tone="text-ok"
            />
            <Tally
              n={unconfirmed.length}
              label={STRINGS.confirmation.unconfirmed}
              gloss={gloss}
              tone="text-open-fg"
            />
            <Tally n={missed.length} label={STRINGS.doseCall.missed} gloss={gloss} tone="text-st-stopped" />
          </dl>
          <p className="text-rec-label mt-4 text-ink-2">
            Orma records what you told it the doctor said. It gives no medical advice.
          </p>
        </div>
      )}
      </div>
    </section>
  );
}

function Tally({
  n,
  label,
  gloss,
  tone,
}: {
  n: number;
  label: { ml: string; en: string };
  gloss: boolean;
  tone: string;
}) {
  return (
    <div>
      <dd className={`text-[2.25rem] font-bold leading-none ${tone}`}>{n}</dd>
      <dt lang="ml" className="text-rec-label mt-1 text-ink-2">
        {label.ml}
        {gloss && <span className="block font-normal">{label.en}</span>}
      </dt>
    </div>
  );
}
