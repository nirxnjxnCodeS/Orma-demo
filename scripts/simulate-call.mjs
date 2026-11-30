/**
 * Runs a whole visit call in the terminal, with no browser and no API key.
 *
 * Useful as a check that the extraction and confirmation logic still behave:
 * the ambiguous "രണ്ട്" must trigger a re-ask, and every row must end with both
 * a status and a confirmation state.
 *
 *   node scripts/simulate-call.mjs
 */

import { createJiti } from "jiti";

const root = new URL("..", import.meta.url).pathname;
const jiti = createJiti(import.meta.url, { alias: { "@": `${root}src` } });

const { extract } = await jiti.import("../src/lib/extract.ts");
const { nextQuestion, applyAnswer } = await jiti.import("../src/lib/conversation.ts");
const { demoAnswer } = await jiti.import("../src/lib/demoScript.ts");
const { STRINGS } = await jiti.import("../src/strings.ts");

let record = extract(STRINGS.demo.seedTranscript.ml);

console.log("SHE   " + STRINGS.demo.seedTranscript.ml + "\n");

for (let guard = 0; guard < 40; guard += 1) {
  const question = nextQuestion(record);
  if (!question) break;

  const key =
    question.kind === "nextVisit" ? "nextVisit" : question.kind === "food" ? `food-${question.medicineId}` : question.medicineId;
  const target =
    question.kind !== "nextVisit"
      ? record.medicines.find((m) => m.id === question.medicineId)
      : null;

  const attempt = question.kind === "food" ? (target?.foodReasks ?? 0) : (target?.reasks ?? record.nextVisitReasks ?? 0);
  const answer = demoAnswer(key, attempt);
  console.log("ORMA  " + question.ml);
  console.log("SHE   " + answer);

  const result = applyAnswer(record, question, answer);
  record = result.record;
  console.log("      → " + result.outcome + "\n");
}

console.log("--- record ---");
for (const m of record.medicines) {
  console.log(
    [m.spokenName, m.dose ?? "–", m.frequency ?? "–", m.food ?? "–", m.status, m.confirmation].join("  |  "),
  );
}
console.log("tests: " + record.tests.join(", "));
console.log("next visit: " + (record.nextVisit ?? "–") + " (" + record.nextVisitConfirmation + ")");
