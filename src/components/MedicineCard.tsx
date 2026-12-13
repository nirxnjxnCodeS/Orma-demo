"use client";

import { MAX_REASKS } from "@/lib/conversation";
import type { Medicine } from "@/lib/types";
import { reminderSummary } from "@/lib/schedule";
import { En } from "./Said";
import { StatusWord, Tick } from "./Ink";

/**
 * One medicine, set like a line in a printed record: the English name in
 * serif, her own Malayalam words beneath it, a status word, and whether it was
 * confirmed on the call.
 *
 * Motion is tied to what happens on the call. The name wipes in like ink when
 * Orma writes it down. When Orma turns to ask about it, a warm wash comes up
 * and a bar draws down the edge. The tick draws when she confirms it. A
 * medicine the doctor stopped is struck through by a line that draws across.
 */

type Check = "waiting" | "asking" | "confirmed" | "unclear";

function check(m: Medicine): Check {
  if (m.confirmation === "confirmed") return "confirmed";
  if (m.confirmation === "asking") return "asking";
  return m.reasks >= MAX_REASKS ? "unclear" : "waiting";
}

export function MedicineCard({
  m,
  asking = false,
  index = 0,
  question = null,
  variant = "call",
  showCheck = true,
  photo = null,
  onPhoto,
}: {
  m: Medicine;
  /** Orma is asking about this row right now (either question). */
  asking?: boolean;
  /** Position in the list, for the staggered arrival. */
  index?: number;
  /** The question being asked about this row, shown inside it. */
  question?: { ml: string; en: string } | null;
  /** "call": full row with details. "compact": the dashboard's shorter row. */
  variant?: "call" | "compact";
  showCheck?: boolean;
  /** The family's photo of this strip, if they took one. */
  photo?: string | null;
  /** Dashboard only: the family adds or changes the photo. */
  onPhoto?: (file: File) => void;
}) {
  const c: Check = asking ? "asking" : check(m);
  const stopped = m.status === "stopped";
  const delay = `${index * 110}ms`;

  const name = (
    <div className="min-w-0">
      <p
        className="animate-ink-in font-serif text-[1.65rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
        style={{ animationDelay: delay }}
      >
        <span className={stopped ? "strike" : ""}>
          <En text={m.spokenName} />
        </span>
      </p>
      <p lang="ml" className="mt-1 text-[0.95rem] text-ink-2">
        {m.spokenName}
      </p>
    </div>
  );

  if (variant === "compact") {
    return (
      <li className="animate-rise border-b border-rule py-5 first:border-t" style={{ animationDelay: delay }}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            {onPhoto && (
              <label className="group relative grid size-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-ink-3 bg-wash text-center text-[0.68rem] leading-tight text-ink-2 hover:border-ink">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt={`Photo of ${m.spokenName}`} className="size-full object-cover" />
                ) : (
                  <span className="px-1">+ Photo of the strip</span>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onPhoto(f);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            {name}
          </div>
          <StatusWord status={m.status} />
        </div>
        {!stopped && <Details m={m} inline />}
      </li>
    );
  }

  return (
    <li
      className={`animate-rise relative border-b py-6 ${
        c === "asking" ? "animate-wash -mx-5 border-transparent bg-wash px-5" : "border-rule"
      }`}
      style={{ animationDelay: delay }}
      aria-current={c === "asking" ? "step" : undefined}
    >
      {c === "asking" && (
        <span aria-hidden="true" className="animate-bar absolute inset-y-0 left-0 w-[3px] origin-top bg-halo" />
      )}

      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-[1.1fr_1fr_auto]">
        {name}
        <div>{stopped ? <p className="text-[1rem] text-ink-2">Stopped by the doctor</p> : <Details m={m} />}</div>
        <div className="flex flex-row flex-wrap items-center gap-x-4 gap-y-2 sm:flex-col sm:items-end">
          <StatusWord status={m.status} />
          {showCheck && <CheckWord c={c} />}
        </div>
      </div>

      {c === "asking" && question && (
        <div className="animate-rise mt-5 border-t border-accent/20 pt-4" style={{ animationDelay: "160ms" }}>
          <p className="text-[0.8rem] font-bold text-accent">Orma is asking</p>
          <p lang="ml" className="mt-1 text-[1.15rem] text-ink">
            {question.ml}
          </p>
          <p className="animate-caption font-serif text-[1.2rem] text-ink-2 italic">{question.en}</p>
        </div>
      )}
    </li>
  );
}

function Details({ m, inline = false }: { m: Medicine; inline?: boolean }) {
  const amount = [m.dose, m.frequency, m.duration].filter(Boolean).join(" · ");
  const food = m.foodKind === "before" ? "Before food" : m.foodKind === "after" ? "After food" : null;
  const foodUnclear = !m.foodKind && (m.foodReasks ?? 0) >= 2;
  const times = reminderSummary(m)?.split(", ") ?? [];

  if (inline) {
    return (
      <p className="mt-2 text-[1rem] text-ink">
        {amount ? <En text={amount} /> : <span className="text-ink-3">Amount not clear</span>}
        {food && <span className="text-ink-2"> · {food.toLowerCase()}</span>}
        {foodUnclear && <span className="text-accent"> · before/after food not clear</span>}
      </p>
    );
  }

  return (
    <div className="space-y-0.5 text-[1rem] leading-relaxed">
      <p className="text-ink">{amount ? <En text={amount} /> : <span className="text-ink-3">Amount not clear</span>}</p>
      {food && <p className="text-ink-2">{food}</p>}
      {foodUnclear && <p className="text-accent">Before or after food isn&apos;t clear</p>}
      {m.doseOutcome && (
        <p className={m.doseOutcome === "taken" ? "text-ok" : "text-st-stopped"}>
          Last reminder: {m.doseOutcome === "taken" ? "taken" : "missed"}
        </p>
      )}
      {times.length > 0 && (
        <p className="text-[0.92rem] text-accent">
          {times.length > 1 ? "Reminders " : "Reminder "}
          {times.map((t, i) => (
            <span key={t}>
              {i > 0 && " · "}
              <span className="font-serif text-[1.08em] font-semibold">{t}</span>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function CheckWord({ c }: { c: Check }) {
  if (c === "confirmed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[0.875rem] font-bold text-ok">
        <Tick /> Confirmed
      </span>
    );
  }
  if (c === "asking") return <span className="text-[0.875rem] font-bold text-accent">Asking now…</span>;
  if (c === "unclear") return <span className="text-[0.875rem] font-bold text-st-stopped">Still unclear</span>;
  return <span className="text-[0.875rem] text-ink-3">Not asked yet</span>;
}
