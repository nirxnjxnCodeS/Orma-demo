import { STRINGS } from "@/strings";
import type { Medicine } from "@/lib/types";

/**
 * One row, carrying two independent dimensions without turning into badges.
 *
 * Status is a typographic label with a glyph, always in the same place.
 * Confirmation is the row's frame, not another label: hatched and dashed while
 * open, solid once closed. Colour never carries meaning on its own — in
 * greyscale the glyph, the strikethrough and the border style still read.
 */

const GLYPH = { new: "＋", continued: "＝", changed: "→", stopped: "✕" } as const;
const TONE = {
  new: "text-st-new",
  continued: "text-st-same",
  changed: "text-st-changed",
  stopped: "text-st-stopped",
} as const;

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
  const statusKey = medicine.status === "continued" ? "same" : medicine.status;
  const label = STRINGS.status[statusKey];
  const stopped = medicine.status === "stopped";
  const asking = medicine.confirmation === "asking";
  const open = medicine.confirmation === "unconfirmed";

  const body = [
    medicine.dose,
    medicine.frequency,
  ].filter(Boolean) as string[];

  return (
    <li
      className={`animate-row-in relative flex gap-3 py-4 pr-3 pl-0 ${
        open ? "bg-open-bg" : "bg-paper"
      } ${asking ? "outline-3 outline-ink" : open ? "outline-2 outline-dashed outline-open-edge" : ""}`}
      aria-current={asking ? "step" : undefined}
    >
      {/* Left rule carries confirmation state: hatched → solid orange → solid green. */}
      <span
        aria-hidden="true"
        className={`w-[6px] shrink-0 self-stretch ${
          open ? "hatch" : asking ? "bg-open-edge" : "bg-ok"
        }`}
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span lang="ml" className={`text-rec-label font-bold tracking-wide ${TONE[medicine.status]}`}>
            <span aria-hidden="true">{GLYPH[medicine.status]}</span> {label.ml}
            {gloss && <span className="ml-2 font-normal text-ink-2">({label.en})</span>}
          </span>

          <span
            lang="ml"
            className={`text-rec-label font-bold ${
              open ? "text-open-fg" : asking ? "text-open-edge" : "text-ok"
            }`}
          >
            <span aria-hidden="true">{open ? "◌" : asking ? "◐" : "✓"}</span>{" "}
            {open
              ? STRINGS.confirmation.unconfirmed.ml
              : asking
                ? STRINGS.confirmation.unconfirmed.ml
                : STRINGS.confirmation.confirmed.ml}
          </span>
        </div>

        {/* Her words, exactly as she said them. Never a drug name. */}
        <p
          lang="ml"
          className={`text-rec-drug mt-1 font-bold text-ink ${stopped ? "line-through decoration-2" : ""}`}
        >
          {medicine.spokenName}
        </p>

        {body.length > 0 && (
          <p lang="ml" className={`text-rec-body mt-0.5 ${stopped ? "text-ink-2" : "text-ink-2"}`}>
            {medicine.status === "changed" && medicine.previousDose && (
              <span className="line-through decoration-2">{medicine.previousDose} </span>
            )}
            {body.join(" · ")}
          </p>
        )}

        {asking && question && (
          <p className="text-rec-body mt-3 border-l-2 border-ink/20 pl-3 text-ink">
            <span lang="ml">{question.ml}</span>
            {gloss && <span className="mt-1 block text-rec-label text-ink-2">{question.en}</span>}
          </p>
        )}

        {gloss && (
          <p className="text-rec-label mt-1 text-ink-2 italic">
            &ldquo;{medicine.spokenName}&rdquo; — kept as spoken, never resolved to a drug name
          </p>
        )}
      </div>
    </li>
  );
}
