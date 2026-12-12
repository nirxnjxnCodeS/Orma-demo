/**
 * What changed between two visits, compared by her own words for each
 * medicine. Nothing is resolved or inferred: a medicine is "the same" only if
 * she named it the same way and the amount and food timing match.
 */

import { normalizeMl } from "./malayalam";
import type { Medicine, VisitRecord } from "./types";

export type Change =
  | { kind: "new"; medicine: Medicine }
  | { kind: "stopped"; medicine: Medicine; before: string | null }
  | { kind: "changed"; medicine: Medicine; before: string | null; after: string | null }
  | { kind: "same"; medicine: Medicine }
  /** Taken last time, not mentioned this time — worth asking about. */
  | { kind: "unmentioned"; medicine: Medicine };

const key = (m: Medicine) => normalizeMl(m.spokenName).replace(/\s+/g, " ").trim();

/**
 * Keys that tell same-name tablets apart by order: two "വെള്ള ഗുളിക" are
 * "വെള്ള ഗുളിക#1" and "വെള്ള ഗുളിക#2", matched first with first, second with second.
 */
export function keyed(meds: Medicine[]): Array<[string, Medicine]> {
  const seen = new Map<string, number>();
  return meds.map((m) => {
    const k = key(m);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return [`${k}#${n}`, m];
  });
}

/** "പകുതി · ഒരു നേരം" — the amount as she said it. */
export function amountOf(m: Medicine): string | null {
  return [m.dose, m.frequency, m.duration].filter(Boolean).join(" · ") || null;
}

export function compareVisits(previous: VisitRecord, latest: VisitRecord): Change[] {
  const before = new Map(keyed(previous.medicines));
  const seen = new Set<string>();
  const changes: Change[] = [];

  for (const [k, m] of keyed(latest.medicines)) {
    seen.add(k);
    const old = before.get(k);

    if (m.status === "stopped") {
      // Already stopped last time: nothing new to say.
      if (old?.status === "stopped") continue;
      changes.push({ kind: "stopped", medicine: m, before: old ? amountOf(old) : null });
      continue;
    }
    if (!old || old.status === "stopped") {
      changes.push({ kind: "new", medicine: m });
      continue;
    }
    const a = amountOf(old);
    const b = amountOf(m);
    const foodChanged = old.foodKind && m.foodKind && old.foodKind !== m.foodKind;
    if ((a && b && normalizeMl(a) !== normalizeMl(b)) || foodChanged) {
      changes.push({ kind: "changed", medicine: m, before: a, after: b });
    } else {
      changes.push({ kind: "same", medicine: m });
    }
  }

  for (const [k, m] of before) {
    if (!seen.has(k) && m.status !== "stopped") changes.push({ kind: "unmentioned", medicine: m });
  }

  const order = { new: 0, changed: 1, stopped: 2, unmentioned: 3, same: 4 } as const;
  return changes.sort((x, y) => order[x.kind] - order[y.kind]);
}

/**
 * A new visit starts from what she said; tablets from the last visit she
 * didn't mention are added at the end, still as before, and Orma asks about
 * each one: "stopped, or same as before?". Nothing silently drops off the
 * list, and nothing silently stays on it.
 */
export function carryForward(draft: VisitRecord, previous: VisitRecord | null | undefined): VisitRecord {
  if (!previous || previous.medicines.length === 0) return draft;
  const mentioned = new Set(keyed(draft.medicines).map(([k]) => k));
  let next = draft.medicines.reduce((n, m) => Math.max(n, Number(m.id.replace(/\D/g, "")) || 0), 0);
  const carried: Medicine[] = [];
  for (const [k, m] of keyed(previous.medicines)) {
    if (m.status === "stopped" || mentioned.has(k)) continue;
    next += 1;
    carried.push({
      ...m,
      id: `m${next}`,
      status: "continued",
      confirmation: "unconfirmed",
      reasks: 0,
      ambiguity: "stop_or_continue",
      collidesWith: undefined,
      fromLastVisit: true,
      doseOutcome: undefined,
    });
  }
  return carried.length ? { ...draft, medicines: [...draft.medicines, ...carried] } : draft;
}
