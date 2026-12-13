// Manjusha's test sheet for the four voice changes (test/four-changes.json, ~4000 phrases).
// Run: npm run test:four  (add --all to list every gap)
import { readFileSync } from "node:fs";
import { answer, intentOf, LINES, type AskContext } from "../src/lib/ask.ts";
import { readFamilyMessage } from "../src/lib/family.ts";
import { familyAnswer, familyIntent } from "../src/lib/familyAsk.ts";
import { isRepeatRequest, isNoise } from "../src/lib/malayalam.ts";
import { tookIt } from "../src/lib/englishInput.ts";
import { extract } from "../src/lib/extract.ts";
import { sampleWeek } from "../src/lib/checkin.ts";
import { emptyRecord, type VisitRecord } from "../src/lib/types.ts";

type Row = { id: string; case: number; caseName: string; means: string; phrase: string; lang: string; variation: string; setup: string; should: string };
const data: Record<string, Row[]> = JSON.parse(readFileSync(new URL("../test/four-changes.json", import.meta.url), "utf8"));
// "(silence)", "(only spaces: '   ')" in the sheet stand for an empty reply.
for (const rows of Object.values(data)) for (const r of rows) if (/^\(.*\)$/.test(r.phrase.trim())) r.phrase = "";
const all = process.argv.includes("--all");
const settle = (r: VisitRecord): VisitRecord => ({ ...r, medicines: r.medicines.map((m) => ({ ...m, confirmation: "confirmed" as const })) });
const STD = settle(extract("White tablet in the morning after food. Pink tablet at night before food. Stop the yellow tablet. Dolo 650 when there is fever. Sugar test and come back next month."));

function hourOf(setup: string): number {
  const m = setup.match(/(\d{1,2})\s*(am|pm)/i);
  if (!m) return 9;
  return (Number(m[1]) % 12) + (m[2].toLowerCase() === "pm" ? 12 : 0);
}
function ctxFor(r: Row): AskContext {
  const h = hourOf(r.setup ?? "");
  const now = new Date(2026, 11, 13, h, 0);
  const noVisit = r.case === 14 || /no visit/i.test(r.setup ?? "");
  const doses = /dose call today|took|taken today/i.test(r.setup ?? "") && !/no dose/i.test(r.setup ?? "") ? [{ at: new Date(2026, 11, 13, 10).getTime(), name: "white tablet", outcome: "taken" as const }] : [];
  return { record: noVisit ? emptyRecord : STD, doses, now };
}

const results: Record<string, { pass: number; fail: number; byCase: Map<number, { pass: number; fail: number; name: string }>; fails: string[] }> = {};
const check = (tab: string, r: Row, ok: boolean, got: string) => {
  const t = (results[tab] ??= { pass: 0, fail: 0, byCase: new Map(), fails: [] });
  const c = t.byCase.get(r.case) ?? { pass: 0, fail: 0, name: r.caseName };
  if (ok) { t.pass++; c.pass++; } else { t.fail++; c.fail++; t.fails.push(`✗ ${r.id} [${r.case} ${r.caseName}] "${r.phrase}" → ${got}`); }
  t.byCase.set(r.case, c);
};

// 1 Ask Orma
for (const r of data["1 Ask Orma"]) {
  const c = ctxFor(r);
  const a = answer(r.phrase, c);
  const i = intentOf(r.phrase, c.record.medicines);
  const want: Record<number, (x: typeof a) => boolean> = {
    1: (x) => x.intent === "whichNow", 2: (x) => x.intent === "whichNow", 3: (x) => x.intent === "didTake", 4: (x) => x.intent === "didTake",
    5: (x) => x.intent === "nextVisit" || x.intent === "tests", 6: (x) => x.intent === "changed", 7: (x) => x.intent === "list", 8: (x) => x.intent === "about",
    9: (x) => x.intent === "medical" && x.en === LINES.medical.en, 10: (x) => x.intent === "medical" && x.en === LINES.noted.en, 11: (x) => x.intent === "urgent",
    12: () => i === "repeat", 13: () => i === "help", 14: (x) => x.en === LINES.noRecord.en || ["urgent", "medical", "done", "repeat"].includes(x.intent),
    15: () => i === "done", 16: (x) => x.intent !== "urgent",
  };
  check("Ask Orma", r, (want[r.case] ?? (() => true))(a), `${i}: ${a.en.slice(0, 70)}`);
}
// 2 Message to family
for (const r of data["2 Message to family"]) {
  if (r.case === 6) continue; // whole-call case, covered by npm run test:voice
  const m = readFamilyMessage(r.phrase);
  const ok =
    r.case === 1 || r.case === 5 ? m.kind === "message" :
    r.case === 2 || r.case === 7 ? m.kind === "none" :
    r.case === 3 ? m.kind === "repeat" :
    r.case === 4 ? m.kind === "message" && m.urgent : true;
  check("Message to family", r, ok, JSON.stringify(m));
}
// 3 Family asks
const patient: any = { name: "Saraswathi", age: "72", place: "Thrissur", callsThem: "Amma", viewer: "Daughter", phone: "" };
const FAM: Record<number, string> = { 1: "howIs", 2: "tablets", 3: "missed", 4: "list", 5: "nextVisit", 6: "changed", 7: "message", 8: "questions", 9: "warning", 10: "lastCall", 11: "medical", 13: "help" };
for (const r of data["3 Family asks"]) {
  if (r.case === 14) {
    const out = familyAnswer(r.phrase, sampleWeek(Date.now(), STD), patient);
    check("Family asks", r, !/dizz|chest|tired/i.test(out.text), out.text.slice(0, 70));
    continue;
  }
  const got = familyIntent(r.phrase);
  const want = r.case === 12 ? ((r.means.match(/\((\w+)\)/)?.[1] ?? "help") as ReturnType<typeof familyIntent>) : FAM[r.case];
  check("Family asks", r, got === want, `${got} (want ${want})`);
}
// 4 Gentler voice
for (const r of data["4 Gentler voice"]) {
  let ok = true, got = "";
  if ([1, 3, 4, 8].includes(r.case) || (r.case === 6 && /repeat/i.test(r.should))) { ok = isRepeatRequest(r.phrase); got = `repeat=${ok}`; }
  else if (r.case === 6) { ok = tookIt(r.phrase); got = `taken=${ok}`; }
  else if (r.case === 5) { ok = !tookIt(r.phrase); got = `taken=${!ok}`; }
  else if (r.case === 9) { ok = !isRepeatRequest(r.phrase); got = `repeat=${!ok}`; }
  else if (r.case === 10) { ok = isNoise(r.phrase); got = `noise=${ok}`; }
  else continue;
  check("Gentler voice", r, ok, got);
}

let bad = 0;
for (const [tab, t] of Object.entries(results)) {
  console.log(`\n== ${tab}: ${t.pass}/${t.pass + t.fail}`);
  for (const [n, c] of [...t.byCase.entries()].sort((a, b) => a[0] - b[0])) if (c.fail) console.log(`   case ${n} ${c.name}: ${c.pass}/${c.pass + c.fail}`);
  console.log((all ? t.fails : t.fails.slice(0, 12)).join("\n"));
  bad += t.fail;
}
console.log(bad ? `\n${bad} gaps` : "\nAll four-change phrases pass.");
if (bad) process.exit(1);
