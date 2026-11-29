import { STRINGS } from "@/strings";
import { MAX_REASKS } from "@/lib/conversation";
import type { Medicine } from "@/lib/types";

/**
 * One row, carrying two independent dimensions without turning into badges.
 *
 * Status is a typographic label with a glyph, always in the same place.
 * Confirmation is the row's frame, not another label.
 *
 * Four frames, not three. "Not asked yet" and "asked twice and still unclear"
 * are different facts and used to share one loud treatment, which meant most of
 * the list wore warning tape for most of the call and the alarming style stopped
 * meaning anything. Now the queue is quiet, the row being asked about is the
 * only loud thing on screen, and the hatching is kept for a row that genuinely
 * failed — where it appears once, if at all.
 *
 * Colour never carries meaning alone: in greyscale the glyph, the strikethrough
 * and the border style still read.
 */

const GLYPH = { new: "＋", continued: "＝", changed: "→", stopped: "✕" } as const;
const TONE = {
  new: "text-st-new",
  continued: "text-st-same",
  changed: "text-st-changed",
  stopped: "text-st-stopped",
} as const;

type RowState = "pending" | "asking" | "unresolved" | "confirmed";

function rowState(medicine: Medicine): RowState {
  if (medicine.confirmation === "confirmed") return "confirmed";
  if (medicine.confirmation === "asking") return "asking";
  // Out of re-asks: genuinely unresolved, and worth looking alarming.
  return medicine.reasks >= MAX_REASKS ? "unresolved" : "pending";
}

const FRAME: Record<RowState, string> = {
  pending: "bg-paper",
  asking: "bg-open-bg outline-3 outline-ink",
  unresolved: "bg-open-bg outline-2 outline-dashed outline-open-edge",
  confirmed: "bg-paper",
};

const RULE: Record<RowState, string> = {
  pending: "w-[3px] bg-rule",
  asking: "w-[6px] bg-open-edge",
  unresolved: "w-[6px] hatch",
  confirmed: "w-[6px] bg-ok",
};

export function MedicineRow({
  medicine,
  gloss,
  question,
}: {
  medicine: Medicine;
  /** Presenter aid: English under the Malayalam, toggled with G. */
  gloss: boolean;
  /** The question being asked right now, shown inside the row. */
  question?: { ml: string; en: string } | null;
}) {
  const state = rowState(medicine);
  const statusKey = medicine.status === "continued" ? "same" : medicine.status;
  const label = STRINGS.status[statusKey];
  const stopped = medicine.status === "stopped";

  const body = [medicine.dose, medicine.frequency].filter(Boolean) as string[];

  return (
    <li
      className={`animate-row-in relative flex gap-3 py-4 pr-3 pl-0 ${FRAME[state]}`}
      aria-current={state === "asking" ? "step" : undefined}
    >
      <span aria-hidden="true" className={`shrink-0 self-stretch ${RULE[state]}`} />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span lang="ml" className={`text-rec-label font-bold tracking-wide ${TONE[medicine.status]}`}>
            <span aria-hidden="true">{GLYPH[medicine.status]}</span> {label.ml}
            {gloss && <span className="ml-2 font-normal text-ink-2">({label.en})</span>}
          </span>

          {/* Nothing on the right while a row waits its turn: a row that hasn't
              been asked about yet has nothing to report. */}
          {state === "confirmed" && (
            <span lang="ml" className="text-rec-label font-bold text-ok">
              <span aria-hidden="true">✓</span> {STRINGS.confirmation.confirmed.ml}
              {gloss && (
                <span className="ml-2 font-normal text-ink-2">
                  ({STRINGS.confirmation.confirmed.en})
                </span>
              )}
            </span>
          )}
          {state === "unresolved" && (
            <span lang="ml" className="text-rec-label font-bold text-open-fg">
              <span aria-hidden="true">◌</span> {STRINGS.confirmation.unconfirmed.ml}
              {gloss && (
                <span className="ml-2 font-normal text-open-fg/80">
                  ({STRINGS.confirmation.unconfirmed.en})
                </span>
              )}
            </span>
          )}
        </div>

        {/* Her words, exactly as she said them. Never a drug name. */}
        <p
          lang="ml"
          className={`text-rec-drug mt-1 font-bold text-ink ${stopped ? "line-through decoration-2" : ""}`}
        >
          {medicine.spokenName}
        </p>

        {body.length > 0 && (
          <p lang="ml" className="text-rec-body mt-0.5 text-ink-2">
            {medicine.status === "changed" && medicine.previousDose && (
              <span className="line-through decoration-2">{medicine.previousDose} </span>
            )}
            {body.join(" · ")}
          </p>
        )}

        {state === "asking" && question && (
          <p className="text-rec-body mt-3 border-l-2 border-ink/25 pl-3 text-ink">
            <span lang="ml">{question.ml}</span>
            {gloss && <span className="mt-1 block text-rec-label text-ink-2">{question.en}</span>}
          </p>
        )}
      </div>
    </li>
  );
}
