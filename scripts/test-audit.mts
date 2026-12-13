// Patient-safety checks from the Dec 2026 audit (H4–H7). Run: npm run test:audit
import { extract } from "../src/lib/extract.ts";
import { applyAnswer, readAnswer, saysNothingMore } from "../src/lib/conversation.ts";
import { tookIt } from "../src/lib/englishInput.ts";
import { slotsFor } from "../src/lib/schedule.ts";
import { runDoseFlow } from "../src/lib/flows.ts";
let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};
const med = (f: string) => ({ spokenName: "white tablet", frequency: f, dose: null } as any);
// H4
eq("twice daily → 2 slots", slotsFor(med("twice daily"))?.length, 2);
eq("three times every day → 3", slotsFor(med("three times every day"))?.length, 3);
eq("once daily → 1", slotsFor(med("once daily"))?.length, 1);
// H5
eq("മാറ്റമില്ല → continued", readAnswer("മാറ്റമില്ല").kind, "continued");
eq("മാറ്റണ്ട → continued", readAnswer("മാറ്റണ്ട എന്ന് പറഞ്ഞു").kind, "continued");
eq("no change → continued", readAnswer("no change").kind, "continued");
eq("don't change → continued", readAnswer("don't change it").kind, "continued");
eq("കുറച്ചു (reduced) → changed", readAnswer("ഡോസ് കുറച്ചു").kind, "changed");
eq("extract: വെള്ള ഗുളിക മാറ്റമില്ല", extract("വെള്ള ഗുളിക മാറ്റമില്ല, രണ്ടു നേരം").medicines[0]?.status, "continued");
eq("extract: കുറച്ചു ദിവസം not change", extract("വെള്ള ഗുളിക കുറച്ചു ദിവസം കഴിക്കണം, രണ്ടു നേരം").medicines[0]?.status, "new");
eq("extract: കുറവ് not change", extract("ചുവന്ന ഗുളിക പ്രഷർ കുറവിന്, ഒരു നേരം").medicines[0]?.status, "new");
eq("extract: കുറച്ചു (reduced)", extract("ചുവന്ന ഗുളിക ഡോക്ടർ കുറച്ചു").medicines[0]?.status, "changed");
// H6
for (const [a, w] of [["കഴിച്ചു", true], ["കഴിച്ചില്ല", false], ["ഇന്നലെ കഴിച്ചു", false], ["കഴിക്കാൻ മറന്നു", false], ["ഇല്ല, കഴിച്ചില്ല", false], ["ഉവ്വ്", true], ["yes I took it", true], ["not yet", false], ["no", false], ["I took it yesterday", false], ["done with it", false], ["already told you", false]] as const)
  eq(`taken? ${a}`, tookIt(a), w);
// H7
eq("nothing else except yellow tablet", saysNothingMore("nothing else except the yellow tablet once a day"), false);
eq("nothing else", saysNothingMore("nothing else"), true);
eq("വേറെ ഒന്നും ഇല്ല", saysNothingMore("വേറെ ഒന്നും ഇല്ല"), true);
// Two white tablets: each reminder names which one, the way she said it.
{
  const r = extract("വെള്ള ഗുളിക രാവിലെ ഒന്ന്. വേറൊരു വെള്ള ഗുളിക രാത്രി ഒന്ന്.");
  const said: string[] = [];
  const io: any = { mode: "demo", say: async (l: any) => { said.push(l.ml); }, listen: async () => "കഴിച്ചു", amplitude: () => 0, stop() {} };
  for (const m of r.medicines) await runDoseFlow(io, { ...r, medicines: [m, ...r.medicines.filter((x) => x !== m)] });
  const asks = said.filter((s) => s.includes("സമയമായി"));
  eq("reminder: white tablet morning", asks[0]?.startsWith("വെള്ള ഗുളിക രാവിലെ"), true);
  eq("reminder: white tablet night", asks[1]?.startsWith("വെള്ള ഗുളിക രാത്രി"), true);
}
// Live demo, 13 Dec (English): "whatever tablet you have" is not a tablet; "one more white tablet" is not a dose of one;
// "it's not X, it's Y" renames the row.
{
  const r = extract("The doctor told continue with whatever tablet that you have as of now and just add a blue tablet which I need to take one time a day and one more white tablet which I need to take at night once.");
  eq("en: no 'whatever tablet' row", r.medicines.map((m) => m.spokenName), ["blue tablet", "white tablet"]);
  eq("en: 'one more' is not a dose", r.medicines[1]?.dose, null);
  eq("en: once at night keeps night", slotsFor(r.medicines[1] as any), ["night"]);
  const r2 = extract("Continue the yellow tablet. Add a blue tablet once a day.");
  const id = r2.medicines[0].id;
  eq("en: rename at times question", applyAnswer(r2, { kind: "medicine", medicineId: id } as any, "It's not yellow tablet, it's actually white tablet.").record.medicines[0].spokenName, "white tablet");
  eq("en: rename at food question", applyAnswer(r2, { kind: "food", medicineId: id } as any, "I'm telling you it's not a yellow tablet, it's a white tablet.").record.medicines[0].spokenName, "white tablet");
  eq("en: 'not two times, once' is not a rename", applyAnswer(r2, { kind: "medicine", medicineId: id } as any, "not two times, once").record.medicines[0].spokenName, "yellow tablet");
}
console.log(fail ? `${fail} FAILED` : "all audit checks pass");
if (fail) process.exit(1);
