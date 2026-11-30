"use client";

import { MAX_REASKS } from "@/lib/conversation";
import type { Medicine } from "@/lib/types";
import { reminderSummary } from "@/lib/schedule";
import { En } from "./Said";

/**
 * One medicine, English first, the patient's own Malayalam words underneath.
 * One status pill and one confirmation line — nothing else.
 */

const STATUS = {
  new: { label: "New", icon: "+", cls: "bg-blue-50 text-st-new border-blue-200" },
  continued: { label: "Same as before", icon: "=", cls: "bg-stone-100 text-st-same border-stone-300" },
  changed: { label: "Changed", icon: "→", cls: "bg-amber-50 text-st-changed border-amber-200" },
  stopped: { label: "Stopped", icon: "✕", cls: "bg-red-50 text-st-stopped border-red-200" },
} as const;

type Check = "waiting" | "asking" | "confirmed" | "unclear";

function check(m: Medicine): Check {
  if (m.confirmation === "confirmed") return "confirmed";
  if (m.confirmation === "asking") return "asking";
  return m.reasks >= MAX_REASKS ? "unclear" : "waiting";
}

const CHECK: Record<Check, { text: string; cls: string }> = {
  waiting: { text: "Not asked yet", cls: "text-ink-2" },
  asking: { text: "Orma is asking now…", cls: "text-open-fg font-bold" },
  confirmed: { text: "✓ Confirmed on the call", cls: "text-ok font-bold" },
  unclear: { text: "◌ Still unclear — worth checking", cls: "text-open-fg font-bold" },
};

export function MedicineCard({
  m,
  showCheck = true,
  asking = false,
}: {
  m: Medicine;
  showCheck?: boolean;
  /** Orma is asking about this row right now (either question). */
  asking?: boolean;
}) {
  const s = STATUS[m.status];
  const c = asking ? "asking" : check(m);
  const stopped = m.status === "stopped";
  const detail = [m.dose, m.frequency].filter(Boolean).join(" · ");

  return (
    <li
      className={`rounded-xl border bg-white p-4 transition-shadow ${
        c === "asking" ? "border-open-edge shadow-[0_0_0_3px_rgba(194,65,12,0.18)]" : "border-rule"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-[1.25rem] font-bold leading-tight text-ink ${stopped ? "line-through decoration-2" : ""}`}>
            <En text={m.spokenName} />
          </p>
          <p className="mt-0.5 text-[0.95rem] text-ink-2">
            Their words: <span lang="ml">{m.spokenName}</span>
          </p>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[0.85rem] font-bold ${s.cls}`}>
          <span aria-hidden="true">{s.icon}</span> {s.label}
        </span>
      </div>

      {detail && !stopped && (
        <p className="mt-2 text-[1.05rem] text-ink">
          {m.status === "changed" && m.previousDose && (
            <span className="text-ink-2 line-through">
              <En text={m.previousDose} />{" "}
            </span>
          )}
          <En text={detail} />
        </p>
      )}

      {!stopped && (m.foodKind || (m.foodReasks ?? 0) >= 2) && (
        <p className="mt-1 text-[1.05rem] text-ink">
          {m.foodKind === "before" ? "🍽 Before food" : m.foodKind === "after" ? "🍽 After food" : (
            <span className="font-bold text-open-fg">◌ Before/after food not clear</span>
          )}
          {m.food && (
            <span className="ml-2 text-[0.9rem] text-ink-2">
              (<span lang="ml">{m.food}</span>)
            </span>
          )}
        </p>
      )}

      {!stopped && reminderSummary(m) && (
        <p className="mt-1 text-[0.95rem] text-st-new">⏰ Reminder calls: {reminderSummary(m)}</p>
      )}

      {m.doseOutcome && (
        <p className={`mt-2 text-[0.95rem] font-bold ${m.doseOutcome === "taken" ? "text-ok" : "text-st-stopped"}`}>
          Last reminder: {m.doseOutcome === "taken" ? "taken ✓" : "missed ✕"}
        </p>
      )}

      {showCheck && <p className={`mt-2 text-[0.95rem] ${CHECK[c].cls}`}>{CHECK[c].text}</p>}
    </li>
  );
}
