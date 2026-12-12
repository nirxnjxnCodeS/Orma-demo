/**
 * Real phrases from Kerala speakers (test/phrases.json), run through Orma's
 * Malayalam reader. Each must give the right number of medicines, statuses,
 * the two-tablets-or-two-times question, tests and next visit.
 *
 *   npm run test:phrases
 *
 * Rows marked "known" are gaps we have named and not fixed yet: they are
 * reported, and they don't fail the run. Anything else that fails does.
 */

import { readFileSync } from "node:fs";
import { extract } from "../src/lib/extract";

type Phrase = {
  id: string;
  what: string;
  said: string;
  medicines: number;
  /** New / Continued / Changed / Stopped for every row, or Mixed / None (not checked). */
  status: string;
  asksTwoOrTimes: boolean;
  sameNameClash: boolean;
  tests: number;
  nextVisit: boolean;
  known?: string | null;
};

const { phrases } = JSON.parse(readFileSync(new URL("../test/phrases.json", import.meta.url), "utf8")) as {
  phrases: Phrase[];
};

let passed = 0;
let failed = 0;
const gaps: string[] = [];

for (const p of phrases) {
  const r = extract(p.said);
  const problems: string[] = [];
  if (r.medicines.length !== p.medicines) problems.push(`${r.medicines.length} medicines, want ${p.medicines}`);
  const want = p.status.toLowerCase();
  if (["new", "continued", "changed", "stopped"].includes(want) && r.medicines.some((m) => m.status !== want)) {
    problems.push(`status ${r.medicines.map((m) => m.status).join(",")}, want ${want}`);
  }
  const asks = r.medicines.some((m) => m.ambiguity === "count_or_frequency");
  if (asks !== p.asksTwoOrTimes) problems.push(asks ? "asks two-or-times when it shouldn't" : "doesn't ask two-or-times");
  const clash = r.medicines.some((m) => m.ambiguity === "name_collision");
  if (clash !== p.sameNameClash) problems.push(clash ? "flags a name clash it shouldn't" : "misses the name clash");
  if (r.tests.length !== p.tests) problems.push(`${r.tests.length} tests, want ${p.tests}`);
  if (Boolean(r.nextVisitRaw) !== p.nextVisit) problems.push(p.nextVisit ? "misses the next visit" : "finds a next visit that isn't there");

  if (problems.length === 0) {
    passed += 1;
    console.log(`✓ ${p.id} ${p.what}`);
  } else if (p.known) {
    gaps.push(`  ${p.id} ${p.known}`);
    console.log(`~ ${p.id} ${p.what} (known gap)`);
  } else {
    failed += 1;
    console.log(`✗ ${p.id} ${p.what}: ${problems.join("; ")}`);
  }
}

console.log(`\n${passed} passed, ${failed} failed, ${gaps.length} known gaps of ${phrases.length}`);
if (gaps.length) console.log(`Known gaps:\n${gaps.join("\n")}`);
process.exit(failed > 0 ? 1 : 0);
