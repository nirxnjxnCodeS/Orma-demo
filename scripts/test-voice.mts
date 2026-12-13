// Voice features: her message to the family, the family asking by voice, and the gentler voice.
// Run: npm run test:voice
import { gentle, nextQuestion, questionFor, foodQuestion } from "../src/lib/conversation.ts";
import { readFamilyMessage } from "../src/lib/family.ts";
import { familyAnswer, familyIntent } from "../src/lib/familyAsk.ts";
import { runAskFlow, runCheckinFlow, runDoseFlow, runVisitFlow } from "../src/lib/flows.ts";
import { inLanguage } from "../src/lib/io.ts";
import { buildCheckIn } from "../src/lib/checkin.ts";
import { extract } from "../src/lib/extract.ts";
import type { CallLog, Patient } from "../src/lib/history.ts";
import type { VisitRecord } from "../src/lib/types.ts";

let bad = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  if (!cond) bad++;
  console.log(cond ? "✓" : "✗", name, cond ? "" : `\n    ${detail}`);
};
type Said = { ml?: string; en: string; slow?: boolean };
function io(answers: string[]) {
  const said: Said[] = [];
  let i = 0;
  return { said, io: { mode: "demo", amplitude: () => 0, stop() {}, say: async (l: Said) => { said.push(l); }, listen: async () => answers[i++] ?? "" } as any };
}
const settle = (r: VisitRecord): VisitRecord => ({ ...r, medicines: r.medicines.map((m) => ({ ...m, confirmation: "confirmed" as const })) });

// ═══ 1. Gentler voice ═════════════════════════════════════════════════
const rec = extract("വെള്ള ഗുളിക. പിങ്ക് ഗുളിക രണ്ട്. മഞ്ഞ ഗുളിക നിർത്തി.");
const white = rec.medicines[0];
let g = gentle(questionFor(white), rec);
ok("gentle: how-many-times → name first, 'ദിവസം എത്ര നേരം?', slow", g.slow && g.ml === "വെള്ള ഗുളിക. ദിവസം എത്ര നേരം?" && g.ml.length < questionFor(white).ml.length + 5, JSON.stringify(g));
g = gentle(foodQuestion(white), rec);
ok("gentle: food → 'ഭക്ഷണത്തിന് മുമ്പോ, ശേഷമോ?', slow", g.slow && g.ml === "വെള്ള ഗുളിക. ഭക്ഷണത്തിന് മുമ്പോ, ശേഷമോ?" && g.en === "White tablet. Before food, or after?" || (g.slow && g.ml.startsWith("വെള്ള ഗുളിക.") && g.en.endsWith("Before food, or after?")), JSON.stringify(g));
const pink = rec.medicines[1];
g = gentle(questionFor(pink), rec);
ok("gentle: tablets-or-times keeps both options, shorter, slow", g.slow && g.ml.includes("ഗുളികയാണോ") && g.ml.includes("നേരമാണോ"), JSON.stringify(g));
const yellow = rec.medicines[2];
g = gentle(questionFor(yellow), rec);
ok("gentle: stopped-or-changed keeps both choices (only slower)", g.slow && g.ml === questionFor(yellow).ml, JSON.stringify(g));
g = gentle({ kind: "nextVisit", ml: "x", en: "x" } as any, rec);
ok("gentle: next visit → short and slow", g.slow && g.en === "When do you see the doctor next?", JSON.stringify(g));
const enRec = extract("White tablet twice a day after food.");
g = gentle(questionFor(enRec.medicines[0]), enRec);
ok("gentle: English 'Is that right?' check → '… Right?', slow", g.slow && g.en.endsWith("Right?") && g.en.startsWith("White tablet"), JSON.stringify(g));
ok("gentle lines never contain a dash", ![gentle(questionFor(white), rec), gentle(foodQuestion(white), rec)].some((x) => /[—–]/.test(x.ml + x.en)));

{
  const english = inLanguage({ mode: "demo", say: async (l: Said) => void seen.push(l), listen: async () => "", amplitude: () => 0, stop() {} } as any, "en");
  const seen: Said[] = [];
  await english.say({ ml: "x", en: "Hello", slow: true });
  ok("English call keeps the slow flag", seen[0]?.slow === true && seen[0]?.en === "Hello", JSON.stringify(seen));
}

{ // Visit call: "what?" → the same question again, shorter and slower; doesn't use a try.
  const t = io(["വെള്ള ഗുളിക", "മനസ്സിലായില്ല", "രണ്ടു നേരം", "മനസ്സിലായില്ല", "ഭക്ഷണം കഴിഞ്ഞ്", "അടുത്ത മാസം", "ഇല്ല"]);
  const r = await runVisitFlow(t.io, {});
  const q1 = t.said.findIndex((l) => (l.ml ?? "") === "വെള്ള ഗുളിക ദിവസം എത്ര നേരം കഴിക്കണം?");
  ok("visit: 'മനസ്സിലായില്ല' → times question repeated short and slow", t.said[q1 + 1]?.slow === true && t.said[q1 + 1]?.ml === "വെള്ള ഗുളിക. ദിവസം എത്ര നേരം?", t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.ml}`).join(" | "));
  ok("visit: … and food question too", t.said.some((l) => l.slow && l.ml === "വെള്ള ഗുളിക. ഭക്ഷണത്തിന് മുമ്പോ, ശേഷമോ?"), t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.ml}`).join(" | "));
  ok("visit: the repeats didn't use up her tries (row confirmed)", r.medicines[0]?.confirmation === "confirmed" && r.medicines[0]?.foodKind === "after", JSON.stringify(r.medicines[0]));
}
{ // Visit call: an unclear answer → "didn't catch" slowly, then the short question slowly.
  const t = io(["വെള്ള ഗുളിക", "ഓ", "രണ്ടു നേരം", "ഭക്ഷണം കഴിഞ്ഞ്", "അടുത്ത മാസം", "ഇല്ല"]);
  await runVisitFlow(t.io, {});
  const dc = t.said.findIndex((l) => l.slow && /catch/i.test(l.en));
  const next = t.said[dc + 1];
  ok("visit: unclear answer → slow 'didn't catch' then short slow re-ask", dc !== -1 && Boolean(next?.slow) && (next?.ml ?? "").includes("ദിവസം എത്ര നേരം?"), t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.ml ?? l.en}`).join(" | "));
}
{ // Dose call: second ask is short and slow; "what?" is answered short and slow.
  const r = settle(extract("വെള്ള ഗുളിക രാവിലെ ഭക്ഷണം കഴിഞ്ഞ്."));
  let t = io(["പിന്നെ", "പിന്നെ"]);
  await runDoseFlow(t.io, r);
  ok("dose: second ask → 'വെള്ള ഗുളിക രാവിലെ. കഴിച്ചോ?' slow", t.said.some((l) => l.slow && (l.ml ?? "").endsWith("കഴിച്ചോ?") && (l.ml ?? "").length < 30), t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.ml}`).join(" | "));
  t = io(["എന്താ?", "കഴിച്ചു"]);
  const out = await runDoseFlow(t.io, r);
  ok("dose: 'എന്താ?' → short slow repeat, then 'കഴിച്ചു' counts as taken", t.said.some((l) => l.slow) && out.record.medicines[0].doseOutcome === "taken", JSON.stringify(out.record.medicines[0].doseOutcome));
}
{ // Check-in: silence → slow "didn't catch" + the question again, slowly.
  const t = io(["", "I'm fine", "no", "no"]);
  await runCheckinFlow(t.io);
  ok("check-in: silence → slow 'didn't catch' and the question again slowly", t.said[1]?.slow === true && t.said[2]?.slow === true && /How are you feeling/.test(t.said[2]?.en ?? ""), t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.en}`).join(" | "));
  const t2 = io(["what?", "I'm fine", "no", "no"]);
  await runCheckinFlow(t2.io);
  ok("check-in: 'what?' → the question again, slowly", t2.said[1]?.slow === true && /How are you feeling/.test(t2.said[1]?.en ?? ""), t2.said.map((l) => `${l.slow ? "[slow] " : ""}${l.en}`).join(" | "));
}
{ // Ask Orma: "what?" repeats the last answer slowly.
  const t = io(["Which tablet now?", "sorry?", "no", "no"]);
  await runAskFlow(t.io, { record: settle(extract("White tablet in the morning after food.")), doses: [], now: new Date(2026, 11, 13, 9) });
  const firstAns = t.said.findIndex((l) => /morning tablets/.test(l.en));
  ok("ask: 'sorry?' → the last answer again, slowly", t.said.some((l, i) => i > firstAns && l.slow && /morning tablets/.test(l.en)), t.said.map((l) => `${l.slow ? "[slow] " : ""}${l.en}`).join(" | "));
}

// ═══ 2. Her message to the family ═════════════════════════════════════
const MSG: Array<[string, string, boolean?]> = [
  ["", "none"], ["no", "none"], ["No, nothing", "none"], ["nothing", "none"], ["No thanks", "none"], ["That's all", "none"], ["Okay, no", "none"],
  ["ഇല്ല", "none"], ["ഒന്നുമില്ല", "none"], ["വേണ്ട", "none"], ["ഒന്നും പറയാനില്ല", "none"],
  ["what?", "repeat"], ["മനസ്സിലായില്ല", "repeat"],
  ["Tell my daughter to call me this evening", "message", false],
  ["Tell them I love them", "message", false],
  ["Tell my son I fell in the bathroom", "message", true],
  ["മോളോട് ഇന്ന് വൈകിട്ട് വിളിക്കാൻ പറയണം", "message", false],
  ["മോനോട് പറയണം ഞാൻ വീണു എന്ന്", "message", true],
  ["No, but tell her the tablets are finishing", "message", false],
];
for (const [said, kind, urgent] of MSG) {
  const r = readFamilyMessage(said);
  const good = r.kind === kind && (kind !== "message" || (r.kind === "message" && r.text === said.trim() && r.urgent === urgent));
  ok(`family message "${said}" → ${kind}${urgent ? " (urgent)" : ""}`, good, JSON.stringify(r));
}
{
  const t = io(["I'm fine", "no", "Tell my daughter to call me this evening"]);
  const c = await runCheckinFlow(t.io);
  ok("check-in: message kept word for word; 'I'll pass that on'", c.familyMessage === "Tell my daughter to call me this evening" && t.said.some((l) => /pass that on/.test(l.en)), JSON.stringify(c));
}
{
  const t = io(["I'm fine", "no", "no"]);
  const c = await runCheckinFlow(t.io);
  ok("check-in: 'no' → no message, no 'pass that on'", !c.familyMessage && !t.said.some((l) => /pass that on/.test(l.en)), JSON.stringify(c));
}
{
  const t = io(["I'm fine", "no", "what?", "Tell him to bring my tablets"]);
  const c = await runCheckinFlow(t.io);
  ok("check-in: 'what?' at the family question → asked again slowly, then kept", c.familyMessage === "Tell him to bring my tablets" && t.said.some((l) => l.slow && /tell your family/.test(l.en)), JSON.stringify(c));
}
{
  const t = io(["I'm fine", "no", "Tell my son I fell in the bathroom"]);
  const c = await runCheckinFlow(t.io);
  ok("check-in: 'tell them I fell' → urgent, 108 said, family told", c.urgent && c.level === "now" && t.said.some((l) => /108/.test(l.en)), JSON.stringify(c));
}
{
  const t = io(["Which tablet now?", "no", "Tell my daughter I'm okay"]);
  const out = await runAskFlow(t.io, { record: settle(extract("White tablet in the morning after food.")), doses: [], now: new Date(2026, 11, 13, 9) });
  ok("ask: ends with the family question; message kept", out.familyMessage === "Tell my daughter I'm okay", JSON.stringify(out));
}
{
  const t = io(["", "", ""]);
  const out = await runAskFlow(t.io, { record: settle(extract("White tablet.")), doses: [], now: new Date() });
  ok("ask: three silences → no family question (she isn't there)", !out.familyMessage && !t.said.some((l) => /tell your family/.test(l.en)), t.said.map((l) => l.en).join(" | "));
}

// ═══ 3. The family asks by voice ══════════════════════════════════════
const patient: Patient = { name: "Saraswathi", age: "72", place: "Thrissur", callsThem: "Amma", viewer: "Daughter", phone: "" };
const now = new Date(2026, 11, 13, 18, 0);
const t0 = (h: number, daysAgo = 0) => new Date(2026, 11, 13 - daysAgo, h, 0).getTime();
const visitRec = settle(extract("White tablet in the morning after food. Pink tablet at night before food. Stop the yellow tablet. Sugar test and come back next month."));
const log = (p: Partial<CallLog>): CallLog => ({ id: Math.random().toString(36), kind: "visit", startedAt: t0(9), endedAt: 0, lines: [], record: visitRec, familyNotified: false, mode: "demo", endedEarly: false, ...p });
const dose = (h: number, name: string, outcome: "taken" | "missed", daysAgo = 0) =>
  log({ kind: "dose", startedAt: t0(h, daysAgo), record: { ...visitRec, medicines: visitRec.medicines.map((m) => (m.spokenName === name ? { ...m, doseOutcome: outcome } : m)) } });
const calls: CallLog[] = [
  log({ kind: "visit", startedAt: t0(9, 5) }),
  dose(10, "pink tablet", "missed", 2),
  dose(10, "white tablet", "taken"),
  log({ kind: "checkin", startedAt: t0(11), checkin: buildCheckIn(["I've been a bit dizzy since yesterday", "same"]) }),
  log({ kind: "ask", startedAt: t0(12), ask: { questions: ["Can I take it with tea?"], forDoctor: ["Can I take it with tea?"], urgent: false, familyMessage: "Tell my daughter to call me this evening" } }),
];

const INTENTS: Array<[string, string]> = [
  ["How is Amma today?", "howIs"], ["Is she okay?", "howIs"], ["How's her health?", "howIs"], ["Any update?", "howIs"], ["അമ്മയ്ക്ക് എങ്ങനെയുണ്ട്?", "howIs"],
  ["Did she take her tablets?", "tablets"], ["Has Amma taken her medicines today?", "tablets"], ["ഗുളിക കഴിച്ചോ?", "tablets"],
  ["Did she miss any dose?", "missed"], ["Any missed tablets?", "missed"],
  ["What tablets is she taking?", "list"], ["What's she on?", "list"],
  ["When is her next visit?", "nextVisit"], ["Any tests?", "nextVisit"],
  ["What did the doctor change?", "changed"],
  ["Any message from her?", "message"], ["Did she say anything for me?", "message"],
  ["What did she ask?", "questions"],
  ["Any warning signs?", "warning"], ["Anything serious?", "warning"],
  ["When did Orma last call?", "lastCall"],
  ["Should I increase her dose?", "medical"], ["Is it safe to give her paracetamol?", "medical"], ["What's wrong with her?", "medical"],
  ["Thanks", "thanks"], ["", "help"], ["What's the weather?", "help"],
];
for (const [q, want] of INTENTS) {
  const got = familyIntent(q);
  ok(`family intent "${q}" → ${want}`, got === want, `got ${got}`);
}
const A = (q: string, c = calls) => familyAnswer(q, c, patient, now).text;
const has = (s: string, ...p: string[]) => p.every((x) => s.toLowerCase().includes(x.toLowerCase()));
let ans = A("How is Amma today?");
ok("family: how is she → facts first (no yes/no word), dizziness, this morning", has(ans, "this morning", "dizziness") && !ans.startsWith("Mostly"), ans);
ans = A("Did she take her tablets?");
ok("family: tablets today → 'Yes', white tablet at 10:00; old miss not counted; next reminder given", has(ans, "yes", "took", "white tablet", "10:00", "next reminder") && !has(ans, "missed"), ans);
ans = A("Did she miss any dose?");
ok("family: missed → nothing today, 1 since the last visit", has(ans, "nothing missed today", "1 dose was missed"), ans);
ans = A("What tablets is she taking?");
ok("family: list → two tablets with plain timing, yellow stopped", has(ans, "takes two", "white tablet, in the morning, after food", "pink tablet, at night, before food", "stopped the yellow tablet"), ans);
ans = A("When is her next visit?");
ok("family: next visit → next month + sugar test", has(ans, "next month", "sugar test"), ans);
ans = A("What did the doctor change?");
ok("family: changed → added white and pink, stopped yellow", has(ans, "added the white tablet", "stopped the yellow tablet"), ans);
ans = A("Any message from her?");
ok("family: message → her words with day and time", has(ans, "call me this evening", "12:00"), ans);
ans = A("What did she ask?");
ok("family: questions → the tea question", has(ans, "with tea"), ans);
ans = A("Any warning signs?");
ok("family: warning → none since the last visit", has(ans, "no warning signs"), ans);
ans = A("Should I increase her dose?");
ok("family: medical → no advice, ask her doctor", has(ans, "doesn't give medical advice", "doctor") && !/increase it|yes|you should/i.test(ans), ans);
ans = A("How is Amma today?", []);
ok("family: no calls yet → says so", has(ans, "nothing from amma yet"), ans);
ans = A("Did she take her tablets?", [log({ kind: "visit" })]);
ok("family: no reminders today → can't tell yet", has(ans, "can't tell yet"), ans);
ans = A("How is she and did she take her tablets?");
ok("family: two questions at once → both answered", has(ans, "dizziness", "took", "white tablet"), ans);
ans = A("Is she okay?");
ok("family: 'is she okay?' with a mild symptom → starts 'Mostly.'", ans.startsWith("Mostly."), ans);
const urgentCalls = [...calls, log({ kind: "checkin", startedAt: t0(17), checkin: buildCheckIn(["I have chest pain"]) })];
ans = A("How is Amma today?", urgentCalls);
ok("family: urgent check-in → warning sign, call her", has(ans, "chest pain", "warning sign", "please call her"), ans);
ans = A("Any warning signs?", urgentCalls);
ok("family: warning → yes, with the time", has(ans, "yes", "5:00", "chest pain"), ans);
ans = A("When did Orma last call?");
ok("family: last call → the ask call at 12:00", has(ans, "asked questions", "12:00"), ans);
const sampleOnly = [log({ kind: "visit", startedAt: t0(9, 5) }), { ...log({ kind: "checkin", startedAt: t0(11), checkin: buildCheckIn(["I have chest pain"]) }), sample: true }];
ans = A("How is Amma today?", sampleOnly);
ok("family: sample check-ins are never reported as real", !has(ans, "chest pain"), ans);
for (const q of ["How is Amma today?", "Did she take her tablets?", "What tablets is she taking?", "Any message from her?"]) {
  const a = A(q);
  ok(`family answers have no 'undefined', 'null' or dashes: "${q}"`, !/undefined|null|[—–]/.test(a), a);
}

// ═══ 3b. Family questions in any wording, and in Malayalam ═══════════
const MORE: Array<[string, string]> = [
  ["what did she tell about the tablets", "list"], ["tell me about her medicines", "list"], ["what medicines did the doctor give", "list"],
  ["her prescription", "list"], ["is she taking her pills properly", "tablets"], ["did amma have her medicine this morning", "tablets"],
  ["what did she say", "message"], ["how is she doing", "howIs"], ["is mom feeling better", "howIs"], ["what's her condition", "howIs"],
  ["when is the doctor", "nextVisit"], ["അമ്മ ഗുളിക കഴിച്ചോ", "tablets"], ["അമ്മയ്ക്ക് സുഖമാണോ", "howIs"], ["ഡോക്ടറെ എന്നാണ് കാണേണ്ടത്", "nextVisit"],
  ["അമ്മ എന്തെങ്കിലും പറഞ്ഞോ", "message"], ["ഏതൊക്കെ ഗുളികയാണ്", "list"], ["അടുത്ത തവണ എന്നാണ്", "nextVisit"],
];
for (const [q, want] of MORE) {
  const got = familyIntent(q);
  ok(`family intent (any wording) "${q}" → ${want}`, got === want, `got ${got}`);
}
{
  const mlCalls: CallLog[] = [
    log({ kind: "visit", startedAt: t0(9, 5), record: settle(extract("വെള്ള ഗുളിക രാവിലെ ഭക്ഷണം കഴിഞ്ഞ്. മഞ്ഞ ഗുളിക നിർത്തി. അടുത്ത മാസം വരണം.")) }),
    log({ kind: "checkin", startedAt: t0(11), checkin: buildCheckIn(["തലകറക്കം ഉണ്ട്", "ഇന്നലെ മുതൽ"]) }),
    log({ kind: "visit", startedAt: t0(12), record: { ...settle(extract("വെള്ള ഗുളിക രാവിലെ ഭക്ഷണം കഴിഞ്ഞ്.")), familyMessage: "മോളോട് വിളിക്കാൻ പറയണം" } }),
  ];
  const M = (q: string) => familyAnswer(q, mlCalls, patient, now);
  let r = M("അമ്മയ്ക്ക് എങ്ങനെയുണ്ട്?");
  ok("family ML: how is she → Malayalam, her own words", r.lang === "ml" && r.text.includes("തലകറക്കം ഉണ്ട്"), r.text);
  r = M("ഏതൊക്കെ ഗുളികയാണ്?");
  ok("family ML: tablets → Malayalam list with timing", r.lang === "ml" && r.text.includes("വെള്ള ഗുളിക") && r.text.includes("ഭക്ഷണം കഴിഞ്ഞ്"), r.text);
  r = M("അമ്മ എന്തെങ്കിലും പറഞ്ഞോ?");
  ok("family ML: message → her words", r.text.includes("മോളോട് വിളിക്കാൻ പറയണം"), r.text);
  r = M("ഇന്ന് ഗുളിക കഴിച്ചോ?");
  ok("family ML: no dose call today → says it can't tell yet", r.text.includes("പറയാൻ പറ്റില്ല"), r.text);
  r = familyAnswer("what did she tell about the tablets", mlCalls, patient, now);
  ok("family EN: 'what did she tell about the tablets' → her tablet list in English", r.lang === "en" && /takes/.test(r.text) && /white tablet/i.test(r.text), r.text);
  for (const q of ["അമ്മയ്ക്ക് എങ്ങനെയുണ്ട്?", "ഏതൊക്കെ ഗുളികയാണ്?", "ഡോക്ടറെ എന്നാണ് കാണേണ്ടത്?", "ഇന്ന് ഗുളിക കഴിച്ചോ?"]) {
    const a = M(q).text;
    ok(`family ML answers have no 'undefined'/'null'/dashes: "${q}"`, !/undefined|null|[—–]/.test(a), a);
  }
}

// ═══ 4. Live call, 13 Dec (counts before names, "ഒരിക്കൽ", night in the food answer, advice after "nothing else") ═══
{
  const script = (q: string): string => {
    if (/ഡോക്ടർ പറഞ്ഞത് പറയൂ/.test(q)) return "ഡോക്ടർ പറഞ്ഞു രണ്ടു നേരം വെള്ള ഗുളിക എടുക്കാനും മൂന്നു നേരം മഞ്ഞ ഗുളിക എടുക്കാനും";
    if (/വെള്ള.*ഭക്ഷണ/.test(q)) return "വെള്ള ഗുളിക ഭക്ഷണത്തിന് മുന്നേയാണ് കഴിക്കേണ്ടത്, പക്ഷേ വെള്ള ഗുളിക ഒരിക്കലേ കഴിക്കാൻ പറഞ്ഞിട്ടുള്ളൂ, രണ്ടു തവണയല്ല.";
    if (/മഞ്ഞ.*ഭക്ഷണ/.test(q)) return "ഭക്ഷണത്തിന് മുന്നേ രാത്രി.";
    if (/മഞ്ഞ.*(നേരം|ഗുളികയാണോ)/.test(q)) return "മഞ്ഞ ഗുളിക ഒരിക്കൽ കഴിച്ചാൽ മതി.";
    if (/വെള്ള.*(നേരം|ഗുളികയാണോ)/.test(q)) return "വെള്ള ഗുളിക രണ്ടെണ്ണം എടുക്കാൻ പറഞ്ഞു.";
    if (/അടുത്ത തവണ/.test(q)) return "അടുത്ത തവണ അടുത്ത ആഴ്ച.";
    if (/വേറെ എന്തെങ്കിലും/.test(q)) return "വേറെ ഒന്നും പറഞ്ഞില്ല, ഷുഗർ കുറഞ്ഞ ഫുഡ് കഴിക്കാൻ പറഞ്ഞു.";
    if (/വീട്ടിൽ ആരോടെങ്കിലും/.test(q)) return "മോളോട് വൈകിട്ട് വിളിക്കാൻ പറയണം";
    return "";
  };
  let last = "";
  const said: string[] = [];
  const v: any = { mode: "demo", amplitude: () => 0, stop() {}, say: async (l: any) => { last = l.ml ?? l.en; said.push(last); }, listen: async () => script(last) };
  const r = await runVisitFlow(v, {});
  const w = r.medicines.find((m) => m.spokenName === "വെള്ള ഗുളിക");
  const y = r.medicines.find((m) => m.spokenName === "മഞ്ഞ ഗുളിക");
  ok("live 13 Dec: two rows, no 'three tablets or three times?' about the wrong tablet", r.medicines.length === 2 && !said.some((x) => /^മൂന്നു ഗുളികയാണോ/.test(x)), said.join(" | "));
  ok("live 13 Dec: white corrected to once ('ഒരിക്കലേ … രണ്ടു തവണയല്ല'), before food", w?.frequency === "ഒരിക്കലേ" && w?.foodKind === "before", JSON.stringify(w));
  ok("live 13 Dec: yellow once at night, before food (reminder at night)", y?.frequency === "ഒരിക്കൽ രാത്രി" && y?.foodKind === "before", JSON.stringify(y));
  ok("live 13 Dec: next visit 'അടുത്ത ആഴ്ച' (not 'തവണ')", /അടുത്ത ആഴ്ച/.test(r.nextVisitRaw ?? ""), String(r.nextVisitRaw));
  ok("live 13 Dec: 'eat less sugar' kept as a note", (r.notes ?? []).some((n) => /ഷുഗർ കുറഞ്ഞ ഫുഡ്/.test(n)), JSON.stringify(r.notes));
  ok("live 13 Dec: 'ഒരിക്കൽ കഴിച്ചാൽ മതി' understood, not kept as a stray note", !(r.notes ?? []).some((n) => /ഒരിക്കൽ കഴിച്ചാൽ/.test(n)), JSON.stringify(r.notes));
  ok("live 13 Dec: visit call asks for a family message and keeps it", r.familyMessage === "മോളോട് വൈകിട്ട് വിളിക്കാൻ പറയണം", String(r.familyMessage));
}

void nextQuestion;
console.log(bad ? `${bad} FAILED` : "All voice checks pass.");
if (bad) process.exit(1);
