"use client";

import { MAX_REASKS } from "@/lib/conversation";
import type { Medicine } from "@/lib/types";
import { reminderSummary } from "@/lib/schedule";
import { Icon, type IconName } from "./Icon";
import { En } from "./Said";

/**
 * One medicine: English first, the patient's own Malayalam words underneath,
 * one status chip and one confirmation line.
 *
 * The card arrives with a short rise as Orma writes it down; the card being
 * asked about pulses; the confirm check pops in. Each motion marks something
 * that actually happened on the call.
 */

const STATUS: Record<Medicine["status"], { label: string; icon: IconName; cls: string }> = {
  new: { label: "New", icon: "plus", cls: "bg-blue-50 text-st-new ring-blue-200" },
  continued: { label: "Same as before", icon: "equal", cls: "bg-stone-100 text-st-same ring-stone-300" },
  changed: { label: "Changed", icon: "arrowRight", cls: "bg-amber-50 text-st-changed ring-amber-200" },
  stopped: { label: "Stopped", icon: "x", cls: "bg-red-50 text-st-stopped ring-red-200" },
};

type Check = "waiting" | "asking" | "confirmed" | "unclear";

function check(m: Medicine): Check {
  if (m.confirmation === "confirmed") return "confirmed";
  if (m.confirmation === "asking") return "asking";
  return m.reasks >= MAX_REASKS ? "unclear" : "waiting";
}

export function MedicineCard({
  m,
  showCheck = true,
  asking = false,
  index = 0,
}: {
  m: Medicine;
  showCheck?: boolean;
  /** Orma is asking about this row right now (either question). */
  asking?: boolean;
  /** Position in the list, for the staggered arrival. */
  index?: number;
}) {
  const s = STATUS[m.status];
  const c: Check = asking ? "asking" : check(m);
  const stopped = m.status === "stopped";
  const detail = [m.dose, m.frequency].filter(Boolean).join(" · ");
  const reminders = !stopped ? reminderSummary(m) : null;

  return (
    <li
      style={{ animationDelay: `${index * 90}ms` }}
      className={`animate-card-in rounded-2xl border bg-white p-4 transition-[border-color,box-shadow] duration-300 ${
        c === "asking"
          ? "animate-asking border-open-edge"
          : c === "unclear"
            ? "border-dashed border-open-edge"
            : "border-rule shadow-[0_1px_2px_rgb(27_26_23/0.04)]"
      } ${stopped ? "bg-stone-50" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`text-[1.3rem] font-bold leading-tight tracking-[-0.01em] ${
              stopped ? "text-ink-2 line-through decoration-2" : "text-ink"
            }`}
          >
            <En text={m.spokenName} />
          </p>
          <p className="mt-1 text-[0.92rem] text-ink-2">
            Their words: <span lang="ml" className="text-ink">{m.spokenName}</span>
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[0.82rem] font-bold ring-1 ${s.cls}`}
        >
          <Icon name={s.icon} size={14} strokeWidth={2.5} />
          {s.label}
        </span>
      </div>

      {(detail || reminders || m.foodKind || (m.foodReasks ?? 0) >= 2) && !stopped && (
        <dl className="mt-3 space-y-1.5 border-t border-rule/70 pt-3 text-[1.02rem]">
          {detail && (
            <Row icon="pill">
              {m.status === "changed" && m.previousDose && (
                <span className="text-ink-2 line-through">
                  <En text={m.previousDose} />{" "}
                </span>
              )}
              <span className="font-bold text-ink">
                <En text={detail} />
              </span>
            </Row>
          )}

          {(m.foodKind || (m.foodReasks ?? 0) >= 2) && (
            <Row icon="utensils">
              {m.foodKind ? (
                <span className="text-ink">
                  {m.foodKind === "before" ? "Before food" : "After food"}
                  {m.food && (
                    <span lang="ml" className="ml-2 text-[0.88rem] text-ink-2">
                      {m.food}
                    </span>
                  )}
                </span>
              ) : (
                <span className="font-bold text-open-fg">Before or after food isn&apos;t clear</span>
              )}
            </Row>
          )}

          {reminders && (
            <Row icon="alarm" tone="text-st-new">
              <span className="text-st-new">Reminder calls · {reminders}</span>
            </Row>
          )}
        </dl>
      )}

      {m.doseOutcome && (
        <p
          className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.88rem] font-bold ${
            m.doseOutcome === "taken" ? "bg-green-50 text-ok" : "bg-red-50 text-st-stopped"
          }`}
        >
          <Icon name={m.doseOutcome === "taken" ? "check" : "x"} size={14} strokeWidth={2.5} />
          Last reminder: {m.doseOutcome === "taken" ? "taken" : "missed"}
        </p>
      )}

      {showCheck && <CheckLine c={c} />}
    </li>
  );
}

function Row({
  icon,
  tone = "text-ink-2",
  children,
}: {
  icon: IconName;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon name={icon} size={17} className={`mt-[3px] ${tone}`} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function CheckLine({ c }: { c: Check }) {
  if (c === "confirmed") {
    return (
      <p className="mt-3 flex items-center gap-2 text-[0.95rem] font-bold text-ok">
        <span className="animate-pop inline-flex">
          <Icon name="checkCircle" size={18} strokeWidth={2.25} />
        </span>
        Confirmed on the call
      </p>
    );
  }
  if (c === "asking") {
    return (
      <p className="mt-3 flex items-center gap-2 text-[0.95rem] font-bold text-open-fg">
        <span className="relative inline-flex size-2.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-open-edge opacity-60 motion-reduce:hidden" />
          <span className="relative inline-flex size-2.5 rounded-full bg-open-edge" />
        </span>
        Orma is asking about this now
      </p>
    );
  }
  if (c === "unclear") {
    return (
      <p className="mt-3 flex items-center gap-2 text-[0.95rem] font-bold text-open-fg">
        <Icon name="alert" size={17} />
        Still unclear after two tries — worth checking
      </p>
    );
  }
  return (
    <p className="mt-3 flex items-center gap-2 text-[0.95rem] text-ink-2">
      <Icon name="circleDashed" size={17} />
      Not asked about yet
    </p>
  );
}
