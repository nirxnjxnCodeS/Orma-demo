// Daily check-in: what Orma asks, what it keeps, when the family is told. Run: npm run test:checkin
import { runCheckinFlow } from "../src/lib/flows.ts";
import { doctorNote, sampleWeek, checkinSymptoms } from "../src/lib/checkin.ts";
import { extract } from "../src/lib/extract.ts";
let bad = 0;
const ok = (name: string, cond: boolean, detail = "") => { if (!cond) bad++; console.log(cond ? "✓" : "✗", name, cond ? "" : detail); };
async function call(answers: string[]) {
  const said: string[] = []; let i = 0;
  const io: any = { mode: "demo", amplitude: () => 0, stop() {}, say: async (l: any) => { said.push(l.en); }, listen: async () => answers[i++] ?? "" };
  return { c: await runCheckinFlow(io), said };
}
{ const { c, said } = await call(["I'm fine, thank you", "no, nothing"]); ok("fine: one gentle follow-up, the family question, no alert", c.fine && !c.urgent && said.length === 4 && said[2].includes("tell your family"), said.join(" | ")); }
{ const { c, said } = await call(["I've been feeling a bit dizzy since yesterday", "a little worse"]); ok("dizzy: skips 'since when' (she said it), asks trend, notes for doctor", c.symptoms.join() === "dizziness" && c.trend === "worse" && c.level === "note" && !said.some((s) => /since when/i.test(s)) && said.some((s) => /doctor hears/.test(s)), JSON.stringify(c)); }
{ const { c, said } = await call(["I have some chest pain", "since this morning", "worse"]); ok("chest pain: family told, 108 advised", c.urgent && said.some((s) => /108/.test(s)), JSON.stringify(c)); }
{ const { c } = await call(["No pain, just tired", "for two days", "same"]); ok("'no pain' is not pain", c.symptoms.join() === "tiredness", JSON.stringify(c)); }
{ const { c } = await call(["തലകറക്കം ഉണ്ട്", "ഇന്നലെ മുതൽ", "കൂടുതലാണ്"]); ok("Malayalam: dizziness, since, worse", c.symptoms.join() === "dizziness" && c.since === "ഇന്നലെ മുതൽ" && c.trend === "worse", JSON.stringify(c)); }
{ const { c } = await call(["നെഞ്ചുവേദന ഉണ്ട്", "ഇന്ന് രാവിലെ", "കൂടുതലാണ്"]); ok("Malayalam chest pain is urgent", c.urgent, JSON.stringify(c)); }
{ const { c, said } = await call(["I am not feeling that great. I had some breathing issues at 11 to 12 in the morning, but it got calmed down after a while. Then I had a slight pain in my left arm.", "Only today it came."]); ok("live demo 13 Dec: breathing issues + left arm pain are urgent", c.symptoms.includes("breathlessness") && c.symptoms.includes("left arm pain") && c.urgent && said.some((s) => /108/.test(s)) && c.summary === "Feeling unwell. Breathlessness, 11 to 12 in the morning, settled on its own. Mild left arm pain. New today.", JSON.stringify(c)); }
ok("Malayalam left arm pain", checkinSymptoms("ഇടത് കൈ വേദനയുണ്ട്").join() === "left arm pain", checkinSymptoms("ഇടത് കൈ വേദനയുണ്ട്").join());
ok("'തലവേദന ഇല്ല' is not a headache", checkinSymptoms("തലവേദന ഇല്ല, ക്ഷീണം ഉണ്ട്").join() === "tiredness");
const rec = extract("വെള്ള ഗുളിക രണ്ടു നേരം. പിങ്ക് ഗുളിക നിർത്തി.");
const visit: any = { id: "v", kind: "visit", startedAt: Date.now() - 6 * 86400000, endedAt: 0, lines: [], record: rec, familyNotified: false, mode: "demo", endedEarly: false };
const note = doctorNote([visit, ...sampleWeek(Date.now(), rec)]);
ok("doctor note: repeated dizziness counted with dates", note.patterns.some((p) => /^Dizziness reported on 3 days/.test(p)), note.patterns.join(" / "));
ok("doctor note: missed dose counted", note.missedDoses === 1);
ok("doctor note: never names a cause", !note.patterns.some((p) => /because|caused|due to|side effect|diagnos/i.test(p)));
console.log(bad ? `${bad} FAILED` : "All check-in checks pass.");
if (bad) process.exit(1);
