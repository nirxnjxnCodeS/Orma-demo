// Manjusha's 1000 English phrases (test/english-phrases.json). Run: npm run test:english-phrases
import { readFileSync } from "node:fs";
import { extract } from "../src/lib/extract.ts";

type P = { id: string; type: string; what: string; said: string; medicines: number; status: string; names: string[]; dose: string; timing: string[]; tests: string[]; next: string; should: string };
const phrases: P[] = JSON.parse(readFileSync(new URL("../test/english-phrases.json", import.meta.url), "utf8"));
// Speech-recognition slips Orma repairs on purpose ("tablet's", "tab let", "green table") and
// plurals (rows are named in the singular) count as the same name.
const norm = (s: string) =>
  s.toLowerCase().replace(/^(the|a|an|my) /, "").replace(/[.,]/g, "").replace(/'s\b/g, "").replace(/\btab let\b/g, "tablet").replace(/\btable\b/g, "tablet").replace(/(tablet|pill|capsule)s\b/g, "$1").trim();
const verbose = process.argv.includes("--all");
const byType = new Map<string, { pass: number; fail: number }>();
const reasons = new Map<string, number>();
const fails: string[] = [];
for (const p of phrases) {
  const r = extract(p.said);
  const meds = r.medicines;
  const problems: string[] = [];
  if (meds.length !== p.medicines) problems.push(`rows ${meds.length}≠${p.medicines}`);
  const want = p.status.toLowerCase();
  const got = meds.map((m) => m.status);
  if (want === "new" && got.some((s) => s !== "new")) problems.push(`status ${got}≠new`);
  if (want === "stopped" && !got.includes("stopped")) problems.push(`status ${got}≠stopped`);
  if (want === "changed" && !got.includes("changed")) problems.push(`status ${got}≠changed`);
  if (want === "mixed" && new Set(got).size < 2) problems.push(`status ${got}≠mixed`);
  if (p.names.length && meds.length === p.medicines) {
    p.names.forEach((n, i) => {
      const g = meds[i]?.spokenName ?? "";
      if (norm(g) !== norm(n) && !norm(g).endsWith(norm(n)) && !norm(n).endsWith(norm(g))) problems.push(`name "${g}"≠"${n}"`);
    });
  }
  if (p.tests.length !== r.tests.length) problems.push(`tests ${JSON.stringify(r.tests)}≠${JSON.stringify(p.tests)}`);
  if (Boolean(p.next) !== Boolean(r.nextVisitRaw)) problems.push(`next "${r.nextVisitRaw ?? ""}"≠"${p.next}"`);
  const t = byType.get(p.type) ?? { pass: 0, fail: 0 };
  if (problems.length) {
    t.fail++;
    for (const pr of problems) reasons.set(pr.split(/[ "]/)[0], (reasons.get(pr.split(/[ "]/)[0]) ?? 0) + 1);
    fails.push(`✗ ${p.id} [${p.type}] ${p.said}\n    ${problems.join("; ")} | got ${JSON.stringify(meds.map((m) => [m.spokenName, m.dose, m.frequency, m.status]))}`);
  } else t.pass++;
  byType.set(p.type, t);
}
if (verbose) console.log(fails.join("\n"));
else console.log(fails.slice(0, 40).join("\n"));
console.log("\nBy type:");
for (const [k, v] of byType) console.log(`  ${k}: ${v.pass}/${v.pass + v.fail}`);
console.log("Reasons:", Object.fromEntries(reasons));
const pass = phrases.length - fails.length;
console.log(`\n${pass} passed, ${fails.length} failed of ${phrases.length}`);
