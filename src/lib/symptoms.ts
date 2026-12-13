/**
 * What she says about how she feels, read into plain labels, a level of
 * urgency and a one-line summary for the doctor.
 *
 * Symptoms, never diseases: "swollen ankles", not "heart failure". Orma gives
 * no medical advice and never suggests a cause.
 *
 * Levels follow published warning-sign lists (American Heart Association heart
 * attack signs, BE FAST for stroke, CDC/MedlinePlus for low blood sugar,
 * Cleveland Clinic / Mayo Clinic for a hypertensive crisis at 180/120):
 *  - now:   family told at once, and she is told to call her doctor or 108;
 *  - today: family told the same day;
 *  - note:  kept for the doctor.
 *
 * Deterministic: no model, same answer every time, runs with no key.
 */

import { isEnglishText } from "./englishInput";

export type Level = "now" | "today" | "note";
export type Reading = { kind: "sugar" | "bp"; value: string; flag: "very high" | "high" | "low" | "very low" | null };

type Rule = { label: string; level: Level; en?: RegExp; ml?: string[]; raw?: boolean };

/**
 * Order matters: specific before general ("chest pain" before "pain"), and a
 * matched phrase is removed so it isn't counted twice.
 * `raw: true` rules are matched before "no …"/"not …" is stripped, because the
 * "not" is part of the symptom ("not passing urine", "can't lift my arm").
 */
const RULES: Rule[] = [
  // ── Now ──────────────────────────────────────────────────────────────
  { label: "chest pain", level: "now", en: /\bchest (pain|pains|tight(ness)?|pressure|heavy|heaviness|discomfort|squeez\w*|hurts?|ache)|(pain|tightness|pressure|heaviness|discomfort) (in|on) (my |the )?chest|heavy feeling in (my |the )?chest|chest (feels|is|was) (heavy|tight|tighter|painful|squeezed|burning)|burning (in|on) (my |the )?chest\b/i, ml: ["നെഞ്ചുവേദന", "നെഞ്ച് വേദന", "നെഞ്ചു വേദന", "നെഞ്ചിൽ വേദന", "നെഞ്ചിന് ഭാരം", "നെഞ്ചിൽ ഭാരം", "നെഞ്ച് വിങ്ങൽ"] },
  { label: "breathlessness", level: "now", raw: true, en: /\b(can'?t breathe|couldn'?t breathe|cannot breathe|unable to breathe|not able to breathe)\b/i, ml: ["ശ്വാസം കിട്ടുന്നില്ല"] },
  { label: "breathlessness", level: "now", en: /\b(breathless(ness)?|short of breath|shortness of breath|hard to breathe|difficult(y)? (in )?breathing|trouble breathing|breathing (problems?|difficult(y|ies)|issues?|troubles?)|breathing was (hard|difficult)|gasping|wheez\w*|out of breath)\b/i, ml: ["ശ്വാസംമുട്ട", "ശ്വാസം മുട്ട", "ശ്വാസം കിട്ടാൻ", "ശ്വാസതടസ്സം", "കിതപ്പ്", "കിതയ്ക്കുന്നു"] },
  { label: "left arm pain", level: "now", en: /\b(left (arm|shoulder)( pain| ache|s? hurts?| is paining)?|pain in (my |the )?left (arm|shoulder))\b/i, ml: ["ഇടത് കൈ", "ഇടതു കൈ", "ഇടത്തെ കൈ", "ഇടത്തേ കൈ", "ഇടത് തോൾ"] },
  { label: "jaw pain", level: "now", en: /\b(jaw (pain|ache|hurts|is paining)|pain in (my |the )?jaw|(arm|shoulder|neck) and jaw|\band (my |the )?jaw)\b/i, ml: ["താടിയെല്ല് വേദന", "താടി വേദന"] },
  { label: "fainting", level: "now", en: /\b(faint(ed)?|passed out|blacked out|black ?out|lost consciousness|collapsed|became unconscious)\b/i, ml: ["ബോധം പോയി", "ബോധം കെട്ടു", "ബോധക്കേട്", "ബോധം മറഞ്ഞു", "തലകറങ്ങി വീണു"] },
  { label: "a fall", level: "now", en: /\b(fell( down)?|had a fall|(a|the) fall|slipped and fell|slipped|tripped)\b/i, ml: ["വീണു", "വഴുതി", "തെന്നി വീണു"] },
  { label: "face drooping", level: "now", en: /\b(face (is |was |went )?(droop\w*|crooked|twisted|numb|uneven|slanted)|(droop\w*|crooked|uneven) (face|smile)|mouth (is |went )?(crooked|twisted|slanted))\b/i, ml: ["മുഖം കോടി", "മുഖം ഒരു വശത്തേക്ക്", "വായ കോടി", "ചുണ്ട് കോടി"] },
  { label: "slurred speech", level: "now", raw: true, en: /\b(slurr\w* (speech|words)|speech (is |was )?slurr\w*|can'?t speak (properly|clearly)|couldn'?t speak|words (are |were )?not coming|trouble (speaking|talking)|tongue (is )?heavy|talking funny)\b/i, ml: ["സംസാരം കുഴ", "നാക്ക് കുഴ", "വാക്ക് കിട്ടുന്നില്ല", "സംസാരിക്കാൻ പറ്റുന്നില്ല"] },
  { label: "weakness on one side", level: "now", raw: true, en: /\b(one side (of my body )?(is |went |feels )?(weak|numb|heavy)|(right|left) side (is |went |feels )?(weak|numb)|can'?t (lift|move|raise) (my )?((right|left) )?(arm|leg|hand)|(arm|leg|hand) (went |is |feels )?(numb|dead|weak) suddenly|sudden(ly)? (numb|weak))\b/i, ml: ["ഒരു വശം തളർന്നു", "ഒരു വശം മരവിച്ചു", "കൈ പൊക്കാൻ പറ്റുന്നില്ല", "കാൽ അനക്കാൻ പറ്റുന്നില്ല", "ഒരു ഭാഗം തളർ"] },
  { label: "sudden vision loss", level: "now", raw: true, en: /\b(suddenly (can'?t see|blind|lost (my )?vision)|lost (my )?vision|can'?t see (from|out of) (one|my (left|right)) eye|sudden (blurred|double|loss of) vision|double vision|seeing double)\b/i, ml: ["കാഴ്ച പോയി", "പെട്ടെന്ന് കാണാൻ പറ്റുന്നില്ല", "രണ്ടായി കാണുന്നു"] },
  { label: "sudden loss of balance", level: "now", en: /\b(sudden(ly)? (lost (my )?balance|loss of balance|can'?t walk)|lost my balance suddenly|can'?t stand (up )?(straight)?)\b/i, ml: ["ബാലൻസ് പോയി", "നിൽക്കാൻ പറ്റുന്നില്ല"] },
  { label: "confusion", level: "now", raw: true, en: /\b(confused|confusion|disoriented|not making sense|don'?t know where i am|forgot where i (am|was))\b/i, ml: ["എവിടെയാണെന്ന് അറിയുന്നില്ല", "ആശയക്കുഴപ്പം"] },
  { label: "seizure", level: "now", en: /\b(seizures?|fits|convulsions?|jerking)\b/i, ml: ["അപസ്മാരം", "ഫിറ്റ്സ്", "ജന്നി"] },
  { label: "serious bleeding", level: "now", en: /\b(vomit\w* blood|blood in (my )?(vomit|stool|stools|motion|urine|cough|sputum)|black (stool|stools|motion)|cough\w* (up )?blood|bleeding (a lot|heavily|won'?t stop|not stopping)|heavy bleeding)\b/i, ml: ["രക്തം ഛർദ്ദി", "ചോര ഛർദ്ദി", "മലത്തിൽ രക്തം", "മലത്തിൽ ചോര", "കറുത്ത മലം", "ചുമയ്ക്കുമ്പോൾ ചോര", "ചോര നിൽക്കുന്നില്ല"] },
  { label: "worst-ever headache", level: "now", en: /\b(worst headache|sudden (severe|bad|terrible) headache|headache like never before)\b/i, ml: ["ഇതുവരെ ഇല്ലാത്ത തലവേദന"] },

  // ── Today ────────────────────────────────────────────────────────────
  { label: "not passing urine", level: "today", raw: true, en: /\b(not (passing|peeing|urinating)|can'?t (pass urine|pee|urinate)|no urine|very little urine|less urine)\b/i, ml: ["മൂത്രം പോകുന്നില്ല", "മൂത്രം കുറവ്", "മൂത്രം പോകാൻ പറ്റുന്നില്ല"] },
  { label: "burning urine", level: "today", en: /\b(burning (while |when )?(passing urine|peeing|urinating|urine)|pain (while |when )?(passing urine|peeing|urinating)|urine (is )?burning)\b/i, ml: ["മൂത്രത്തിൽ എരിച്ചിൽ", "മൂത്രമൊഴിക്കുമ്പോൾ എരിച്ചിൽ", "മൂത്രം ഒഴിക്കുമ്പോൾ വേദന"] },
  { label: "not eating or drinking", level: "today", raw: true, en: /\b(not (eating|drinking) (anything|at all)|haven'?t eaten (anything|since)|can'?t (eat|drink) anything|nothing to eat since)\b/i, ml: ["ഒന്നും കഴിക്കാൻ പറ്റുന്നില്ല", "ഒന്നും കഴിച്ചില്ല", "വെള്ളം പോലും കുടിക്കാൻ"] },
  { label: "fever", level: "today", en: /\b(fever|feverish|high temperature|temperature (is )?high|running (a )?temperature|chills?|shivering)\b/i, ml: ["പനി", "കുളിര്", "വിറയലോടെ"] },
  { label: "vomiting", level: "today", en: /\b(vomit\w*|threw up|throwing up|puk\w*)\b/i, ml: ["ഛർദ്ദി", "ശർദ്ദി", "ഛർദ്ദിച്ചു", "ശർദ്ദിച്ചു"] },
  { label: "loose motions", level: "today", en: /\b(loose motions?|diarrh?o?ea|diarrhea|running stomach|stomach (is )?upset with motions)\b/i, ml: ["വയറിളക്കം", "വയറ് ഇളകുന്നു", "ലൂസ് മോഷൻ"] },
  { label: "swelling", level: "today", en: /\b(swell\w*|swollen|puffy|puffiness|edema|oedema)\b/i, ml: ["നീര്", "നീരുണ്ട്", "നീർക്കെട്ട്", "വീങ്ങി"] },
  { label: "palpitations", level: "today", en: /\b(palpitations?|heart (is |was )?(racing|pounding|beating (very )?(fast|hard|irregularly))|heartbeat (is |was )?(fast|irregular)|fluttering in (my |the )?chest)\b/i, ml: ["നെഞ്ചിടിപ്പ്", "ഹൃദയമിടിപ്പ് കൂടി", "പട പട"] },
  { label: "blurred vision", level: "today", en: /\b(blur\w* vision|vision (is |was )?blur\w*|eyes? (are |is )?blurr\w*|can'?t see (clearly|properly))\b/i, ml: ["കാഴ്ച മങ്ങൽ", "കാഴ്ച മങ്ങി", "കണ്ണ് മങ്ങുന്നു", "കണ്ണ് മങ്ങി"] },
  { label: "nosebleed", level: "today", en: /\b(nose ?bleed\w*|bleeding (from|in) (my |the )?nose|nose (is |was )?bleeding)\b/i, ml: ["മൂക്കിൽ നിന്ന് ചോര", "മൂക്കിൽ നിന്ന് രക്തം", "മൂക്കിൽ ചോര"] },
  { label: "bleeding", level: "today", en: /\b(bleed\w*|blood)\b/i, ml: ["രക്തം", "ചോര"] },
  { label: "shaking", level: "today", en: /\b(shak(ing|y|iness)|trembl\w*|tremors?|hands? (are |is )?shaking)\b/i, ml: ["വിറയൽ", "കൈ വിറ", "വിറയ്ക്കുന്നു"] },
  { label: "sweating", level: "today", en: /\b(cold sweat\w*|sweat\w*|clammy)\b/i, ml: ["വിയർപ്പ്", "വിയർക്കുന്നു", "വിയർത്തു", "തണുത്ത വിയർപ്പ്"] },

  // ── Note ─────────────────────────────────────────────────────────────
  { label: "dizziness", level: "note", en: /\b(dizz\w*|giddy|giddiness|light ?headed\w*|head (is |was )?spinning|room (is )?spinning|vertigo)\b/i, ml: ["തലകറക്ക", "തല ചുറ്റുന്നു", "തലചുറ്റൽ"] },
  { label: "headache", level: "note", en: /\b(headaches?|head ?ache|head (pain|hurts|is paining)|pain in (my |the )?head|migraine)\b/i, ml: ["തലവേദന", "തല വേദന"] },
  { label: "breathing at night", level: "note", en: /\b(wake up (at night )?(gasping|breathless)|need (more )?pillows to breathe)\b/i },
  { label: "cough", level: "note", en: /\b(cough\w*)\b/i, ml: ["ചുമ"] },
  { label: "cold", level: "note", en: /\b(runny nose|blocked nose|sneez\w*|common cold|a cold|sore throat|throat pain|and cold|cold and|having cold|have cold)\b/i, ml: ["ജലദോഷം", "മൂക്കൊലിപ്പ്", "തൊണ്ടവേദന", "തുമ്മൽ"] },
  { label: "acidity", level: "note", en: /\b(acidity|heartburn|gas(tric)?( trouble| problem)?|bloat\w*|indigestion|burping|sour (taste|belching))\b/i, ml: ["നെഞ്ചെരിച്ചിൽ", "ഗ്യാസ്", "പുളിച്ചുതികട്ടൽ", "ദഹനക്കേട്", "വയർ വീർത്ത"] },
  { label: "constipation", level: "note", raw: true, en: /\b(constipat\w*|no motion|hard stools?|not passing stools?|motion (is )?not (coming|passing|happening)|motions? not clear)\b/i, ml: ["മലബന്ധം", "വയറ്റിൽ നിന്ന് പോകുന്നില്ല"] },
  { label: "nausea", level: "note", en: /\b(nause\w*|feel(ing)? like vomiting|queasy)\b/i, ml: ["ഓക്കാനം", "ഛർദ്ദിക്കാൻ വരുന്നു"] },
  { label: "tiredness", level: "note", en: /\b(tired(ness)?|tiring|weak(ness)?|no energy|exhausted|fatigue\w*|drowsy|sleepy|lethargic)\b/i, ml: ["ക്ഷീണ", "തളർച്ച", "ഉന്മേഷമില്ല"] },
  { label: "poor sleep", level: "note", raw: true, en: /\b(can'?t sleep|couldn'?t sleep|not able to sleep|unable to sleep|no sleep|not sleeping|sleepless|insomnia|trouble sleeping|didn'?t sleep|waking up (at night|often))\b/i, ml: ["ഉറക്കമില്ല", "ഉറക്കം കിട്ടുന്നില്ല", "ഉറങ്ങാൻ പറ്റുന്നില്ല", "ഉറക്കം ഇല്ല"] },
  { label: "poor appetite", level: "note", raw: true, en: /\b(no appetite|not hungry|lost (my )?appetite|don'?t feel like eating|eating less)\b/i, ml: ["വിശപ്പില്ല", "വിശപ്പ് ഇല്ല", "വിശപ്പ് കുറവ്"] },
  { label: "very thirsty", level: "note", en: /\b(very thirsty|thirsty all the time|always thirsty|excessive thirst|dry mouth)\b/i, ml: ["ദാഹം കൂടുതൽ", "എപ്പോഴും ദാഹം", "വായ വരളുന്നു"] },
  { label: "passing urine often", level: "note", en: /\b(peeing (a lot|often|frequently)|passing urine (often|frequently|a lot)|frequent urination|urinating (often|a lot)|going to the toilet (often|a lot))\b/i, ml: ["മൂത്രം കൂടുതൽ", "ഇടക്കിടെ മൂത്രം", "കൂടെക്കൂടെ മൂത്രം"] },
  { label: "numbness or tingling", level: "note", en: /\b(numb(ness)?|tingl\w*|pins and needles|burning (in my )?feet|feet (are )?burning)\b/i, ml: ["തരിപ്പ്", "മരവിപ്പ്", "കാൽ എരിച്ചിൽ"] },
  { label: "stiffness", level: "note", en: /\b(stiff(ness)?|can'?t bend)\b/i, ml: ["പിടുത്തം", "മുറുക്കം"] },
  { label: "rash or itching", level: "note", en: /\b(rash(es)?|itch\w*|hives|red spots|skin (is )?red)\b/i, ml: ["ചൊറിച്ചിൽ", "തടിപ്പ്", "ചുവന്ന പാട്"] },
  { label: "feeling low", level: "note", en: /\b(feeling (low|sad|lonely|depressed|down)|i'?m (sad|lonely)|no interest|crying)\b/i, ml: ["സങ്കടം", "ഒറ്റപ്പെട്ട", "മനസ്സിന് സുഖമില്ല"] },
  { label: "worry", level: "note", en: /\b(anxious|anxiety|worried|tense|restless|panic\w*)\b/i, ml: ["പേടി", "ടെൻഷൻ", "ആധി"] },
  { label: "forgetfulness", level: "note", en: /\b(forget(ting|ful(ness)?)|memory (is )?(weak|bad|poor)|can'?t remember)\b/i, ml: ["മറവി", "ഓർമ്മക്കുറവ്"] },
];

/** Body parts for "X pain": "knee pain", "back pain". */
const PAIN_PARTS_EN = ["knee", "knees", "back", "lower back", "leg", "legs", "joint", "joints", "stomach", "tummy", "belly", "abdomen", "neck", "shoulder", "shoulders", "hip", "hips", "foot", "feet", "ankle", "ankles", "heel", "tooth", "teeth", "ear", "eye", "eyes", "hand", "hands", "arm", "arms", "wrist", "finger", "fingers", "body", "calf", "thigh", "side", "waist"];
const PART_LABEL: Record<string, string> = { knees: "knee", legs: "leg", joints: "joint", tummy: "stomach", belly: "stomach", abdomen: "stomach", shoulders: "shoulder", hips: "hip", feet: "foot", ankles: "ankle", teeth: "tooth", eyes: "eye", hands: "hand", arms: "arm", fingers: "finger", "lower back": "back", waist: "back" };
const PAIN_ML: Array<[string, string]> = [
  ["കാൽമുട്ട്", "knee pain"], ["മുട്ടുവേദന", "knee pain"], ["മുട്ട് വേദന", "knee pain"], ["നടുവേദന", "back pain"], ["നടു വേദന", "back pain"],
  ["കാലുവേദന", "leg pain"], ["കാൽ വേദന", "leg pain"], ["കാല് വേദന", "leg pain"], ["വയറുവേദന", "stomach pain"], ["വയറ് വേദന", "stomach pain"], ["വയറ്റിൽ വേദന", "stomach pain"],
  ["പല്ലുവേദന", "tooth pain"], ["പല്ല് വേദന", "tooth pain"], ["സന്ധിവേദന", "joint pain"], ["സന്ധി വേദന", "joint pain"], ["കഴുത്തുവേദന", "neck pain"], ["കഴുത്ത് വേദന", "neck pain"],
  ["തോൾവേദന", "shoulder pain"], ["തോള് വേദന", "shoulder pain"], ["ചെവിവേദന", "ear pain"], ["ചെവി വേദന", "ear pain"], ["കണ്ണുവേദന", "eye pain"], ["കൈവേദന", "hand pain"], ["കൈ വേദന", "hand pain"], ["ദേഹം വേദന", "body pain"], ["ശരീരവേദന", "body pain"],
];

/** "I didn't fall", "no chest pain", "not dizzy": the "not" means she doesn't have it. */
const NEG_EN = /\b(no|not|without|never|didn'?t|don'?t|doesn'?t|haven'?t|hasn'?t|wasn'?t|isn'?t|aren'?t|nor)\s+(have\s+|had\s+|feel\s+|any\s+|a\s+|much\s+)*([a-z']+)(\s+(pain|ache|aches|issues?|problems?))?/gi;
/** Malayalam phrases where the "not" is the symptom itself. */
const ML_NEG_KEEP = /(ഉറക്കമില്ല|വിശപ്പില്ല|പോകുന്നില്ല|കിട്ടുന്നില്ല|പറ്റുന്നില്ല|ഉന്മേഷമില്ല|നിൽക്കുന്നില്ല|അറിയുന്നില്ല|സുഖമില്ല|ഉറക്കം ഇല്ല|വിശപ്പ് ഇല്ല)/;

function painLabelsEn(text: string, have: string[]): string[] {
  const out: string[] = [];
  const parts = PAIN_PARTS_EN.join("|").replace(/ /g, "\\s");
  const re1 = new RegExp(`\\b(left |right |both |my |the |lower |upper )*(${parts})\\s(?:(?:is|are|was|were|keeps|keep)\\s)?(pain|pains|ache|aches|aching|hurts?|hurting|paining|sore|cramps?)\\b`, "gi");
  // "neck and shoulder pain": both parts.
  const re3 = new RegExp(`\\b(${parts})\\sand\\s(?:my\\s)?(${parts})\\s(pain|pains|ache|aches|hurts?|paining)\\b`, "gi");
  for (const m of text.matchAll(re3)) out.push(`${PART_LABEL[m[1].toLowerCase()] ?? m[1].toLowerCase()} pain`);
  const re2 = new RegExp(`\\b(pain|ache|aching|hurting)\\s(in|on)\\s(my |the |both |left |right |lower )*(${parts})\\b`, "gi");
  for (const m of text.matchAll(re1)) out.push(`${PART_LABEL[m[2].toLowerCase()] ?? m[2].toLowerCase()} pain`);
  for (const m of text.matchAll(re2)) out.push(`${PART_LABEL[m[4].toLowerCase()] ?? m[4].toLowerCase()} pain`);
  if (out.length === 0 && /\b(pain|pains|ache|aches|aching|hurts|hurting|sore|paining)\b/i.test(text) && !have.some((h) => /pain|headache/.test(h))) out.push("pain");
  return [...new Set(out)].filter((l) => !have.includes(l) && !(l === "arm pain" && have.includes("left arm pain")) && !(l === "shoulder pain" && have.includes("left arm pain")) && !(l === "body pain" && have.includes("tiredness") && false));
}

/** Labels and their levels for one piece of text. */
/** "The tablet fell", "rain fell", "my grandson fell", "chest pain is gone now": not her warning sign. */
function dropNotHers(text: string): string {
  return text
    .replace(/\b(the |my |a |her |his )?(tablets?|pills?|medicines?|capsules?|glasses|spectacles|specs|rain|leaves?|leaf|phone|cup|glass|bottle|book|remote|keys?|plate|it|they|things?|grandson|granddaughter|grandchild|son|daughter|child|kid|baby|husband|cat|dog|boy|girl|neighbou?r)\b(?:(?!\b(?:i|me|myself)\b)[^.!?,]){0,20}?\b(fell|falls|has fallen|had a fall|slipped)\b[^.!?,]*/gi, " ")
    .replace(/\b(my |the )?[a-z ]{1,30}? (is|has|was|went) (now |all |completely )?(gone|over|settled|better|cleared|stopped|away)\b( now)?/gi, " ")
    .replace(/(ഗുളിക|ഗുളിഗ|കണ്ണട|മോൻ|മോൾ|മകൻ|മകൾ|കുട്ടി|പേരക്കുട്ടി|ഫോൺ|ഇല|മഴ|ഗ്ലാസ്|കുപ്പി|പൂച്ച|പട്ടി)\S*(\s+(?!ഞാൻ)\S+){0,2}?\s+വീണു/g, " ");
}

export function readSymptoms(text: string): Array<{ label: string; level: Level }> {
  text = dropNotHers(text);
  const found: Array<{ label: string; level: Level }> = [];
  const add = (label: string, level: Level) => {
    if (!found.some((f) => f.label === label)) found.push({ label, level });
  };
  if (isEnglishText(text)) {
    // "blood pressure", "blood sugar", "blood test" are not bleeding; the doctor's
    // advice ("watch for chest pain", "if you get dizzy") is not how she feels.
    text = text
      .replace(/\bblood (pressure|sugar|test|report|count)s?\b/gi, "$1")
      // "Dolo only when there is a fever": when to take a tablet, not how she feels.
      .replace(/\b(only )?(when|whenever|if) (there is|there's|you have|you get) (a |an )?(fever|pain|headache|cold|cough)\b/gi, " ")
      .replace(/[^.!?]*\b(watch (out )?for|look out for|keep an eye|if (you|i|she) (get|gets|have|has|feel|feels)|in case (of|you|i)|such as|doctor (said|told|asked) (me |her )?to (watch|look|check))\b[^.!?]*/gi, " ");
    let raw = ` ${text} `;
    let rest = ` ${text} `.replace(NEG_EN, " ");
    for (const r of RULES) {
      if (!r.en) continue;
      const source = r.raw ? raw : rest;
      if (r.en.test(source)) {
        add(r.label, r.level);
        rest = rest.replace(r.en, " ");
        raw = raw.replace(r.en, " ");
      }
    }
    // "bleeding" is the general case: drop it when the serious or nose one is there.
    if (found.some((f) => f.label === "serious bleeding" || f.label === "nosebleed")) {
      const i = found.findIndex((f) => f.label === "bleeding");
      if (i !== -1) found.splice(i, 1);
    }
    for (const l of painLabelsEn(rest, found.map((f) => f.label))) add(l, "note");
    if (/\b(not feeling (that |so |very |too )?(great|good|well)|unwell|feeling (sick|low|off|bad)|not (so |too )?well|under the weather)\b/i.test(text)) add("feeling unwell", "note");
    return found;
  }

  // Malayalam: drop a clause she ends with "not" ("തലവേദന ഇല്ല"), unless the "not" is the symptom.
  const clauses = text.split(/[,.!?।]|\sപക്ഷേ\s|\sപിന്നെ\s/);
  let positive = clauses.filter((c) => !(/(ഇല്ല|ില്ല)\s*$/.test(c.trim()) && !ML_NEG_KEEP.test(c))).join(" , ");
  for (const r of RULES) {
    if (!r.ml) continue;
    const hit = r.ml.find((stem) => positive.includes(stem));
    if (hit) {
      add(r.label, r.level);
      positive = positive.split(hit).join(" ");
    }
  }
  if (found.some((f) => f.label === "serious bleeding" || f.label === "nosebleed")) {
    const i = found.findIndex((f) => f.label === "bleeding");
    if (i !== -1) found.splice(i, 1);
  }
  for (const [stem, label] of PAIN_ML) {
    if (positive.includes(stem)) {
      add(label, "note");
      positive = positive.split(stem).join(" ");
    }
  }
  if (/വേദന/.test(positive) && !found.some((f) => /pain|headache/.test(f.label))) add("pain", "note");
  if (/(സുഖമില്ല|വയ്യ|ഒട്ടും സുഖമില്ല)/.test(text)) add("feeling unwell", "note");
  return found;
}

/** Readings she says aloud: "sugar was 250", "BP 160 by 100", "ഷുഗർ 300". */
export function readReadings(text: string): Reading[] {
  const out: Reading[] = [];
  const sugar = text.match(/(sugar|glucose|ഷുഗർ|പഞ്ചസാര)[^0-9]{0,25}?(\d{2,3})/i);
  if (sugar) {
    const v = Number(sugar[2]);
    // CDC: below 70 mg/dL is low, below 54 severe. 300+ treated as very high for the family.
    const flag = v < 54 ? "very low" : v < 70 ? "low" : v >= 300 ? "very high" : v >= 250 ? "high" : null;
    out.push({ kind: "sugar", value: String(v), flag });
  }
  const bp = text.match(/(bp|b\.p\.|blood pressure|pressure|പ്രഷർ|ബിപി)[^0-9]{0,25}?(\d{2,3})\s*(?:\/|by|over|ബൈ)\s*(\d{2,3})/i) ?? text.match(/\b(\d{2,3})\s*(?:\/|by|over)\s*(\d{2,3})\b(?=[^0-9]*(bp|pressure|പ്രഷർ))/i);
  if (bp) {
    const [sys, dia] = bp.length >= 4 && /\d/.test(bp[3] ?? "") ? [Number(bp[2]), Number(bp[3])] : [Number(bp[1]), Number(bp[2])];
    // Cleveland Clinic / Mayo Clinic: 180/120 or higher is a hypertensive crisis.
    const flag = sys >= 180 || dia >= 120 ? "very high" : sys >= 160 || dia >= 100 ? "high" : sys < 90 || dia < 60 ? "low" : null;
    out.push({ kind: "bp", value: `${sys}/${dia}`, flag });
  }
  return out;
}

export const readingLevel = (r: Reading): Level | null =>
  r.kind === "sugar"
    ? r.flag === "low" || r.flag === "very low" ? "now" : r.flag === "very high" ? "today" : r.flag === "high" ? "note" : null
    : r.flag === "very high" ? "now" : r.flag === "high" || r.flag === "low" ? "today" : null;

/** Details in one sentence, for the summary: when, how bad, settled or not, new, what brings it on. */
export function readDetails(text: string): string[] {
  const d: string[] = [];
  if (isEnglishText(text)) {
    const when = text.match(/\b(?:at |around |from |between )?(\d{1,2}(?::\d{2})?\s*(?:to|-|and)\s*\d{1,2}(?::\d{2})?\s*(?:in the (?:morning|afternoon|evening|night)|am|pm|o'?clock)?)|\b(in the (?:morning|afternoon|evening)|at night|last night|this morning|after lunch|after dinner|at bedtime|early morning)\b/i);
    if (when) d.push((when[1] ?? when[2]).trim().replace(/\s+/g, " "));
    const trig = text.match(/\b(?:when i|while|after|on|whenever i)\s+(walk|walking|climb|climbing|stand|standing|bend|bending|lie down|lying down|eat|eating|get up|getting up|sit|sitting)\b/i);
    if (trig) {
      const v = trig[1].toLowerCase().replace(/ing$/, "").replace(/^lying down$/, "lie down").replace(/^gett?$/, "get");
      const phrase: Record<string, string> = { walk: "when walking", climb: "when climbing stairs", stand: "when standing", bend: "when bending", "lie down": "when lying down", eat: "after eating", "get up": "when getting up", sit: "when sitting", "gett up": "when getting up" };
      d.push(phrase[v] ?? `when ${v}ing`);
    }
    if (/\b(calm(ed)? down|settled|went away|got better|subsided|passed|it'?s gone|okay now|fine now|stopped after|eased)\b/i.test(text)) d.push("settled on its own");
    else if (/\b(still (there|having|hurting|paining)|not going( away)?|continuing|hasn'?t stopped|still)\b/i.test(text)) d.push("still there");
    return d;
  }
  const whenMl = text.match(/(രാവിലെ|ഉച്ചയ്ക്ക്|ഉച്ചക്ക്|വൈകിട്ട്|വൈകുന്നേരം|രാത്രി|ഇന്നലെ രാത്രി)/);
  if (whenMl) d.push(({ രാവിലെ: "in the morning", ഉച്ചയ്ക്ക്: "in the afternoon", ഉച്ചക്ക്: "in the afternoon", വൈകിട്ട്: "in the evening", വൈകുന്നേരം: "in the evening", രാത്രി: "at night", "ഇന്നലെ രാത്രി": "last night" } as Record<string, string>)[whenMl[1]]);
  if (/(നടക്കുമ്പോൾ|പടി കയറുമ്പോൾ|കിടക്കുമ്പോൾ|എഴുന്നേൽക്കുമ്പോൾ)/.test(text)) {
    const m = text.match(/(നടക്കുമ്പോൾ|പടി കയറുമ്പോൾ|കിടക്കുമ്പോൾ|എഴുന്നേൽക്കുമ്പോൾ)/)![1];
    d.push(({ നടക്കുമ്പോൾ: "when walking", "പടി കയറുമ്പോൾ": "when climbing stairs", കിടക്കുമ്പോൾ: "when lying down", എഴുന്നേൽക്കുമ്പോൾ: "when getting up" } as Record<string, string>)[m]);
  }
  if (/(മാറി|കുറഞ്ഞു|ശരിയായി|പോയി)/.test(text) && !/ബോധം പോയി|കാഴ്ച പോയി/.test(text)) d.push("settled on its own");
  else if (/ഇപ്പോഴും/.test(text)) d.push("still there");
  return d;
}

/** "slight", "very bad": how she put it. */
export function readSeverity(text: string): "mild" | "severe" | null {
  if (isEnglishText(text)) {
    if (/\b(very (bad|severe|strong|much|weak)|severe|terrible|unbearable|worst|a lot of|too much|really bad|so much|killing me)\b/i.test(text)) return "severe";
    if (/\b(slight(ly)?|mild|a little|little bit|a bit|small|minor)\b/i.test(text)) return "mild";
    return null;
  }
  if (/(ഭയങ്കര|വല്ലാത്ത|സഹിക്കാൻ പറ്റാത്ത|വല്ലാതെ|കഠിന)/.test(text)) return "severe";
  if (/(ചെറിയ|ചെറുതായി|കുറച്ച്|ലേശം|അല്പം)/.test(text)) return "mild";
  return null;
}

/** New today, or coming back: her words decide. */
export function readOnset(text: string): "new" | "recurring" | null {
  if (isEnglishText(text)) {
    if (/\b(only today|today only|first time|never (had|happened) (it |this )?before|wasn'?t there (before|yesterday)|yesterday it wasn'?t|started today|new today|since today)\b/i.test(text)) return "new";
    if (/\b(again|every day|daily|keeps coming|on and off|comes and goes|now and then|often|since (\d+|a few|two|three|four|five) (days|weeks))\b/i.test(text)) return "recurring";
    return null;
  }
  if (/(ഇന്ന് മാത്രം|ആദ്യമായി|ഇന്നാണ് തുടങ്ങിയത്|ഇന്നലെ ഇല്ലായിരുന്നു)/.test(text)) return "new";
  if (/(വീണ്ടും|ഇടക്കിടെ|ഇടയ്ക്കിടെ|എന്നും|ദിവസവും)/.test(text)) return "recurring";
  return null;
}

const cap = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());
const RANK: Record<Level, number> = { now: 3, today: 2, note: 1 };
export const maxLevel = (ls: Array<Level | null>): Level | null =>
  ls.reduce<Level | null>((best, l) => (l && (!best || RANK[l] > RANK[best]) ? l : best), null);

/**
 * One line for the doctor, built only from what she said:
 * "Breathlessness, 11 to 12 in the morning, settled on its own. Mild left arm or jaw pain. New today."
 */
export function summarise(answers: string[], trend: "better" | "same" | "worse" | null, since: string | null): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  const sentences = answers.flatMap((a) => a.split(/(?<=[.!?।])\s+|\s+then\s+|\s+and then\s+/i)).map((s) => s.trim()).filter(Boolean);
  for (const s of sentences) {
    const labels = readSymptoms(s).map((x) => x.label).filter((l) => !seen.has(l));
    if (labels.length === 0) continue;
    labels.forEach((l) => seen.add(l));
    const sev = readSeverity(s);
    const head = (sev === "mild" ? "Mild " : sev === "severe" ? "Severe " : "") + labels.join(", ");
    parts.push([cap(sev ? head : cap(head)), ...readDetails(s)].join(", ") + ".");
  }
  for (const r of answers.flatMap(readReadings)) {
    parts.push(`${r.kind === "sugar" ? "Sugar" : "BP"} ${r.value}${r.flag ? ` (${r.flag})` : ""}.`);
  }
  const onset = answers.map(readOnset).find(Boolean);
  if (onset === "new") parts.push("New today.");
  else if (onset === "recurring") parts.push("Has come before.");
  // Her Malayalam "since" in plain English for the family and doctor.
  const SINCE_ML: Record<string, string> = { "ഇന്നലെ മുതൽ": "since yesterday", ഇന്നലെ: "since yesterday", "ഇന്ന് രാവിലെ": "since this morning", ഇന്ന്: "today", "രാവിലെ മുതൽ": "since morning", "രാത്രി മുതൽ": "since last night", ഒരാഴ്ച: "for a week", ആഴ്ചയായി: "for weeks" };
  const NUM_ML: Record<string, string> = { രണ്ടു: "two", രണ്ട്: "two", മൂന്നു: "three", മൂന്ന്: "three", നാല്: "four", അഞ്ച്: "five", കുറച്ചു: "a few", കുറച്ച്: "a few" };
  if (since && !isEnglishText(since)) {
    const m = since.match(/^(\S+) ദിവസ/);
    since = SINCE_ML[since] ?? (m && NUM_ML[m[1]] ? `for ${NUM_ML[m[1]]} days` : since);
  }
  const already = parts.join(" ").toLowerCase();
  if (since && onset !== "new" && !already.includes(since.toLowerCase())) {
    parts.push(/^(for|today)/i.test(since) ? `${cap(since)}.` : `Since ${since.replace(/^since /i, "")}.`);
  }
  if (trend) parts.push(trend === "worse" ? "Worse than the day before." : trend === "better" ? "Better than the day before." : "Same as the day before.");
  return parts.join(" ");
}
