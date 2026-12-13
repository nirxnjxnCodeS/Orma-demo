/**
 * "Ask Orma": she calls Orma and asks, in her own words.
 *
 * Orma answers only from what she told it the doctor said, and from the
 * reminder log. It never gives medical advice: a question about what is safe
 * ("can I take it with tea?", "can I skip it?") is passed to her doctor and
 * written down for the next visit. A warning sign goes through the symptom
 * engine, exactly as on the check-in.
 *
 * Deterministic: the same question gets the same answer, and every answer is
 * built from her own words for her tablets plus fixed phrases.
 * No dashes in spoken lines.
 */

import type { Medicine, VisitRecord } from "./types";
import { buildSchedule, type Slot } from "./schedule";
import { isEnglishText, referTo } from "./englishInput";
import { isNoise, isRepeatRequest } from "./malayalam";
import { saysDone } from "./family";
import { glossInline } from "./english";
import { readSymptoms } from "./symptoms";

export type Spoken = { ml: string; en: string };
export type Intent =
  | "empty" | "repeat" | "urgent" | "done" | "whichNow" | "didTake" | "nextVisit" | "tests"
  | "changed" | "list" | "about" | "medical" | "help";

export type DoseEvent = { at: number; name: string; outcome: "taken" | "missed" };
export type AskContext = {
  record: VisitRecord;
  /** Dose reminder outcomes, any day; today's are picked by `now`. */
  doses: DoseEvent[];
  now: Date;
};
export type Answer = Spoken & { intent: Intent; forDoctor?: string; urgent?: boolean; end?: boolean };

export const LINES = {
  opening: { ml: "ഓർമയാണ്. എന്താണ് അറിയേണ്ടത്?", en: "Hello, it's Orma. What would you like to know?" },
  more: { ml: "വേറെ എന്തെങ്കിലും അറിയണോ?", en: "Anything else?" },
  bye: { ml: "ശരി. ശ്രദ്ധിക്കണേ.", en: "Okay. Take care." },
  help: {
    ml: "ഇപ്പോൾ ഏത് ഗുളിക കഴിക്കണം, ഇന്ന് കഴിച്ചോ, ഡോക്ടറെ എന്ന് കാണണം, ഡോക്ടർ എന്ത് മാറ്റി. ഇതൊക്കെ എന്നോട് ചോദിക്കാം.",
    en: "You can ask me which tablet to take now, whether you've taken today's, when your next visit is, or what the doctor changed.",
  },
  noRecord: {
    ml: "ഡോക്ടറെ കണ്ടതിനു ശേഷം നിങ്ങൾ എന്നോട് ഒന്നും പറഞ്ഞിട്ടില്ല. ഡോക്ടർ പറഞ്ഞത് പറയാൻ എന്നെ വിളിക്കൂ.",
    en: "You haven't told me about a doctor visit yet. Call me after your visit and tell me what the doctor said.",
  },
  medical: {
    ml: "അതിന് ഉത്തരം പറയാൻ എനിക്ക് പറ്റില്ല. ഡോക്ടറോടോ ഫാർമസിസ്റ്റിനോടോ ചോദിക്കണം. ഈ ചോദ്യം അടുത്ത തവണ ഡോക്ടറോട് ചോദിക്കാൻ ഞാൻ എഴുതിവെച്ചു.",
    en: "I can't answer that. It's a question for your doctor or pharmacist. I've written it down so you can ask at your next visit.",
  },
  urgent: {
    ml: "ഞാൻ ഇപ്പോൾ തന്നെ വീട്ടുകാരെ അറിയിക്കുന്നു. കൂടുതലായാൽ ഉടനെ ഡോക്ടറെയോ 108-ലോ വിളിക്കണം.",
    en: "I'm letting your family know right now. If it gets worse, call your doctor or 108 straight away.",
  },
  noted: {
    ml: "ശരി, ഞാൻ എഴുതിവെച്ചു. അടുത്ത തവണ ഡോക്ടറോട് പറയാം.",
    en: "Okay, I've written that down for your doctor.",
  },
};

// ── Understanding the question ─────────────────────────────────────────

const EN = {
  done: /^((no|nope|ok(ay)?|alright) )?(no|nope|nothing|nothing else|no thanks|no thank you|that'?s all|that is all|that'?s it|ok(ay)?( bye| thanks| thank you)?|thanks?( you)?|thank you|bye|goodbye|done|fine|alright)[.! ]*$/i,
  whichNow: /\b((which|what) (tablets?|medicines?|pills?|capsules?|one|ones|dose)\b.*\b(now|next|today|tonight|this (morning|afternoon|evening))|(which|what) (should|do|must) i take( now)?|what (should|do) i take|next (tablet|medicine|dose|pill)|time for (my )?(tablet|medicine|pills?)|what now|which one now|what('s| is) (due|next)|tablets? for (now|tonight|this morning)|now which (tablet|one|medicine|pill)s?|which tablets? (i|do i) (have to|need to|should|must) take|ethu (gulika|marunnu)|gulikaya ippo|ippo ethu|ini ethu|raathri ethu)\b/i,
  didTake: /\b((did|have|had) i (already |just )?(take|taken|took|had|have)|kazhicho|kazhichittundo|marannoo?|did i (miss|forget)|have i missed|already taken|taken (it|them|my)|took (it|my)) /i,
  nextVisit: /\b(next (visit|appointment|check ?-?up|review)|when (should|do|will|must|shall|can) i (see|go|visit|meet|come)|see (the|my) doctor|doctor again|come back|go back|appointment|follow ?-?up|when is (my|the) (visit|appointment|checkup|review)|review|go to (the )?hospital|hospital again|ennanu kanendathu|hospitalil|doctore enn\w*)\b/i,
  tests: /\b(tests?|scans?|x-?ray|ecg|echo|ultrasound|blood work|lab)\b/i,
  changed: /\b((what|anything) (did|has) (the )?doctor (change|changed|stop|stopped|add|added|new)|what('s| is| was) (new|changed|different)|what changed|any (changes?|new)|anything (new|changed)|what did (he|she) change|(did|has) (the )?doctor (change|changed|stop|stopped|add|added|give|gave)|did (he|she) (give|add|change|stop)|(tablets?|medicines?|pills?) did (the doctor|he|she) (add|give|stop|change)|new (tablets?|medicines?|pills?)|mattiyathu|mattam)\b/i,
  list: /\b((what|which) (are|were) (all )?my (tablets|medicines|pills)|all my (tablets|medicines|pills)|how many (tablets|medicines|pills)|list (of )?(my )?(tablets|medicines)|what (tablets|medicines|pills) (am i|do i) (taking|take|on)|my (tablets|medicines|pills)\??$|tell me my (tablets|medicines)|(which|what) (medicines|tablets|pills|meds) am i (on|taking)|^my (tablets|medicines|pills)|what all (tablets|medicines|pills)|(what|which) are the (tablets|medicines|pills) i('m| am) taking|how many tablets? am i|enthokke gulika\w*|marunnukal ethokke)\b/i,
  // Questions about what is safe or what to do: always for the doctor.
  medical: /\b(with (tea|coffee|milk|alcohol|juice|drinks?|beer|wine)|side ?-?effects?|skip|double|extra|instead|together with|other (medicine|tablet)s?|safe|harm(ful)?|together|at (the same time|once)|allerg\w*|pregnan\w*|stop (taking|it|the)|can i stop|should i stop|reduce|increase|more than|less than|overdose|if i (miss|forget)|i (missed|forgot)\b.*\b(what|should|can)|what (is|are) (it|this|they|the \w+ (tablet|pill)) for|why (do|should|am) i|painkillers?|pain killers?|antibiotic|can i (eat|drink|have)|is it (ok|okay|fine|bad|good) (to|if)|crush|chew|break (it|the)|make me (sleepy|drowsy|dizzy|tired)|empty stomach|chaa?yayude|kazhikkamo|ozhivakkamo|enthinaa?nu)\b/i,
};
const ML = {
  done: /^(ഇല്ല|ഒന്നുമില്ല|ഒന്നും ഇല്ല|മതി|നന്ദി|ശരി|ഓക്കെ|വേണ്ട|അത്രേ ഉള്ളൂ|അത്ര മതി)[.! ]*$/,
  whichNow: /((ഇപ്പോൾ|ഇപ്പൊ|ഇനി|അടുത്ത|ഇന്ന് രാത്രി|രാത്രി|രാവിലെ|ഉച്ചയ്ക്ക്).*(ഏത്|ഏതു|ഏതാ|എന്ത്).*(ഗുളിക|മരുന്ന)|(ഏത്|ഏതു|ഏതാ) (ഗുളിക|മരുന്ന്|മരുന്നാ)|ഇപ്പോൾ എന്ത് കഴിക്കണം|ഇപ്പോൾ കഴിക്കേണ്ടത്|അടുത്ത ഗുളിക|(ഏതാ|ഏത്|ഏതു) (കഴിക്കണ്ടേ|കഴിക്കാനുള്ളത്|കഴിക്കേണ്ടത്|കഴിക്കണം)|സമയമായോ|ഏത് tablet)/,
  didTake: /(കഴിച്ചോ|കഴിച്ചിട്ടുണ്ടോ|കഴിച്ചിരുന്നോ|കഴിച്ചായിരുന്നോ|മറന്നോ|കഴിക്കാൻ മറന്നോ)/,
  nextVisit: /(ഡോക്ടറെ.*(എന്ന്|എപ്പോൾ|എന്നാണ്|എന്നാ|കാണ)|അടുത്ത (തവണ|പ്രാവശ്യം|വിസിറ്റ്)|ആശുപത്രി.*(എന്ന്|എപ്പോൾ)|എന്നാണ് (പോകേണ്ടത്|വരേണ്ടത്)|ചെക്കപ്പ്|ആശുപത്രിയിൽ പോ|എന്നാ വരാൻ|വരാൻ പറഞ്ഞ|ഇനി എന്നാ)/,
  tests: /(ടെസ്റ്റ്|പരിശോധന|സ്കാൻ|എക്സറേ|ഇസിജി)/,
  changed: /(എന്താണ് മാറ്റിയത്|എന്ത് മാറ്റം|എന്തു മാറ്റി|മാറ്റങ്ങൾ|മാറ്റിയത് എന്താ|എന്താ മാറ്റിയെ|പുതിയ ഗുളിക|എന്ത് മാറ്റി|എന്താണ് പുതിയത്|നിർത്തിയോ|നിർത്തിയത്|മാറ്റിയോ|പുതിയത്)/,
  list: /(എന്തൊക്കെ ഗുളിക|ഏതൊക്കെ ഗുളിക|എത്ര ഗുളിക|എല്ലാ ഗുളിക|ഗുളികകൾ ഏതൊക്കെ|എന്റെ ഗുളികകൾ|മരുന്നുകൾ ഏതൊക്കെ|എന്തൊക്കെ മരുന്ന|ഏതൊക്കെ മരുന്ന|എത്ര ഗുളിക)/,
  medical: /((^|\s)ചായ|കാപ്പി|ഉറക്കം വരുമോ|വീണ്ടും തുടങ്ങാമോ|തുടങ്ങാമോ|പാൽ|മദ്യം|കൂടെ കഴിക്കാമോ|ഒരുമിച്ച്|രണ്ടെണ്ണം|കൂടുതൽ കഴിക്കാമോ|നിർത്താമോ|നിർത്തിക്കോട്ടെ|കുഴപ്പമുണ്ടോ|പ്രശ്നമുണ്ടോ|എന്തിനാണ്|എന്തിനുള്ള|സൈഡ് എഫക്ട്|പാർശ്വഫല|ഒഴിവാക്കാമോ|മറന്നാൽ|വേദനസംഹാരി|കഴിക്കാമോ|കഴിക്കാൻ പറ്റുമോ)/,
};

/** The tablet she means, matched on her own words for it (or their English gloss). */
const COLOUR_EN: Record<string, string> = { "വെള്ള": "white", "പിങ്ക്": "pink", "മഞ്ഞ": "yellow", "ചുവന്ന": "red", "ചുവപ്പ്": "red", "നീല": "blue", "പച്ച": "green", "ഓറഞ്ച്": "orange", "കറുത്ത": "black", "ബ്രൗൺ": "brown" };
export function findTablet(text: string, meds: Medicine[]): Medicine | null {
  let t = text.toLowerCase();
  for (const [ml, en] of Object.entries(COLOUR_EN)) if (t.includes(ml)) t += ` ${en} tablet`;
  let best: { m: Medicine; score: number } | null = null;
  for (const m of meds) {
    const names = [m.spokenName, m.label ?? "", glossInline(m.spokenName)].map((n) => n.toLowerCase()).filter(Boolean);
    let score = 0;
    for (const n of names) {
      if (n && t.includes(n)) score = Math.max(score, 3);
      const words = n.split(/\s+/).filter((w) => w.length >= 3 && !/^(tablet|tablets|pill|capsule|medicine|ഗുളിക|മരുന്ന്|the|one)$/.test(w));
      for (const w of words) if (t.includes(w)) score = Math.max(score, words.length === 1 ? 2 : 1.5);
    }
    if (score > 0 && (!best || score > best.score)) best = { m, score };
  }
  return best?.m ?? null;
}

// Malayalam typed or heard in English letters.
const MANGLISH_URGENT = /\b(nenju ?vedana|nenjil vedana|njan veenu|veenu poyi|shwasam kittunnilla|swasam muttal|bodham poyi)\b/i;
const MANGLISH_MILD = /\b(thala ?vedana|chuma|pani|jaladosham|vayaru ?vedana|kaal ?vedana|muttu ?vedana|kshheenam|ksheenam|thala ?karakkam)\b/i;

export function intentOf(text: string, meds: Medicine[] = []): Intent {
  const said = text.trim().replace(/\s+/g, " ");
  if (!said) return "empty";
  if (isRepeatRequest(said)) return "repeat";
  if (isNoise(said)) return "empty";
  const en = isEnglishText(said);
  // A warning sign first: "I have chest pain", "നെഞ്ചുവേദന".
  if (readSymptoms(said).some((s) => s.level === "now") || MANGLISH_URGENT.test(said)) return "urgent";
  const R = en ? EN : ML;
  if (R.done.test(said.replace(/[,.!?]/g, " ").replace(/\s+/g, " ").trim()) || saysDone(said)) return "done";
  // Speech-to-text slips: "table" for tablet, "bills" for pills, "ഗുളിഗ" for ഗുളിക.
  const q = en
    ? said.replace(/\btables?\b/gi, "tablet").replace(/\btablet'?s\b/gi, "tablets").replace(/\bbills\b/gi, "pills")
    : said.replace(/ഗുളിഗ|കുളിക/g, "ഗുളിക");
  if (R.medical.test(q)) return "medical";
  if (R.changed.test(q)) return "changed";
  if (R.whichNow.test(q)) return "whichNow";
  if (R.didTake.test(` ${q} `) || /\b(kazhicho|kazhichittundo|kazhichoo|marannoo?)\b/i.test(q)) return "didTake";
  if (R.nextVisit.test(q)) return "nextVisit";
  if (R.tests.test(q)) return "tests";
  if (R.list.test(q)) return "list";
  if (findTablet(q, meds)) return "about";
  // "How do I take the white tablet?" with no visit told yet: still a question about a tablet.
  if (/\b(tablet|pill|medicine|capsule)s?\b|ഗുളിക|മരുന്ന്/i.test(q) && /\b(how|when)\b|എങ്ങനെ|എപ്പോ|എത്ര|മുമ്പോ|ശേഷമോ/i.test(q)) return meds.length ? "help" : "about";
  // A symptom that isn't a warning sign: written down for the doctor.
  if (readSymptoms(said).length > 0 || MANGLISH_MILD.test(said)) return "medical";
  return "help";
}

// ── Answers, from her own words ────────────────────────────────────────

const SLOT_ML: Record<Slot, string> = { morning: "രാവിലത്തെ", afternoon: "ഉച്ചയ്ക്കത്തെ", night: "രാത്രിയിലെ" };
const SLOT_EN: Record<Slot, string> = { morning: "morning", afternoon: "afternoon", night: "night" };
const SLOT_AT_ML: Record<Slot, string> = { morning: "രാവിലെ", afternoon: "ഉച്ചയ്ക്ക്", night: "രാത്രി" };
const FOOD = { before: { ml: "ഭക്ഷണത്തിന് മുമ്പ്", en: "before food" }, after: { ml: "ഭക്ഷണം കഴിഞ്ഞ്", en: "after food" } };

/** Morning until noon, afternoon until 5 pm, then night. */
export function slotAt(d: Date): Slot {
  const h = d.getHours();
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : "night";
}
const ORDER: Slot[] = ["morning", "afternoon", "night"];

const nameMl = (m: Medicine) => m.label ?? m.spokenName;
const nameEn = (m: Medicine) => {
  const n = m.label ?? m.spokenName;
  return referTo(isEnglishText(n) ? n : glossInline(n));
};
const cap = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());

function howMl(m: Medicine): string {
  return [m.dose, m.frequency, m.duration, m.foodKind ? FOOD[m.foodKind].ml : null].filter(Boolean).join(", ");
}
function howEn(m: Medicine): string {
  const g = (s: string | null | undefined) => (s ? (isEnglishText(s) ? s : glossInline(s)) : null);
  return [g(m.dose), g(m.frequency), g(m.duration), m.foodKind ? FOOD[m.foodKind].en : null].filter(Boolean).join(", ");
}
const unsure = (m: Medicine) => m.confirmation !== "confirmed";

export function answer(text: string, ctx: AskContext): Answer {
  const meds = ctx.record.medicines;
  const intent = intentOf(text, meds);
  const has = meds.length > 0;
  const taking = meds.filter((m) => m.status !== "stopped");

  if (intent === "urgent") return { intent, ...LINES.urgent, urgent: true, forDoctor: text.trim() };
  if (intent === "done") return { intent, ...LINES.bye, end: true };
  if (intent === "medical") {
    const symptom = (readSymptoms(text).length > 0 || MANGLISH_MILD.test(text)) && !(isEnglishText(text) ? EN.medical : ML.medical).test(text);
    return { intent, ...(symptom ? LINES.noted : LINES.medical), forDoctor: text.trim() };
  }
  if (intent === "help" || intent === "empty" || intent === "repeat") return { intent, ...LINES.help };
  if (!has) return { intent, ...LINES.noRecord };
  if (intent === "about" && !findTablet(text.replace(/ഗുളിഗ|കുളിക/g, "ഗുളിക").replace(/\btables?\b/gi, "tablet"), meds)) return { intent: "help", ...LINES.help };

  if (intent === "whichNow") {
    const { reminders } = buildSchedule(ctx.record);
    const now = slotAt(ctx.now);
    const forSlot = (s: Slot) => reminders.filter((r) => r.slot === s);
    const items = (rs: typeof reminders) => ({
      ml: rs.map((r) => [nameMl(r.medicine), r.medicine.dose, r.food ? FOOD[r.food].ml : null].filter(Boolean).join(", ")).join("; "),
      en: rs.map((r) => [nameEn(r.medicine), r.medicine.dose && isEnglishText(r.medicine.dose) ? r.medicine.dose : null, r.food ? FOOD[r.food].en : null].filter(Boolean).join(", ")).join("; "),
    });
    const asNeeded = taking.filter((m) => m.when === "as_needed");
    const tail = asNeeded.length
      ? { ml: ` ${asNeeded.map(nameMl).join(", ")} ആവശ്യമുള്ളപ്പോൾ മാത്രം.`, en: ` ${cap(asNeeded.map(nameEn).join(", "))} only when needed.` }
      : { ml: "", en: "" };
    if (reminders.length === 0) {
      return {
        intent,
        ml: `ഏത് സമയത്താണ് കഴിക്കേണ്ടത് എന്ന് എനിക്ക് വ്യക്തമല്ല. ഡോക്ടറുടെ കുറിപ്പ് നോക്കുകയോ വീട്ടുകാരോട് ചോദിക്കുകയോ ചെയ്യണം.${tail.ml}`,
        en: `I'm not sure of the times for your tablets. Please check the doctor's slip or ask your family.${tail.en}`,
      };
    }
    const nowList = forSlot(now);
    if (nowList.length) {
      const it = items(nowList);
      return { intent, ml: `ഇപ്പോൾ ${SLOT_ML[now]} ഗുളിക: ${it.ml}.${tail.ml}`, en: `Now it's your ${SLOT_EN[now]} tablets: ${it.en}.${tail.en}` };
    }
    // Nothing now: the next slot that has tablets (wrapping to tomorrow morning).
    const start = ORDER.indexOf(now);
    for (let k = 1; k <= 3; k += 1) {
      const s = ORDER[(start + k) % 3];
      const list = forSlot(s);
      if (list.length) {
        const it = items(list);
        const tomorrow = start + k >= 3;
        return {
          intent,
          ml: `ഇപ്പോൾ കഴിക്കാനുള്ള ഗുളിക ഇല്ല. അടുത്തത് ${tomorrow ? "നാളെ " : ""}${SLOT_AT_ML[s]}: ${it.ml}.${tail.ml}`,
          en: `Nothing is due right now. Next, ${tomorrow ? "tomorrow " : ""}${s === "night" ? "at night" : `in the ${s}`}: ${it.en}.${tail.en}`,
        };
      }
    }
  }

  if (intent === "didTake") {
    const today = ctx.doses.filter((d) => new Date(d.at).toDateString() === ctx.now.toDateString());
    const taken = [...new Set(today.filter((d) => d.outcome === "taken").map((d) => d.name))];
    const missed = [...new Set(today.filter((d) => d.outcome === "missed").map((d) => d.name))].filter((n) => !taken.includes(n));
    const gl = (n: string) => referTo(isEnglishText(n) ? n : glossInline(n));
    if (!taken.length && !missed.length) {
      return {
        intent,
        ml: "ഇന്ന് കഴിച്ചതായി എനിക്ക് രേഖയില്ല. ഉറപ്പില്ലെങ്കിൽ, ഒന്നുകൂടി കഴിക്കുന്നതിനു മുമ്പ് വീട്ടുകാരോടോ ഫാർമസിസ്റ്റിനോടോ ചോദിക്കണം.",
        en: "I don't have a record of today's tablets. If you're not sure, please check with your family or pharmacist before taking another.",
      };
    }
    const parts: Spoken[] = [];
    if (taken.length) parts.push({ ml: `ഇന്ന് ${taken.join(", ")} കഴിച്ചു എന്ന് നിങ്ങൾ പറഞ്ഞു.`, en: `Today you told me you took ${taken.map(gl).join(", ")}.` });
    if (missed.length) parts.push({ ml: `${missed.join(", ")} പിന്നെ കഴിക്കാം എന്നാണ് പറഞ്ഞത്, കഴിച്ചതായി രേഖയില്ല. ഒന്നുകൂടി കഴിക്കുന്നതിനു മുമ്പ് ഫാർമസിസ്റ്റിനോട് ചോദിക്കണം.`, en: `For ${missed.map(gl).join(", ")}, you said later, and I have no record you took it. Please check with your pharmacist before taking it now.` });
    return { intent, ml: parts.map((p) => p.ml).join(" "), en: parts.map((p) => p.en).join(" ") };
  }

  if (intent === "nextVisit" || intent === "tests") {
    const next = ctx.record.nextVisit ?? ctx.record.nextVisitRaw;
    const tests = ctx.record.tests;
    const testsMl = tests.length ? ` അതിനു മുമ്പ്: ${tests.join(", ")}.` : "";
    const testsEn = tests.length ? ` Before it: ${tests.map((t) => (isEnglishText(t) ? t : glossInline(t))).join(", ")}.` : "";
    if (intent === "tests" && !next) {
      return tests.length
        ? { intent, ml: `ഡോക്ടർ പറഞ്ഞ ടെസ്റ്റ്: ${tests.join(", ")}.`, en: `The tests you told me about: ${tests.map((t) => (isEnglishText(t) ? t : glossInline(t))).join(", ")}.` }
        : { intent, ml: "ടെസ്റ്റിനെക്കുറിച്ച് നിങ്ങൾ ഒന്നും പറഞ്ഞിട്ടില്ല.", en: "You didn't tell me about any tests." };
    }
    if (!next) {
      return {
        intent,
        ml: `അടുത്ത തവണ എന്നാണ് എന്ന് നിങ്ങൾ പറഞ്ഞിട്ടില്ല. ഡോക്ടറുടെ കുറിപ്പ് നോക്കണം.${testsMl}`,
        en: `You didn't tell me when the next visit is. Please check the doctor's slip.${testsEn}`,
      };
    }
    return { intent, ml: `അടുത്ത തവണ ഡോക്ടറെ കാണേണ്ടത്: ${next}.${testsMl}`, en: `Your next visit: ${isEnglishText(next) ? next : glossInline(next)}.${testsEn}` };
  }

  if (intent === "changed") {
    const moved = meds.filter((m) => m.status === "new" || m.status === "changed" || m.status === "stopped");
    if (!moved.length) return { intent, ml: "ഡോക്ടർ ഒന്നും മാറ്റിയില്ല എന്നാണ് നിങ്ങൾ പറഞ്ഞത്.", en: "You told me the doctor didn't change anything." };
    const st = { new: { ml: "പുതിയത്", en: "new" }, changed: { ml: "മാറ്റി", en: "changed" }, stopped: { ml: "നിർത്തി", en: "stopped" } } as const;
    return {
      intent,
      ml: moved.map((m) => `${nameMl(m)}, ${st[m.status as keyof typeof st].ml}${m.status !== "stopped" && howMl(m) ? `, ${howMl(m)}` : ""}.`).join(" "),
      en: moved.map((m) => `${cap(nameEn(m))}, ${st[m.status as keyof typeof st].en}${m.status !== "stopped" && howEn(m) ? `, ${howEn(m)}` : ""}.`).join(" "),
    };
  }

  if (intent === "list") {
    const stopped = meds.filter((m) => m.status === "stopped");
    const n = taking.length;
    const ml = n
      ? `നിങ്ങൾ ${n} ഗുളിക കഴിക്കുന്നുണ്ട്: ${taking.map(nameMl).join(", ")}.${stopped.length ? ` ${stopped.map(nameMl).join(", ")} നിർത്തി.` : ""}`
      : "ഇപ്പോൾ ഒരു ഗുളികയും കഴിക്കുന്നില്ല എന്നാണ് നിങ്ങൾ പറഞ്ഞത്.";
    const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
    const en = n
      ? `You're taking ${words[n] ?? n}: ${taking.map(nameEn).join(", ")}.${stopped.length ? ` ${cap(stopped.map(nameEn).join(", "))} ${stopped.length === 1 ? "was" : "were"} stopped.` : ""}`
      : "You told me you're not taking any tablets right now.";
    return { intent, ml, en };
  }

  if (intent === "about") {
    const m = findTablet(text.replace(/ഗുളിഗ|കുളിക/g, "ഗുളിക").replace(/\btables?\b/gi, "tablet"), meds)!;
    if (m.status === "stopped") {
      return { intent, ml: `${nameMl(m)} ഡോക്ടർ നിർത്തി എന്നാണ് നിങ്ങൾ പറഞ്ഞത്.`, en: `You told me the doctor stopped ${nameEn(m)}.` };
    }
    const how = { ml: howMl(m), en: howEn(m) };
    const doubt = unsure(m)
      ? { ml: " ഇത് കോളിൽ വ്യക്തമായില്ല, ഡോക്ടറോട് ഉറപ്പാക്കണം.", en: " This wasn't clear on the call, so please check with your doctor." }
      : { ml: "", en: "" };
    if (!how.ml) {
      return { intent, ml: `${nameMl(m)} എങ്ങനെ കഴിക്കണം എന്ന് എനിക്ക് വ്യക്തമല്ല. ഡോക്ടറുടെ കുറിപ്പ് നോക്കണം.`, en: `I'm not sure how to take ${nameEn(m)}. Please check the doctor's slip.` };
    }
    return { intent, ml: `${nameMl(m)}: ${how.ml}.${doubt.ml}`, en: `${cap(nameEn(m))}: ${how.en}.${doubt.en}` };
  }

  return { intent: "help", ...LINES.help };
}
