/**
 * Malayalam surface patterns used by the extractor and answer interpreter.
 *
 * These are recognition patterns for what a patient SAYS — not UI copy, and not
 * translations. UI copy lives in src/strings.ts and is never generated here.
 *
 * Matching is prefix/substring based on purpose: Malayalam is agglutinative, so
 * "നിർത്താൻ" (to stop), "നിർത്തി" (stopped) and "നിർത്തണം" (must stop) all share
 * the stem "നിർത്ത". Matching the stem is correct; matching whole words is not.
 */

/** Head nouns that mark a token group as a medicine. */
/** Stems, not whole words: Malayalam suffixes attach directly ("ഗുളികയും"). */
export const MEDICINE_HEADS = [
  "ഗുളിക", "ക്യാപ്സ്യൂൾ", "മരുന്ന", "tablet", "capsule", "pill", "ടാബ്ലെറ്റ", "ടാബ്‌ലെറ്റ",
  // Not every medicine is a tablet (test phrases, 12 Dec 2026).
  "സിറപ്പ", "സിറപ്", "ഇഞ്ചക്ഷൻ", "ഇൻജക്ഷൻ", "ഇൻസുലിൻ", "syrup", "injection", "insulin",
  "തുള്ളിമരുന്ന", "medicine", "ആന്റിബയോട്ടിക", "antibiotic",
];

/** Number words → numeric value. "പകുതി" (half) is a dose, not a count. */
export const NUMBER_WORDS: Record<string, number> = {
  "ഒന്ന്": 1,
  "ഒരു": 1,
  "രണ്ട്": 2,
  "രണ്ടു": 2,
  "മൂന്ന്": 3,
  "മൂന്നു": 3,
  "നാല്": 4,
  "നാലു": 4,
  "അഞ്ച്": 5,
  "അഞ്ചു": 5,
  "ആറ്": 6,
  "ആറു": 6,
  "ഏഴ്": 7,
  "ഏഴു": 7,
  "എട്ട്": 8,
  "എട്ടു": 8,
  "ഒമ്പത്": 9,
  "ഒൻപത്": 9,
  "പത്ത്": 10,
  "പത്തു": 10,
  // Speech-to-text often writes the number as a digit.
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
};

export const HALF = "പകുതി";

/** "അര" is also half, but only as a whole word: "അരി" (rice) is not a dose. */
export const isHalf = (token: string) => token === "അര" || token.startsWith(HALF);

/** "…നേരം" marks a frequency: how many times a day. */
export const TIMES_MARKER = "നേരം";
/** "പ്രാവശ്യം" (times) is said for the same thing: "രണ്ട് പ്രാവശ്യം". */
export const TIMES_MARKERS = [TIMES_MARKER, "പ്രാവശ്യ", "നേരമ", "തവണ"]; // "നേരമാക്കി", "നേരമാ", "നേരമല്ല", "രണ്ടു തവണ"
/** "ഒരിക്കൽ", "ഒരിക്കലേ" (once): a frequency on its own. */
export const ONCE_WORDS = ["ഒരിക്കൽ", "ഒരിക്കലേ", "ഒരിക്കലെ", "ഒറ്റത്തവണ", "ഒരുതവണ"];
export const isOnceWord = (token: string) => ONCE_WORDS.some((w) => token.replace(/[.,!?]+$/, "").startsWith(w)) && !/ല്ല$/.test(token.replace(/[.,!?]+$/, ""));
/** "രണ്ടു നേരമല്ല": not twice. Never the value she means. */
export const isNegatedTimes = (token: string) => /ല്ല$/.test(token.replace(/[.,!?]+$/, ""));
export const isTimesWord = (token: string) => TIMES_MARKERS.some((m) => token.startsWith(m));

/** "…എണ്ണം" marks a count: how many tablets. */
export const COUNT_MARKER = "എണ്ണം";

/** After a number the same marker is written as a vowel sign: "രണ്ടെണ്ണം". */
export const isCount = (token: string) =>
  token.includes(COUNT_MARKER) || token.includes("െണ്ണം") || token.includes("െണ്ണമ"); // "രണ്ടെണ്ണമാക്കി": made it two

/** Stems that set a medicine's status. Order matters: first match wins. */
export const STATUS_STEMS: ReadonlyArray<{
  stem: string;
  status: "stopped" | "continued" | "changed";
}> = [
  { stem: "നിർത്ത", status: "stopped" },       // nirth- : stop
  { stem: "സ്റ്റോപ്പ", status: "stopped" },      // "stop", said in English
  { stem: "stop", status: "stopped" },           // …and left in Latin script
  { stem: "പഴയതുപോലെ", status: "continued" },  // pazhayathupole : same as before
  { stem: "പകുതിയാക്ക", status: "changed" },   // pakuthiyaakk- : halved
  { stem: "മാറ്റ", status: "changed" },         // maatt- : changed
  { stem: "കൂട്ട", status: "changed" },         // koott- : increased
  { stem: "ചേഞ്ച", status: "changed" },         // "change", said in English
  { stem: "ആക്കി", status: "changed" },         // aakki : made it (half, morning, before food)
  { stem: "മാക്കി", status: "changed" },         // "ഒരു നേരമാക്കി", "രണ്ടെണ്ണമാക്കി": made it once, made it two
  { stem: "change", status: "changed" },
];

/**
 * "മാറ്റമില്ല" (no change), "മാറ്റണ്ട" (don't change), "don't change": the
 * change word with a "not" means she still takes it as before (audit H5).
 */
const NO_CHANGE = /(മാറ്റമില്ല|മാറ്റം\s*ഇല്ല|മാറ്റിയില്ല|മാറ്റണ്ട|മാറ്റേണ്ട|മാറ്റരുത്|മാറ്റിയിട്ടില്ല|കുറച്ചില്ല|കുറയ്ക്കണ്ട|കുറയ്ക്കേണ്ട|\bno change|\bnot change|\bdon'?t change|\bdo not change|\bunchanged|\bnot changed|\bsame as before)/i;
export const saysNoChange = (text: string): boolean => NO_CHANGE.test(text);

/**
 * "കുറച്ചു" (reduced) is also "a few": "കുറച്ചു ദിവസം" is a few days, and
 * "കുറവ്" is "less". Only the reducing verb counts as a change.
 */
export function saysReduced(tokens: string[]): boolean {
  return tokens.some((t, i) => {
    if (t.startsWith("കുറയ്ക്ക") || t.startsWith("കുറച്ചിട്ട")) return true;
    if (!t.startsWith("കുറച്ച")) return false;
    const next = tokens[i + 1] ?? "";
    return !/^(ദിവസ|നാൾ|സമയ|നേരം|ആഴ്ച|മാസ|വെള്ള|ഭക്ഷണ)/.test(next);
  });
}

/** Time-of-day words, kept verbatim in the record when present. */
export const TIME_OF_DAY = [
  "രാവിലെ", "ഉച്ചയ്ക്ക്", "രാത്രി", "വൈകിട്ട്", "വൈകുന്നേര",
  // "ഉറങ്ങുന്നതിനു മുൻപ്" (before sleep) is a night dose.
  "ഉറങ്ങുന്നതിന", "ഉറങ്ങാൻ",
  // Said in English inside Malayalam: "morning ഉം night ഉം".
  "morning", "afternoon", "evening", "night",
];

/** Tablet colours, for "പച്ച, വെള്ള, പിങ്ക് ഗുളിക" (three tablets sharing one ഗുളിക). */
export const COLOURS = ["വെള്ള", "പിങ്ക്", "മഞ്ഞ", "പച്ച", "നീല", "ചുവപ്പ്", "ചുവന്ന", "കറുപ്പ്", "ഓറഞ്ച്", "ബ്രൗൺ"];

/**
 * "ഇനി കഴിക്കണ്ട" / "ഇനി വേണ്ട": no need to take it any more. Only with "ഇനി"
 * (any more): alone, "കഴിക്കേണ്ട ഗുളിക" means "the tablet to take".
 */
export const ANY_MORE = "ഇനി";
export const STOP_WORDS = ["കഴിക്കണ്ട", "കഴിക്കേണ്ട", "വേണ്ട"];

/** A clause that says the earlier value was the old one: "രാവിലെ ആയിരുന്നു" (was morning). */
export const WAS_MARKER = "ആയിരുന്നു";

/** Answers to "before or after food?". Stems, so suffixes still match. */
export const FOOD_BEFORE = ["മുൻപ", "മുമ്പ", "മുന്പ", "മുന്നെ", "മുന്നേ"];
export const FOOD_AFTER = ["കഴിഞ്ഞ", "ശേഷം", "ശേഷ", "കഴിച്ചിട്ട"];

/** "No, that's all" — ends the "anything else?" question. */
export const NOTHING_MORE = [
  "ഇല്ല", "ഒന്നുമില്ല", "അത്രേയുള്ളൂ", "അത്ര തന്നെ", "അത്രമാത്രം", "അത്രയേ ഉള്ളൂ",
  // "വേറെ ഒന്നും പറഞ്ഞില്ല" (he said nothing else): "nothing" + "didn't say".
  "ഒന്നും പറഞ്ഞില്ല", "ഒന്നും ഇല്ല", "വേറെ ഒന്നും",
];

/** Food-relation phrases. */
export const FOOD_PHRASES = ["ഭക്ഷണം കഴിഞ്ഞ്", "ഭക്ഷണത്തിനു മുൻപ്"];

/** Tests the doctor ordered. */
export const TEST_MARKERS = [
  "ടെസ്റ്റ", "പരിശോധന", "സ്കാൻ", "സ്കാന", "test", "scan", // "സ്കാനും": scan, and
  "എക്സറേ", "എക്സ്റേ", "ഇസിജി", "ഇ.സി.ജി", "ecg", "x-ray", "xray", "നോക്കല",
];

/** "അടുത്ത <unit>" — next month / week / time. Vague by design: needs confirming. */
export const NEXT_MARKER = "അടുത്ത";
/** "next" said in English and written in Malayalam letters: "നെക്സ്റ്റ് വീക്ക്". */
export const NEXT_MARKERS = [NEXT_MARKER, "നെക്സ്റ്റ"];
export const NEXT_UNITS = [
  "മാസം", "ആഴ്ച", "തവണ", "ദിവസം",
  // Weekdays as stems: "അടുത്ത തിങ്കളാഴ്ച" (next Monday).
  "ഞായറ", "തിങ്കള", "ചൊവ്വ", "ബുധന", "വ്യാഴ", "വെള്ളിയ", "ശനിയ",
  // English words in Malayalam letters: "നെക്സ്റ്റ് വീക്ക്", "നെക്സ്റ്റ് മന്ത്".
  "വീക്ക", "മന്ത", "മൺത",
];

/** "രണ്ടാഴ്ച കഴിഞ്ഞ്" — after two weeks. Only counts when a time unit comes first. */
export const AFTER_MARKER = "കഴിഞ്ഞ";

/**
 * Time units as they survive being fused onto a number: in "രണ്ടാഴ്ച" the
 * leading vowel of "ആഴ്ച" becomes a vowel sign, so match what is left.
 */
export const SPAN_UNITS = ["മാസ", "ഴ്ച", "ദിവസ"];

/** She may use this mid-sentence as a filler, so silence must follow it. */
export const END_TURN = "അത്രേയുള്ളൂ";

export const YES_WORDS = ["അതെ", "ഉവ്വ്"];

const MALAYALAM_RANGE = /[ഀ-ൿ]/;

/** True when the token contains any Malayalam codepoint. */
export function isMalayalam(token: string): boolean {
  return MALAYALAM_RANGE.test(token);
}

/**
 * Dominant language of an utterance, ignoring clinical nouns.
 *
 * Counting raw words gets this wrong: "doctor paranju sugar kooduthal aanu" is a
 * Malayalam sentence carrying English medical nouns, and a plain word count can
 * tip it to English. So English tokens are only counted when they are NOT
 * clinical vocabulary.
 */
const CLINICAL_EN = [
  "sugar", "bp", "pressure", "tablet", "capsule", "doctor", "test", "scan",
  "blood", "diabetes", "mg", "ml", "x-ray", "ecg", "pink", "white",
];

export function dominantLanguage(text: string): "ml" | "en" | "other" {
  const tokens = text.split(/\s+/).filter(Boolean);
  let ml = 0;
  let en = 0;
  for (const raw of tokens) {
    const token = raw.replace(/[.,!?]/g, "").toLowerCase();
    if (!token) continue;
    if (isMalayalam(token)) ml += 1;
    else if (/^[a-z]+$/.test(token) && !CLINICAL_EN.includes(token)) en += 1;
  }
  if (ml === 0 && en === 0) return "other";
  return ml >= en ? "ml" : "en";
}

/**
 * Evens out spelling variants that speech-to-text produces for the same word,
 * so the stems below match. Visually these are the same letters:
 *   - chillu letters written as consonant + virama + ZWJ  → the atomic chillu
 *   - "ൻ്റ" (chillu-n + virama + റ)                     → "ന്റ"  (പ്രഷറിൻ്റെ → പ്രഷറിന്റെ)
 * and one real spelling variant of a status verb:
 *   - നിറുത്ത (stop, colloquial spelling)               → നിർത്ത
 */
export function normalizeMl(text: string): string {
  return text
    .replace(/ന്\u200D/g, "ൻ")
    .replace(/ണ്\u200D/g, "ൺ")
    .replace(/ര്\u200D/g, "ർ")
    .replace(/ല്\u200D/g, "ൽ")
    .replace(/ള്\u200D/g, "ൾ")
    .replace(/ൻ്റ/g, "ന്റ")
    .replace(/നിറുത്ത/g, "നിർത്ത");
}

/** Strips sentence punctuation but keeps Malayalam combining marks intact. */
export function tokenize(sentence: string): string[] {
  return sentence
    .replace(/[.,!?]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Words that mean she is describing how she feels, not what the doctor said:
 * pain, dizziness, breathlessness, vomiting, fever, a fall. Orma never
 * advises on these; it keeps her words and tells the family.
 */
export const SYMPTOM_STEMS = [
  "വേദന", "തലകറക്ക", "ശ്വാസംമുട്ട", "ശ്വാസം മുട്ട", "ഛർദ്ദി", "ശർദ്ദി", "പനി", "ക്ഷീണ",
  "ബോധം", "വീണു", "ചൊറിച്ചിൽ", "നീര്", "നെഞ്ചിടിപ്പ്", "തളർച്ച",
];
export const SYMPTOM_EN = /\b(pain|ache|aches|headache|dizzy|dizziness|faint|fainted|breath|breathless|breathing|vomit|vomiting|fever|fell|fall|bleeding|swelling|swollen|rash|itching|itchy|chest|palpitations|tired|weak|weakness)\b/i;

export function mentionsSymptom(text: string): boolean {
  // "വേദനക്കുള്ള ഗുളിക" (the pain tablet), "വേദന ഉള്ളപ്പോൾ" (when there is pain)
  // name a medicine's purpose or when to take it; they aren't her symptoms.
  const tokens = text.split(/\s+/).map((t) => t.replace(/[.,!?।]+$/, ""));
  // "…ഉണ്ടോ എന്ന് ശ്രദ്ധിക്കണം" (watch whether there is…): the doctor's advice.
  if (/(ശ്രദ്ധിക്ക|നോക്കണം|ഉണ്ടെങ്കിൽ|വന്നാൽ)/.test(text) && !/(എനിക്ക്|ഇന്നലെ മുതൽ|ഉണ്ട്\.?$)/.test(text)) return false;
  const ml = tokens.some((t, i) => {
    if (!SYMPTOM_STEMS.some((s) => t.includes(s))) return false;
    if (/(ക്കുള്ള|യ്ക്കുള്ള|ിനുള്ള|ക്ക്|യ്ക്ക്|ിന്റെ)$/.test(t)) return false;
    if (tokens.slice(i + 1, i + 3).some((n) => /^(ഉള്ളപ്പോൾ|ഉള്ളപ്പൊ|വരുമ്പോൾ|ഉണ്ടെങ്കിൽ|വന്നാൽ)/.test(n))) return false;
    return true;
  });
  if (ml) return true;
  if (!SYMPTOM_EN.test(text)) return false;
  const purpose = /\b(for|if|when|whenever|in case of)\s+(there is\s+|there's\s+|i have\s+|you have\s+|she has\s+|i get\s+|you get\s+)?(a\s+|an\s+)?(pain|fever|headache|vomiting|cold|cough)|\b(pain|fever|headache)\s+(tablet|pill|medicine|comes|is there)/i;
  // "The doctor told me to watch for symptoms such as breathing issues": advice, not how she feels.
  const advice = /\b(keep an eye|watch (out )?for|look out for|if any|may come|such as|in case|doctor (said|told|asked))\b/i;
  const personal = /\b(i have|i feel|i'm|i am|feeling|since)\b/i.test(text);
  return personal || (!purpose.test(text) && !advice.test(text));
}

/** "ഒന്നുകൂടി പറയാമോ?", "എന്താ? മനസ്സിലായില്ല", "repeat that": she wants the question again. */
const REPEAT_LEAD = new Set(["hello", "hmm", "hm", "oh", "orma", "arma", "urma", "norma", "ormaa", "dear", "ആ", "ഓ", "അമ്മേ", "മോളേ", "മോളെ", "ഹലോ", "ഉം", "ഓർമ്മ", "ഓർമ"]);
const REPEAT_TAIL = new Set(["dear", "please", "orma", "arma", "urma", "norma", "ormaa", "മോളേ", "മോളെ", "കേട്ടോ", "ഓർമ്മ", "ഓർമ"]);
const REPEAT_CORE = new RegExp(
  "^(" +
    [
      // English: the whole reply is the request, nothing else follows.
      "(sorry |excuse me |pardon me )?(what|huh|sorry|pardon|pardon me|excuse me|come again|again|what again)",
      "(sorry |excuse me )?what (was that|did you (say|ask|just say)|is it|did you)",
      "(sorry |hello )?(can|could|will) you (please )?(say|repeat) (that|it)( again| slowly| once more)?",
      "(please )?(say|repeat) (that|it) (again|slowly|once more)",
      "(can you |please )?(say it|speak|talk) (slowly|slower|louder|again)",
      "(say|speak) (slowly|slower|louder)",
      "slowly",
      "(sorry |hello )?i (can't|cannot|can not|couldn't|didn't|did not) (hear|catch|get|understand)( you| that| it| what you said| what you asked)?",
      "(sorry )?(didn't|did not|couldn't) (hear|catch|get|understand)( you| that| it)?",
      "(please )?repeat( that| it| again| the question)?",
      "can you repeat( that| it| the question)?",
      "(say it |tell me )?(once more|one more time)",
      "again please",
      "hello what",
      "not clear",
      // Malayalam.
      "എന്താ|എന്ത്|എന്തോ|എന്താന്ന്|എന്തുവാ|എന്നാ",
      "(എന്താ|എന്ത്) (പറഞ്ഞേ|പറഞ്ഞത്|പറഞ്ഞു|ചോദിച്ചേ|ചോദിച്ചത്|കേട്ടില്ല)",
      "(എന്ത് )?കേട്ടില്ല|ഒന്നും കേട്ടില്ല|ശരിക്ക് കേട്ടില്ല",
      "പതുക്കെ (പറയൂ|പറ|പറയാമോ|പറയുമോ)",
      "(പിന്നെയും|ഒന്നുകൂടി|ഒന്നൂടെ|ഒന്നൂടി|ഒന്നു കൂടി|ഒന്നുകൂടെ)( ഒന്ന്)?( പതുക്കെ)?( (പറ|പറയൂ|പറയാമോ|പറയുമോ|പറഞ്ഞേ|ചോദിക്കൂ|ചോദിക്കാമോ))?",
      "((എനിക്ക്|ഒന്നും|ചോദിച്ചത്|പറഞ്ഞത്) )?(മനസ്സിലായില്ല|മനസിലായില്ല)േ?",
      // Manglish.
      "manassilayilla|manasilayilla|enthaa?|entha|enthu|kettilla|onnu koodi( parayamo| parayu| para)?|onnoode( parayamo)?|pathukke parayu",
    ].join("|") +
    ")$",
  "i",
);

/** "എന്താ?", "Sorry dear, can you say it slowly?": she wants the question again.
 *  Only when the reply is nothing but the request. "Repeat the blood test" or
 *  "one more time at night" carries an answer, so it is not a repeat. */
export function isRepeatRequest(text: string): boolean {
  let words = text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[.,!?।…]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.join(" ") === "sorry dear") return true;
  // "sorry dear" up front is a vocative, not the request.
  for (let changed = true; changed && words.length > 1; ) {
    changed = false;
    if (words[0] === "sorry" && words[1] === "dear") { words = words.slice(2); changed = true; continue; }
    if (REPEAT_LEAD.has(words[0]) || /^h+m+$/.test(words[0])) { words = words.slice(1); changed = true; continue; }
    if (REPEAT_TAIL.has(words[words.length - 1])) { words = words.slice(0, -1); changed = true; }
  }
  if (!words.length) return false;
  if (words.join(" ") === "sorry dear") return true;
  const t = words.join(" ");
  if (REPEAT_LEAD.has(t) && !["hello", "ഹലോ"].includes(t)) return false; // a bare "ആ" is a yes
  if (t === "hello" || t === "ഹലോ") return true;
  if (REPEAT_CORE.test(t)) return true;
  // Two requests in a row: "എന്താ? മനസ്സിലായില്ല", "what? I didn't hear".
  for (let i = 1; i < words.length; i++) {
    if (REPEAT_CORE.test(words.slice(0, i).join(" ")) && REPEAT_CORE.test(words.slice(i).join(" "))) return true;
  }
  return false;
}

/** Taken once a week, or only when needed: no daily "how many times?" and no daily reminder. */
export function whenKind(text: string): "weekly" | "as_needed" | null {
  if (/(ആഴ്ചയിൽ|ആഴ്ചയില്|once a week|weekly|every week)/i.test(text)) return "weekly";
  if (/(ആവശ്യമുള്ളപ്പോൾ|ഉള്ളപ്പോൾ|ഉള്ളപ്പൊ|വരുമ്പോൾ|when needed|as needed|if needed|sos|when (there is |there's )?(a |an )?(pain|fever|headache))/i.test(text)) return "as_needed";
  return null;
}

/** Parts of a tablet: "ഒന്നര" (one and a half), "കാൽ" (quarter). Always a dose. */
export const FRACTIONS = ["ഒന്നര", "രണ്ടര", "മുക്കാൽ", "കാൽ"];

/** Answers that carry nothing to keep: yes, no, I don't know, a hum. */
const FILLER_WORDS = ["ആ", "ഓക്കേ", "ശരി", "ഹ്മ്മ്", "ഉം", "അതെ", "ഉവ്വ്", "ok", "okay", "hmm", "yes", "yeah", "oh"];

export function isFiller(text: string): boolean {
  const t = text.trim().replace(/[.,!?।]+/g, "").toLowerCase();
  if (t.replace(/\s/g, "").length < 3) return true;
  // "ആ ഓക്കേ", "ok ok": nothing but sounds of agreement.
  if (t.split(/\s+/).every((w) => FILLER_WORDS.includes(w))) return true;
  return [
    "അതെ", "ഉവ്വ്", "ഇല്ല", "ശരി", "ഹ്മ്മ്", "ആ", "എനിക്കറിയില്ല", "അറിയില്ല", "ഓർമ്മയില്ല",
    "yes", "no", "ok", "okay", "hmm", "i don't know", "dont know", "i dont know", "not sure",
  ].includes(t);
}

/** A colour said on its own, or with "and": "വെള്ളയും" → "വെള്ള", "പിങ്കും" → "പിങ്ക്". */
export function colourOf(token: string): string | null {
  if (COLOURS.includes(token)) return token;
  const base = token.replace(/(യും|ും)$/, "");
  if (base === token) return null;
  if (COLOURS.includes(base)) return base;
  if (COLOURS.includes(`${base}്`)) return `${base}്`;
  return null;
}

/** Words that point at a tablet without naming it: "ഈ capsule" (this), "ആ ഗുളിക" (that). */
export const POINTERS = ["ഈ", "ആ"];

/** English words for what she said she feels, for the family. Deterministic: no translator. */
const SYMPTOM_LABELS: Array<[string, string]> = [
  ["നെഞ്ചുവേദന", "chest pain"], ["നെഞ്ചു വേദന", "chest pain"], ["തലവേദന", "headache"], ["വയറുവേദന", "stomach pain"],
  ["വേദന", "pain"], ["തലകറക്ക", "dizziness"], ["ശ്വാസംമുട്ട", "breathlessness"], ["ശ്വാസം മുട്ട", "breathlessness"],
  ["ഛർദ്ദി", "vomiting"], ["ശർദ്ദി", "vomiting"], ["പനി", "fever"], ["ക്ഷീണ", "tiredness"], ["ബോധം", "fainting"],
  ["വീണു", "a fall"], ["ചൊറിച്ചിൽ", "itching"], ["നീര്", "swelling"], ["നെഞ്ചിടിപ്പ്", "palpitations"], ["തളർച്ച", "weakness"],
];
export function symptomLabels(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  for (const [stem, en] of SYMPTOM_LABELS) {
    if (rest.includes(stem)) {
      if (!out.includes(en)) out.push(en);
      rest = rest.split(stem).join(" ");
    }
  }
  return out;
}
/** A hum or a sound, not words: "ഉം", "hmm", "ആ". Treated like silence. */
export function isNoise(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[.,!?।…]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return true;
  return t.split(" ").every((w) => /^(ഉം+|ഹും+|ഹ്മ്+|ഹ്(മ്)+|മ്+|ആ+|ഓ+|ഏ+|അ+|ഹാ+|h+m+|m+|mm+|uh+|um+|ah+|oh+|eh+|er+|hm+)$/.test(w));
}
