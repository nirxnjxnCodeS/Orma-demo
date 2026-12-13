/**
 * Real phone calls finish on the server; the family's history lives in this
 * browser. Copy over any finished phone call it doesn't have yet.
 */

import { loadCalls, saveCall, type CallLog, clearedAt } from "./history";

export async function syncPhoneCalls(): Promise<void> {
  try {
    const res = await fetch(`/api/phone/calls?since=${clearedAt()}`, { cache: "no-store" });
    if (!res.ok) return;
    const { calls } = (await res.json()) as { calls: CallLog[] };
    const have = new Set(loadCalls().map((c) => c.id));
    for (const call of calls) if (!have.has(call.id)) saveCall(call);
  } catch {
    /* server not reachable: history simply waits for the next sync */
  }
}
