// "Ask Orma": every kind of question, in English and Malayalam, answered only from her record.
// Run: npm run test:ask
import { answer, intentOf, slotAt, type AskContext } from "../src/lib/ask.ts";
import { runAskFlow } from "../src/lib/flows.ts";
import { extract } from "../src/lib/extract.ts";
import { applyAnswer, nextQuestion } from "../src/lib/conversation.ts";
import { emptyRecord, type VisitRecord } from "../src/lib/types.ts";

let bad = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  if (!cond) bad++;
  console.log(cond ? "✓" : "✗", name, cond ? "" : `\n    ${detail}`);
};

// A settled record, as after a visit call: every row confirmed, food known.
function settle(r: VisitRecord): VisitRecord {
  return { ...r, medicines: r.medicines.map((m) => ({ ...m, confirmation: "confirmed" as const, foodConfirmation: m.foodKind ? ("confirmed" as const) : m.foodConfirmation })) };
}
const ml = settle(extract("വെള്ള ഗുളിക രാവിലെ ഒന്ന് ഭക്ഷണം കഴിഞ്ഞ്. പിങ്ക് ഗുളിക രാത്രി ഭക്ഷണത്തിന് മുമ്പ്. മഞ്ഞ ഗുളിക നിർത്തി. അടുത്ത മാസം വരണം. ഷുഗർ ടെസ്റ്റ് ചെയ്യണം."));
const en = settle(extract("White tablet once in the morning after food. Pink tablet at night before food. Stop the yellow tablet. Dolo 650 when there is fever. Sugar test, and come back next month."));
const at = (h: number) => { const d = new Date(2026, 11, 13, h, 0); return d; };
const ctx = (record: VisitRecord, h = 9, doses: AskContext["doses"] = []): AskContext => ({ record, doses, now: at(h) });

// ── Intent: English ─────────────────────────────────────────────────
const EN_INTENTS: Array<[string, string]> = [
  ["Which tablet should I take now?", "whichNow"],
  ["What tablets now?", "whichNow"],
  ["What should I take now", "whichNow"],
  ["Which one now?", "whichNow"],
  ["What is my next tablet?", "whichNow"],
  ["Is it time for my medicine?", "whichNow"],
  ["Which tablets tonight?", "whichNow"],
  ["Did I take my tablet today?", "didTake"],
  ["Have I taken my morning tablets?", "didTake"],
  ["Did I miss a dose?", "didTake"],
  ["When is my next visit?", "nextVisit"],
  ["When should I see the doctor again?", "nextVisit"],
  ["When do I go back to the doctor?", "nextVisit"],
  ["What tests do I need?", "tests"],
  ["What did the doctor change?", "changed"],
  ["What's new?", "changed"],
  ["Any changes?", "changed"],
  ["What are my tablets?", "list"],
  ["How many tablets am I taking?", "list"],
  ["Tell me my medicines", "list"],
  ["How do I take the white tablet?", "about"],
  ["When do I take the pink one?", "about"],
  ["The yellow tablet?", "about"],
  ["Tell me about Dolo", "about"],
  ["Can I take the white tablet with tea?", "medical"],
  ["Can I skip the pink tablet today?", "medical"],
  ["Does the white tablet have side effects?", "medical"],
  ["I forgot my tablet, what should I do?", "medical"],
  ["Can I take two tablets together?", "medical"],
  ["What is the white tablet for?", "medical"],
  ["Is it safe to take Dolo every day?", "medical"],
  ["Should I stop the pink tablet?", "medical"],
  ["Can I eat mango?", "medical"],
  ["I have a mild headache", "medical"],
  ["I have chest pain", "urgent"],
  ["My left arm is paining and I'm breathless", "urgent"],
  ["I fell in the bathroom", "urgent"],
  ["No, that's all", "done"],
  ["Nothing else", "done"],
  ["Thank you", "done"],
  ["Okay bye", "done"],
  ["What?", "repeat"],
  ["Can you repeat that?", "repeat"],
  ["", "empty"],
  ["The weather is nice today", "help"],
  ["Hello", "repeat"],
];
const enMeds = en.medicines;
for (const [q, want] of EN_INTENTS) {
  const got = intentOf(q, enMeds);
  ok(`EN intent "${q}" → ${want}`, got === want, `got ${got}`);
}

// ── Intent: Malayalam ───────────────────────────────────────────────
const ML_INTENTS: Array<[string, string]> = [
  ["ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം?", "whichNow"],
  ["ഏത് ഗുളികയാണ് ഇപ്പോൾ?", "whichNow"],
  ["അടുത്ത ഗുളിക ഏതാണ്?", "whichNow"],
  ["രാത്രി ഏത് ഗുളിക?", "whichNow"],
  ["ഇന്ന് ഗുളിക കഴിച്ചോ?", "didTake"],
  ["രാവിലത്തെ ഗുളിക കഴിച്ചിട്ടുണ്ടോ?", "didTake"],
  ["ഡോക്ടറെ എന്നാണ് കാണേണ്ടത്?", "nextVisit"],
  ["അടുത്ത തവണ എപ്പോഴാണ്?", "nextVisit"],
  ["ഏതൊക്കെ ടെസ്റ്റ് ചെയ്യണം?", "tests"],
  ["ഡോക്ടർ എന്താണ് മാറ്റിയത്?", "changed"],
  ["എന്തൊക്കെ ഗുളികകൾ ആണ്?", "list"],
  ["എത്ര ഗുളിക കഴിക്കണം?", "list"],
  ["വെള്ള ഗുളിക എങ്ങനെയാണ്?", "about"],
  ["പിങ്ക് ഗുളിക?", "about"],
  ["വെള്ള ഗുളിക ചായയുടെ കൂടെ കഴിക്കാമോ?", "medical"],
  ["പിങ്ക് ഗുളിക നിർത്താമോ?", "medical"],
  ["ഈ ഗുളിക എന്തിനാണ്?", "medical"],
  ["രണ്ടെണ്ണം ഒരുമിച്ച് കഴിക്കാമോ?", "medical"],
  ["നെഞ്ചുവേദന ഉണ്ട്", "urgent"],
  ["ബാത്‌റൂമിൽ വീണു", "urgent"],
  ["തലവേദന ഉണ്ട്", "medical"],
  ["ഇല്ല", "done"],
  ["ഒന്നുമില്ല", "done"],
  ["മതി", "done"],
  ["നന്ദി", "done"],
  ["മനസ്സിലായില്ല", "repeat"],
  ["ഒന്നുകൂടി പറയാമോ", "repeat"],
  ["ഇന്ന് നല്ല മഴയാണ്", "help"],
];
const mlMeds = ml.medicines;
for (const [q, want] of ML_INTENTS) {
  const got = intentOf(q, mlMeds);
  ok(`ML intent "${q}" → ${want}`, got === want, `got ${got}`);
}

// ── Answers ─────────────────────────────────────────────────────────
const A = (q: string, c: AskContext) => answer(q, c);
const has = (s: string, ...parts: string[]) => parts.every((p) => s.toLowerCase().includes(p.toLowerCase()));
const noAdvice = (s: string) => !/\b(you should take|take it with|it is safe|it's safe|don't worry|double the dose|take two|increase|reduce)\b/i.test(s);

let a = A("Which tablet should I take now?", ctx(en, 9));
ok("EN which now, 9 am → morning: white tablet after food", has(a.en, "morning", "white tablet", "after food") && !has(a.en, "pink"), a.en);
ok("EN which now mentions Dolo only when needed", has(a.en, "Dolo 650", "only when needed"), a.en);
a = A("Which tablet should I take now?", ctx(en, 14));
ok("EN which now, 2 pm → nothing now, next at night: pink before food", has(a.en, "nothing is due", "at night", "pink tablet", "before food"), a.en);
a = A("Which tablet should I take now?", ctx(en, 21));
ok("EN which now, 9 pm → night: pink tablet", has(a.en, "night", "pink tablet") && !has(a.en, "white"), a.en);
a = A("Which tablet should I take now?", ctx(en, 2));
ok("EN which now, 2 am → night slot (late night)", has(a.en, "night", "pink tablet"), a.en);
a = A("Which tablet should I take now?", ctx(en, 9));
ok("EN which now never names the stopped yellow tablet", !has(a.en, "yellow"), a.en);
a = A("ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം?", ctx(ml, 9));
ok("ML which now, 9 am → രാവിലത്തെ: വെള്ള ഗുളിക, ഭക്ഷണം കഴിഞ്ഞ്", has(a.ml, "രാവിലത്തെ", "വെള്ള ഗുളിക", "ഭക്ഷണം കഴിഞ്ഞ്") && !has(a.ml, "പിങ്ക്"), a.ml);
a = A("ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം?", ctx(ml, 15));
ok("ML which now, 3 pm → next: രാത്രി പിങ്ക് ഗുളിക", has(a.ml, "ഇല്ല", "രാത്രി", "പിങ്ക് ഗുളിക"), a.ml);
a = A("ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം?", ctx(settle(extract("വെള്ള ഗുളിക രാവിലെ ഭക്ഷണം കഴിഞ്ഞ്.")), 22));
ok("ML which now, 10 pm, only a morning tablet → നാളെ രാവിലെ", has(a.ml, "നാളെ രാവിലെ", "വെള്ള ഗുളിക"), a.ml);

const doses: AskContext["doses"] = [
  { at: at(10).getTime(), name: "white tablet", outcome: "taken" },
  { at: at(21).getTime() - 86_400_000, name: "pink tablet", outcome: "missed" },
];
a = A("Did I take my tablet today?", ctx(en, 12, doses));
ok("EN did I take → today's white tablet taken; yesterday's miss ignored", has(a.en, "took", "white tablet") && !has(a.en, "pink"), a.en);
a = A("Did I take my tablet today?", ctx(en, 12, []));
ok("EN did I take, no record → says so, never 'take another'", has(a.en, "don't have a record") && has(a.en, "before taking another"), a.en);
a = A("Did I take my tablets?", ctx(en, 22, [{ at: at(21).getTime(), name: "pink tablet", outcome: "missed" }]));
ok("EN did I take, missed today → no record she took it, check pharmacist", has(a.en, "pink tablet", "no record", "pharmacist"), a.en);
a = A("ഇന്ന് ഗുളിക കഴിച്ചോ?", ctx(ml, 12, [{ at: at(10).getTime(), name: "വെള്ള ഗുളിക", outcome: "taken" }]));
ok("ML did I take → വെള്ള ഗുളിക കഴിച്ചു", has(a.ml, "വെള്ള ഗുളിക", "കഴിച്ചു"), a.ml);

a = A("When is my next visit?", ctx(en));
ok("EN next visit → next month, sugar test before it", has(a.en, "next month", "sugar test"), a.en);
a = A("ഡോക്ടറെ എന്നാണ് കാണേണ്ടത്?", ctx(ml));
ok("ML next visit → അടുത്ത മാസം + ടെസ്റ്റ്", has(a.ml, "അടുത്ത മാസം", "ടെസ്റ്റ്"), a.ml);
a = A("When is my next visit?", ctx(settle(extract("White tablet twice a day."))));
ok("EN next visit unknown → check the doctor's slip", has(a.en, "didn't tell me", "slip"), a.en);
a = A("What tests do I need?", ctx(en));
ok("EN tests → sugar test", has(a.en, "sugar test"), a.en);

a = A("What did the doctor change?", ctx(en));
ok("EN changed → yellow stopped; white and pink new", has(a.en, "yellow tablet, stopped", "white tablet, new", "pink tablet, new"), a.en);
a = A("What did the doctor change?", ctx(settle(extract("Continue the white tablet as before."))));
ok("EN changed, nothing changed → says so", has(a.en, "didn't change anything"), a.en);
a = A("ഡോക്ടർ എന്താണ് മാറ്റിയത്?", ctx(ml));
ok("ML changed → മഞ്ഞ ഗുളിക, നിർത്തി", has(a.ml, "മഞ്ഞ ഗുളിക, നിർത്തി"), a.ml);

a = A("What are my tablets?", ctx(en));
ok("EN list → three taking, yellow stopped", has(a.en, "taking three", "white tablet", "pink tablet", "dolo 650", "yellow tablet was stopped"), a.en);
a = A("എന്തൊക്കെ ഗുളികകൾ ആണ്?", ctx(ml));
ok("ML list → 2 ഗുളിക + മഞ്ഞ നിർത്തി", has(a.ml, "2 ഗുളിക", "വെള്ള ഗുളിക", "പിങ്ക് ഗുളിക", "മഞ്ഞ ഗുളിക നിർത്തി"), a.ml);

a = A("How do I take the white tablet?", ctx(en));
ok("EN about white → once in the morning, after food", has(a.en, "white tablet", "morning", "after food"), a.en);
a = A("The yellow tablet?", ctx(en));
ok("EN about a stopped tablet → doctor stopped it", has(a.en, "stopped", "yellow tablet"), a.en);
a = A("Tell me about Dolo", ctx(en));
ok("EN about Dolo → when there is fever", has(a.en, "Dolo 650", "fever"), a.en);
a = A("വെള്ള ഗുളിക എങ്ങനെയാണ്?", ctx(ml));
ok("ML about white → രാവിലെ, ഭക്ഷണം കഴിഞ്ഞ്", has(a.ml, "വെള്ള ഗുളിക", "രാവിലെ", "ഭക്ഷണം കഴിഞ്ഞ്"), a.ml);
const unclear = extract("Red tablet twice a day.");
a = A("How do I take the red tablet?", ctx(unclear));
ok("EN about an unconfirmed tablet → says it wasn't clear, check with doctor", has(a.en, "wasn't clear", "doctor"), a.en);

for (const q of ["Can I take the white tablet with tea?", "Can I skip the pink tablet today?", "What is the white tablet for?", "I forgot my tablet, what should I do?", "Should I stop the pink tablet?"]) {
  a = A(q, ctx(en));
  ok(`EN medical "${q}" → refers to doctor, saved for the note, no advice`, has(a.en, "doctor or pharmacist") && a.forDoctor === q && noAdvice(a.en), a.en);
}
a = A("വെള്ള ഗുളിക ചായയുടെ കൂടെ കഴിക്കാമോ?", ctx(ml));
ok("ML medical → ഡോക്ടറോടോ ഫാർമസിസ്റ്റിനോടോ, saved", has(a.ml, "ഡോക്ടറോടോ ഫാർമസിസ്റ്റിനോടോ") && Boolean(a.forDoctor), a.ml);
a = A("I have a mild headache", ctx(en));
ok("EN mild symptom → written down for the doctor (not the 'can't answer' line)", has(a.en, "written that down") && Boolean(a.forDoctor), a.en);
a = A("I have chest pain", ctx(en));
ok("EN chest pain → family told, 108", a.urgent === true && has(a.en, "family", "108"), a.en);
a = A("നെഞ്ചുവേദന ഉണ്ട്", ctx(ml));
ok("ML chest pain → urgent, 108", a.urgent === true && has(a.ml, "108"), a.ml);

a = A("Which tablet now?", ctx(emptyRecord));
ok("No visit yet → 'call me after your visit'", has(a.en, "haven't told me about a doctor visit"), a.en);
a = A("Can I take it with tea?", ctx(emptyRecord));
ok("No visit yet, medical → still refers to doctor", has(a.en, "doctor or pharmacist"), a.en);
a = A("Which tablet now?", ctx(settle(extract("White tablet daily.")), 9));
ok("Tablet with a time missing → still answers sensibly", a.en.length > 10 && !/undefined|null/.test(a.en), a.en);
a = A("Which tablet now?", ctx(extract("Red tablet."), 9));
ok("No reminder times known → says it isn't sure, check slip", has(a.en, "not sure of the times"), a.en);

ok("slotAt: 6 am morning, 1 pm afternoon, 7 pm night, 3 am night", slotAt(at(6)) === "morning" && slotAt(at(13)) === "afternoon" && slotAt(at(19)) === "night" && slotAt(at(3)) === "night");
for (const q of ["Which tablet now?", "ഇപ്പോൾ ഏത് ഗുളിക?", "What did the doctor change?", "What are my tablets?"]) {
  const r = A(q, ctx(isEnglishQ(q) ? en : ml));
  ok(`No dashes or 'undefined' in spoken answer: "${q}"`, !/[—–]|undefined|null/.test(r.ml + r.en), r.ml + " | " + r.en);
}
function isEnglishQ(q: string) { return /[a-z]/i.test(q) && !/[ഀ-ൿ]/.test(q); }

// ── Whole calls ─────────────────────────────────────────────────────
async function call(answers: string[], c: AskContext) {
  const said: string[] = []; let i = 0;
  const io: any = { mode: "demo", amplitude: () => 0, stop() {}, say: async (l: any) => { said.push(l.en); }, listen: async () => answers[i++] ?? "" };
  const out = await runAskFlow(io, c);
  return { said, out };
}
let r = await call(["Which tablet should I take now?", "What did the doctor change?", "No, that's all"], ctx(en, 9));
ok("Call: two questions, then done → answers both, says bye", r.out.questions.length === 2 && r.said.at(-1) === "Okay. Take care." && r.said.some((s) => /morning tablets/.test(s)) && r.said.some((s) => /stopped/.test(s)), r.said.join(" | "));
r = await call(["Can I take it with tea?", "thank you"], ctx(en, 9));
ok("Call: medical question saved for the doctor", r.out.forDoctor.length === 1 && r.out.forDoctor[0] === "Can I take it with tea?", JSON.stringify(r.out));
r = await call(["", "", ""], ctx(en, 9));
ok("Call: silence three times → closes politely, no loop", r.said.at(-1) === "Okay. Take care." && r.said.length <= 5, r.said.join(" | "));
r = await call(["blah blah", "the cricket score?", "something", "x"], ctx(en, 9));
ok("Call: three things it can't place → help, then closes", r.said.filter((s) => /You can ask me/.test(s)).length >= 1 && r.said.at(-1) === "Okay. Take care.", r.said.join(" | "));
r = await call(["Which tablet now?", "What?", "no"], ctx(en, 9));
ok("Call: 'what?' repeats the last answer, doesn't count as a question", r.out.questions.length === 1 && r.said.filter((s) => /morning tablets/.test(s)).length === 2, r.said.join(" | "));
r = await call(["I have chest pain", "no"], ctx(en, 9));
ok("Call: chest pain → urgent flagged for the family", r.out.urgent === true && r.said.some((s) => /108/.test(s)), JSON.stringify(r.out));
r = await call(["ഇപ്പോൾ ഏത് ഗുളിക?", "ഇല്ല"], ctx(ml, 9));
ok("Call (ML): one question then ഇല്ല → bye", r.out.questions.length === 1, JSON.stringify(r.out));
r = await call(["q1 which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now", "which tablet now"], ctx(en, 9));
ok("Call: never runs forever (max 8 turns)", r.said.at(-1) === "Okay. Take care." && r.out.questions.length <= 8, String(r.out.questions.length));

void applyAnswer; void nextQuestion;
console.log(bad ? `${bad} FAILED` : "All Ask Orma checks pass.");
if (bad) process.exit(1);
