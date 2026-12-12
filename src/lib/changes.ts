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

/** "പകുതി · ഒരു നേരം" — the amount as she said it. */
export function amountOf(m: Medicine): string | null {
  return [m.dose, m.frequency, m.duration].filter(Boolean).join(" · ") || null;
}

export function compareVisits(previous: VisitRecord, latest: VisitRecord): Change[] {
  const before = new Map(previous.medicines.map((m) => [key(m), m]));
  const seen = new Set<string>();
  const changes: Change[] = [];

  for (const m of latest.medicines) {
    const k = key(m);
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
