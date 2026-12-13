// English break-test: phrases a mentor or judge would say, their answers, and whole calls. Run: npm run test:english
import { extract } from "../src/lib/extract.ts";
import { slotsFor } from "../src/lib/schedule.ts";
type Exp = { n: string; d?: string | null; f?: string | null; s?: string; slots?: string[] };
const C: Array<[string, Exp[], string?]> = [
  ["White tablet twice a day after food.", [{ n: "white tablet", f: "twice a day" }]],
  ["Take the pink tablet once daily in the morning.", [{ n: "pink tablet", slots: ["morning"] }]],
  ["Two white tablets in the morning and one at night.", [{ n: "white tablet" }]],
  ["Doctor said stop the yellow tablet.", [{ n: "yellow tablet", s: "stopped" }]],
  ["Continue the BP tablet as before.", [{ n: "bp tablet", s: "continued" }]],
  ["Reduce the sugar tablet to half.", [{ n: "sugar tablet", s: "changed" }]],
  ["Metformin 500 twice a day.", [{ n: "metformin 500", f: "twice a day" }]],
  ["Dolo 650 only when there is fever.", [{ n: "dolo 650" }]],
  ["Paracetamol 650 mg three times a day for five days.", [{ n: "paracetamol 650 mg" }]],
  ["Amlodipine 5 mg once a day.", [{ n: "amlodipine 5 mg" }]],
  ["Blue tablet at bedtime.", [{ n: "blue tablet", slots: ["night"] }]],
  ["One red capsule after breakfast.", [{ n: "red capsule", d: "one" }]],
  ["Cough syrup two spoons three times a day.", [{ n: "cough syrup" }]],
  ["Insulin 10 units before dinner.", [{ n: "insulin" }]],
  ["Eye drops twice a day.", [{ n: "eye drops" }]],
  ["White tablet and pink tablet, both twice a day.", [{ n: "white tablet" }, { n: "pink tablet" }]],
  ["He gave me three tablets. White one in the morning, pink one at night, yellow one after lunch.", [{ n: "white one" }, { n: "pink one" }, { n: "yellow one" }]],
  ["Keep taking all my old tablets and add a green tablet once a day.", [{ n: "green tablet" }]],
  ["Continue all the current medicines. New one is a small white tablet at night.", [{ n: "small white tablet" }]],
  ["Same tablets as last time, nothing new.", []],
  ["Stop the pink tablet and start an orange tablet twice a day.", [{ n: "pink tablet", s: "stopped" }, { n: "orange tablet", s: "new" }]],
  ["Don't stop the white tablet.", [{ n: "white tablet", s: "continued" }]],
  ["The white tablet, no change.", [{ n: "white tablet", s: "continued" }]],
  ["Increase the BP tablet to two times a day.", [{ n: "bp tablet", s: "changed" }]],
  ["Vitamin D tablet once a week.", [{ n: "vitamin d tablet" }]],
  ["Pain tablet if needed.", [{ n: "pain tablet" }]],
  ["Thyroid tablet empty stomach in the morning.", [{ n: "thyroid tablet", slots: ["morning"] }]],
  ["Take Crocin twice a day.", [{ n: "crocin" }]],
  ["The doctor gave Pan 40 before breakfast.", [{ n: "pan 40" }]],
  ["Ecosprin 75 after lunch.", [{ n: "ecosprin 75" }]],
  ["Uh so the doctor said um white tablet two times.", [{ n: "white tablet", f: "two times" }]],
  ["white tablet 1-0-1", [{ n: "white tablet" }]],
  ["pink tablet BD after food", [{ n: "pink tablet" }]],
  ["Yellow tablet morning, afternoon and night.", [{ n: "yellow tablet", slots: ["morning", "afternoon", "night"] }]],
  ["Half a white tablet at night.", [{ n: "white tablet", d: "half" }]],
  ["The new white tablet, one at night.", [{ n: "white tablet" }]],
  ["Antibiotic three times a day for 5 days.", [{ n: "antibiotic" }]],
  ["Gas tablet before food twice a day.", [{ n: "gas tablet" }]],
  ["Blood test next week and come back next month.", []],
  ["My son is coming next month.", []],
  ["The white tablet I have to take two times, morning and night.", [{ n: "white tablet", slots: ["morning", "night"] }]],
  ["Two tablets of the white one in the morning.", [{ n: "white one" }]],
  ["Doctor told me to take a white tablet after breakfast and a pink tablet after dinner.", [{ n: "white tablet" }, { n: "pink tablet" }]],
  ["I have to take the yellow tablet daily.", [{ n: "yellow tablet", f: "daily" }]],
  ["Big white tablet morning, small white tablet night.", [{ n: "big white tablet" }, { n: "small white tablet" }]],
  ["He stopped the red tablet.", [{ n: "red tablet", s: "stopped" }]],
  ["No more pink tablet.", [{ n: "pink tablet", s: "stopped" }]],
  ["Pink tablet is stopped, white tablet continues.", [{ n: "pink tablet", s: "stopped" }, { n: "white tablet", s: "continued" }]],
  ["Take Telma 40 once in the morning.", [{ n: "telma 40", slots: ["morning"] }]],
  ["Take Shelcal once a day after lunch.", [{ n: "shelcal" }]],
  ["Start Augmentin 625 twice daily for 5 days.", [{ n: "augmentin 625" }]],
  ["Glycomet 500 before breakfast and dinner.", [{ n: "glycomet 500" }]],
  ["The sugar tablet before food.", [{ n: "sugar tablet" }]],
  ["Calcium tablet once a day.", [{ n: "calcium tablet" }]],
  ["White tablet. Twice a day. After food.", [{ n: "white tablet" }]],
  ["I need to take the white pills twice a day.", [{ n: "white pill", f: "twice a day" }]],
  ["The doctor said I have chest pain, so take the white tablet.", [{ n: "white tablet" }]],
  ["Come back after two weeks with a sugar test.", []],
  ["Thank you doctor.", []],
  ["Nothing else.", []],
];
let fail = 0;
for (const [said, exp] of C) {
  const r = extract(said);
  const got = r.medicines.map((m) => ({ n: m.spokenName.toLowerCase(), d: m.dose, f: m.frequency, s: m.status, slots: slotsFor(m) }));
  const problems: string[] = [];
  if (got.length !== exp.length) problems.push(`rows ${got.length}≠${exp.length}`);
  exp.forEach((e, i) => {
    const g = got[i]; if (!g) return;
    if (g.n !== e.n) problems.push(`name "${g.n}"≠"${e.n}"`);
    if (e.d !== undefined && g.d !== e.d) problems.push(`dose ${g.d}≠${e.d}`);
    if (e.f !== undefined && g.f !== e.f) problems.push(`freq ${g.f}≠${e.f}`);
    if (e.s && g.s !== e.s) problems.push(`status ${g.s}≠${e.s}`);
    if (e.slots && JSON.stringify(g.slots) !== JSON.stringify(e.slots)) problems.push(`slots ${JSON.stringify(g.slots)}≠${JSON.stringify(e.slots)}`);
  });
  if (problems.length) { fail++; console.log("✗", said, "|", problems.join("; "), "| got", JSON.stringify(got.map((g) => [g.n, g.d, g.f, g.s]))); }
}
console.log(`phrases: ${C.length - fail}/${C.length} pass`);
let bad = fail;
import { readAnswer, readFood, saysNothingMore } from "../src/lib/conversation.ts";
import { isRepeatRequest } from "../src/lib/malayalam.ts";
const A: Array<[string, string, string | null]> = [
  ["twice", "frequency", null], ["two times", "frequency", null], ["2 times a day", "frequency", null], ["Twice a day.", "frequency", null],
  ["morning and night", "frequency", null], ["once at night", "frequency", null], ["yes, twice", "frequency", null],
  ["I think two times a day", "frequency", null], ["three times", "frequency", null], ["once", "frequency", null],
  ["two times, sorry, three times", "frequency", "three times"], ["no, it's three times", "frequency", "three times"],
  ["same as before", "continued", null], ["stop it", "stopped", null], ["I don't know", "unclear", null], ["not sure", "unclear", null],
["one tablet", "count", null], ["only at night", "frequency", null], ["every morning", "frequency", null],
  ["next Monday", "date", null], ["after two weeks", "date", null], ["next month", "date", null], ["in 10 days", "date", null],
];
let f = 0;
for (const [a, kind, val] of A) { const r = readAnswer(a); const ok = r.kind === kind && (val === null || r.value === val); if (!ok) { f++; console.log("✗", a, "→", JSON.stringify(r), "want", kind, val ?? ""); } }
const F: Array<[string, string | null]> = [["after food", "after"], ["before food", "before"], ["after eating", "after"], ["before breakfast", "before"], ["after lunch", "after"], ["empty stomach", "before"], ["with food", "after"], ["I don't know", null], ["not before, after food", "after"], ["after dinner", "after"], ["before meals", "before"], ["after", "after"], ["before", "before"]];
for (const [a, k] of F) { const r = readFood(a); if (r !== k) { f++; console.log("✗ food", a, "→", r, "want", k); } }
for (const [a, k] of [["no", true], ["nothing else", true], ["that's all", true], ["no that's it", true], ["yes, a pink tablet twice a day", false], ["also a pink tablet", false]] as const) { if (saysNothingMore(a) !== k) { f++; console.log("✗ nothing-more", a); } }
for (const a of ["what?", "sorry?", "can you repeat", "say that again", "pardon", "I didn't understand"]) if (!isRepeatRequest(a)) { f++; console.log("✗ repeat", a); }
console.log(f ? `answers: ${f} fail` : "answers: all pass");
bad += f;
for (const [a, v] of [["once, not twice", "once"], ["not twice, once", "once"], ["twice, no, once", "once"]] as const) { const r = readAnswer(a); if (r.value !== v) { bad++; console.log("✗", a, JSON.stringify(r)); } }
// Whole calls, the way a judge plays it.
import { runVisitFlow } from "../src/lib/flows.ts";
async function call(first: string, answer: (q: string) => string) {
  const said: string[] = []; let n = 0; let last = "";
  const io: any = { mode: "demo", amplitude: () => 0, stop() {}, say: async (l: any) => { last = l.en ?? l.ml; said.push(last); }, listen: async () => (++n === 1 ? first : n > 30 ? "" : answer(last)) };
  const record = await runVisitFlow(io, {}, undefined);
  return { said, record };
}
const generic = (q: string) => /how many times/i.test(q) ? "twice a day" : /before food or after/i.test(q) ? "after food" : /come next/i.test(q) ? "next month" : /else/i.test(q) ? "no, that's all" : /right\?/.test(q) ? "yes" : "yes";
const expectCall = (name: string, ok: boolean, detail = "") => { if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : detail); };
{
  const { said, record } = await call("White tablet twice a day after food. Pink tablet once at night after food. Blue tablet once in the morning before food.", generic);
  expectCall("three stated tablets: a yes each, nothing asked twice, call completes", record.medicines.every((m: any) => m.confirmation === "confirmed") && !said.some((l) => /how many times/i.test(l)) && said.some((l) => /next visit/i.test(l)), said.join(" | "));
}
{
  let k = 0;
  const { record } = await call("White tablet twice a day after food.", (q) => (++k === 1 ? "no" : /how many/i.test(q) ? "three times" : generic(q)));
  expectCall("'no' to the check asks openly and keeps the new answer", record.medicines[0]?.frequency === "three times", JSON.stringify(record.medicines[0]));
}
{
  let k = 0;
  const { record } = await call("Continue the yellow tablet and add a blue tablet once a day.", (q) => (/yellow/i.test(q) && ++k === 1 ? "It's not the yellow tablet, it's the white tablet." : generic(q)));
  expectCall("rename mid-call", record.medicines[0]?.spokenName === "white tablet", JSON.stringify(record.medicines.map((m: any) => m.spokenName)));
}
{
  const { record } = await call("Take Telma 40 once in the morning.", (q) => (/before food/i.test(q) ? "before food, sorry, after food" : generic(q)));
  expectCall("brand name + food correction", record.medicines[0]?.spokenName === "telma 40" && record.medicines[0]?.foodKind === "after", JSON.stringify(record.medicines[0]));
}
console.log(bad ? `${bad} FAILED` : "All English checks pass.");
if (bad) process.exit(1);
