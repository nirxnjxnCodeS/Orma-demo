/**
 * The extractor against the ways people actually say things — not just the
 * demo sentence. Run with: npm test
 *
 * Each case is a phrase a patient might say after a visit, and what Orma
 * should write down. Names are always her words, never a drug.
 */

import { createJiti } from "jiti";

const root = new URL("..", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });
const { extract } = await jiti.import("../src/lib/extract.ts");
const { readAnswer } = await jiti.import("../src/lib/conversation.ts");

/** m: [spokenName, status, { dose?, frequency?, ambiguity? }] */
const CASES = [
  {
    say: "വെള്ള ഗുളിക രണ്ട് കഴിക്കണം.",
    why: "bare number — two tablets or twice a day? must be flagged, not guessed",
    m: [["വെള്ള ഗുളിക", "new", { dose: "രണ്ട്", ambiguity: "count_or_frequency" }]],
  },
  {
    say: "രണ്ടു നേരം വെള്ള ഗുളിക കഴിക്കണം.",
    why: "number before the name",
    m: [["വെള്ള ഗുളിക", "new", { frequency: "രണ്ടു നേരം", ambiguity: undefined }]],
  },
  {
    say: "വെള്ള ഗുളിക രണ്ടുനേരം.",
    why: "frequency as one word",
    m: [["വെള്ള ഗുളിക", "new", { frequency: "രണ്ടുനേരം" }]],
  },
  {
    say: "വെള്ള ഗുളിക 2 നേരം കഴിക്കണം.",
    why: "speech-to-text writes the number as a digit",
    m: [["വെള്ള ഗുളിക", "new", { frequency: "2 നേരം" }]],
  },
  {
    say: "ഷുഗറിന്റെ ഗുളിക രണ്ടെണ്ണം കഴിക്കണം.",
    why: "count as one word — two tablets, not ambiguous",
    m: [["ഷുഗറിന്റെ ഗുളിക", "new", { dose: "രണ്ടെണ്ണം", ambiguity: undefined }]],
  },
  {
    say: "പ്രഷറിന്റെ ഗുളിക അര മതി.",
    why: "അര = half, a dose, not part of the name",
    m: [["പ്രഷറിന്റെ ഗുളിക", "new", { dose: "അര" }]],
  },
  {
    say: "വെള്ള ടാബ്ലെറ്റ് രാവിലെ കഴിക്കണം.",
    why: "'tablet' said in English, written in Malayalam script",
    m: [["വെള്ള ടാബ്ലെറ്റ്", "new", { frequency: "രാവിലെ" }]],
  },
  {
    say: "പിങ്ക് ഗുളിക സ്റ്റോപ്പ് ചെയ്യാൻ പറഞ്ഞു.",
    why: "'stop' said in English",
    m: [["പിങ്ക് ഗുളിക", "stopped", {}]],
  },
  {
    say: "BP ഗുളിക stop ചെയ്തു.",
    why: "English words left in Latin script",
    m: [["BP ഗുളിക", "stopped", {}]],
  },
  {
    say: "പ്രഷറിന്റെ ഗുളിക കുറച്ചു.",
    why: "dose reduced",
    m: [["പ്രഷറിന്റെ ഗുളിക", "changed", {}]],
  },
  {
    say: "വെള്ള ഗുളിക രണ്ടുനേരം പിങ്ക് ഗുളിക നിർത്താൻ പറഞ്ഞു മഞ്ഞ ക്യാപ്സ്യൂൾ ഒരു നേരം",
    why: "one breath, no full stops — 'stop' must land on the pink tablet only",
    m: [
      ["വെള്ള ഗുളിക", "new", { frequency: "രണ്ടുനേരം" }],
      ["പിങ്ക് ഗുളിക", "stopped", {}],
      ["മഞ്ഞ ക്യാപ്സ്യൂൾ", "new", { frequency: "ഒരു നേരം" }],
    ],
  },
  {
    say: "ഷുഗർ ടെസ്റ്റ് ചെയ്യണം. രണ്ടാഴ്ച കഴിഞ്ഞ് വരാൻ പറഞ്ഞു.",
    why: "a test, and the next visit said as 'after two weeks'",
    m: [],
    tests: ["ഷുഗർ ടെസ്റ്റ്"],
    next: "രണ്ടാഴ്ച കഴിഞ്ഞ്",
  },
  {
    say: "ഇനി ഒരു മാസം കൂടി കഴിഞ്ഞിട്ട് ബ്ലഡ് ടെസ്റ്റ് എല്ലാം പറഞ്ഞിരിക്കുകയാണ്",
    why: "a real user, 30 Nov: 'one more month', and a test in the same breath",
    m: [],
    tests: ["ബ്ലഡ് ടെസ്റ്റ്"],
    next: "ഒരു മാസം കൂടി കഴിഞ്ഞിട്ട്",
  },
];

/** [answer, expected reading kind] */
const ANSWERS = [
  ["രണ്ടുനേരം", "frequency"],
  ["2 നേരം", "frequency"],
  ["രണ്ടെണ്ണം", "count"],
  ["രണ്ട് ഗുളിക", "count"],
  ["രണ്ട്", "unclear"],
  ["നിർത്തി", "stopped"],
  ["സ്റ്റോപ്പ് ചെയ്തു", "stopped"],
  ["", "unclear"],
];

let failed = 0;
const fail = (msg) => {
  failed += 1;
  console.log("  ✗ " + msg);
};

for (const c of CASES) {
  const r = extract(c.say);
  const before = failed;
  if (r.medicines.length !== c.m.length) {
    fail(`expected ${c.m.length} medicines, got ${r.medicines.length}: ${r.medicines.map((m) => m.spokenName).join(", ")}`);
  }
  c.m.forEach(([name, status, fields], i) => {
    const got = r.medicines[i];
    if (!got) return;
    if (got.spokenName !== name) fail(`name: expected "${name}", got "${got.spokenName}"`);
    if (got.status !== status) fail(`${name} status: expected ${status}, got ${got.status}`);
    for (const [k, v] of Object.entries(fields)) {
      if (got[k] !== v) fail(`${name} ${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(got[k])}`);
    }
  });
  if (c.tests && JSON.stringify(r.tests) !== JSON.stringify(c.tests)) fail(`tests: expected ${c.tests}, got ${r.tests}`);
  if (c.next !== undefined && r.nextVisitRaw !== c.next) fail(`next visit: expected "${c.next}", got "${r.nextVisitRaw}"`);
  console.log(`${failed === before ? "✓" : "✗"} ${c.why}`);
}

for (const [answer, kind] of ANSWERS) {
  const got = readAnswer(answer).kind;
  if (got !== kind) fail(`answer "${answer}": expected ${kind}, got ${got}`);
  else console.log(`✓ answer "${answer}" → ${kind}`);
}

console.log(failed === 0 ? "\nAll passed." : `\n${failed} failed.`);
process.exit(failed === 0 ? 0 : 1);
