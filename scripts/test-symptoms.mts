// Symptom break-test: how elderly people describe how they feel, in English and Malayalam.
// Each case: what she says → labels Orma must find, labels it must NOT find, and the level.
// Levels: now (family + 108), today (family told), note (for the doctor), null (nothing to note).
// Run: npm run test:symptoms
import { buildCheckIn } from "../src/lib/checkin.ts";

type Case = [said: string | string[], must: string[], level: "now" | "today" | "note" | null, not?: string[]];

const EN: Case[] = [
  // Heart (American Heart Association warning signs)
  ["I have chest pain", ["chest pain"], "now"],
  ["There is a tightness in my chest since morning", ["chest pain"], "now"],
  ["My chest feels heavy", ["chest pain"], "now"],
  ["I feel some pressure on my chest when I climb the stairs", ["chest pain"], "now"],
  ["Pain in my chest and it goes to my left arm", ["chest pain", "left arm pain"], "now"],
  ["My left arm is paining since afternoon", ["left arm pain"], "now"],
  ["I have jaw pain and I am sweating", ["jaw pain", "sweating"], "now"],
  ["I broke out in a cold sweat and felt dizzy", ["sweating", "dizziness"], "today"],
  ["My heart is racing", ["palpitations"], "today"],
  ["I get palpitations at night", ["palpitations"], "today"],
  ["My feet are swollen", ["swelling"], "today"],
  ["Ankles are puffy in the evening", ["swelling"], "today"],
  ["I wake up at night gasping", ["breathlessness"], "now"],
  // Breathing
  ["I had some breathing issues in the morning", ["breathlessness"], "now"],
  ["I get short of breath when I walk", ["breathlessness"], "now"],
  ["I couldn't breathe properly last night", ["breathlessness"], "now"],
  ["Shortness of breath since yesterday", ["breathlessness"], "now"],
  ["I am wheezing a lot", ["breathlessness"], "now"],
  ["Cough for three days", ["cough"], "note"],
  ["I am coughing up blood", ["serious bleeding"], "now", ["cough"]],
  ["Sore throat and runny nose", ["cold"], "note"],
  // Stroke (BE FAST)
  ["My face is drooping on one side", ["face drooping"], "now"],
  ["Her mouth went crooked", ["face drooping"], "now"],
  ["My speech is slurred", ["slurred speech"], "now"],
  ["Words are not coming properly", ["slurred speech"], "now"],
  ["I can't lift my right arm", ["weakness on one side"], "now"],
  ["My left side feels weak suddenly", ["weakness on one side"], "now"],
  ["I suddenly can't see from one eye", ["sudden vision loss"], "now"],
  ["I am seeing double", ["sudden vision loss"], "now"],
  ["I suddenly lost my balance", ["sudden loss of balance"], "now"],
  ["I feel confused, I don't know where I am", ["confusion"], "now"],
  ["Worst headache of my life", ["worst-ever headache"], "now", ["headache"]],
  // Falls and fainting
  ["I fell in the bathroom", ["a fall"], "now"],
  ["I slipped near the stairs", ["a fall"], "now"],
  ["I fainted this morning", ["fainting"], "now"],
  ["I blacked out for a minute", ["fainting"], "now"],
  ["I had fits yesterday", ["seizure"], "now"],
  // Diabetes (CDC / MedlinePlus low sugar signs)
  ["My sugar was 250 this morning", [], "note"],
  ["Sugar came 320", [], "today"],
  ["My sugar is 60 and I am shaking", ["shaking"], "now"],
  ["Sugar 45, sweating a lot", ["sweating"], "now"],
  ["I feel shaky and sweaty", ["shaking", "sweating"], "today"],
  ["Very thirsty all the time", ["very thirsty"], "note"],
  ["I am peeing a lot at night", ["passing urine often"], "note"],
  ["Tingling in my feet", ["numbness or tingling"], "note"],
  ["Burning in my feet at night", ["numbness or tingling"], "note"],
  // Blood pressure (180/120 crisis)
  ["My BP was 190 by 110", [], "now"],
  ["BP is 165/95", [], "today"],
  ["Blood pressure 130 over 80", [], null],
  ["BP 85/55 and I feel dizzy", ["dizziness"], "today"],
  ["I had a nosebleed", ["nosebleed"], "today", ["bleeding"]],
  ["Headache and dizziness since morning", ["headache", "dizziness"], "note"],
  ["Severe headache since yesterday", ["headache"], "today"],
  ["My vision is blurry", ["blurred vision"], "today"],
  // Kidney and urine
  ["I am not passing urine since morning", ["not passing urine"], "today"],
  ["Very little urine today", ["not passing urine"], "today"],
  ["Burning when passing urine", ["burning urine"], "today"],
  ["Blood in my urine", ["serious bleeding"], "now"],
  // Stomach
  ["Loose motions since yesterday", ["loose motions"], "today"],
  ["I vomited twice", ["vomiting"], "today"],
  ["I vomited blood", ["serious bleeding"], "now", ["vomiting"]],
  ["Black stools today", ["serious bleeding"], "now"],
  ["I feel nauseous", ["nausea"], "note"],
  ["Acidity after food", ["acidity"], "note"],
  ["Gas trouble and bloating", ["acidity"], "note"],
  ["Constipation for two days", ["constipation"], "note"],
  ["Stomach pain after lunch", ["stomach pain"], "note"],
  ["I haven't eaten anything since yesterday", ["not eating or drinking"], "today"],
  ["No appetite", ["poor appetite"], "note"],
  // Joints and pain
  ["My knee pain is bad today", ["knee pain"], "note"],
  ["Knees are paining when I climb stairs", ["knee pain"], "note"],
  ["Back pain since two days", ["back pain"], "note"],
  ["Pain in my lower back", ["back pain"], "note"],
  ["My legs are aching", ["leg pain"], "note"],
  ["Joint pain in the morning and stiffness", ["joint pain", "stiffness"], "note"],
  ["My shoulder hurts", ["shoulder pain"], "note"],
  ["Neck pain", ["neck pain"], "note"],
  ["Toothache", [], null],
  ["Body ache and fever", ["body pain", "fever"], "today"],
  ["A little pain here and there", ["pain"], "note"],
  ["Very bad pain in my hip", ["hip pain"], "today"],
  // General
  ["I feel very tired", ["tiredness"], "note"],
  ["Feeling weak and drowsy", ["tiredness"], "note"],
  ["I couldn't sleep last night", ["poor sleep"], "note"],
  ["Not sleeping well", ["poor sleep"], "note"],
  ["I have fever and chills", ["fever"], "today"],
  ["Itching all over and a rash", ["rash or itching"], "note"],
  ["Feeling low and lonely", ["feeling low"], "note"],
  ["I'm worried and restless", ["worry"], "note"],
  ["I keep forgetting things", ["forgetfulness"], "note"],
  ["I am not feeling well", ["feeling unwell"], "note"],
  ["Feeling a bit dizzy", ["dizziness"], "note"],
  ["The room is spinning", ["dizziness"], "note"],
  // Negation: these must NOT raise anything
  ["No chest pain, nothing", [], null, ["chest pain", "pain"]],
  ["I didn't fall", [], null, ["a fall"]],
  ["Not dizzy today", [], null, ["dizziness"]],
  ["I don't have any fever", [], null, ["fever"]],
  ["No breathing problem", [], null, ["breathlessness"]],
  ["No pain, just tired", ["tiredness"], "note", ["pain"]],
  ["I'm fine, thank you", [], null],
  ["All good, no problems", [], null],
  ["Better than yesterday, nothing much", [], null],
  ["I'm okay", [], null],
  // Doctor-talk is not her symptom
  ["Doctor said to watch for chest pain", [], null, ["chest pain"]],
  // Mixed and long
  ["Since morning I had a slight headache and my BP was 150/90", ["headache"], "note"],
  ["I had chest pain at 6 in the morning but it went away after some time", ["chest pain"], "now"],
  ["Little dizzy when I get up, otherwise fine", ["dizziness"], "note"],
  ["My hands are shaking and I'm sweating, sugar was 65", ["shaking", "sweating"], "now"],
  ["Pain in my left arm and jaw", ["left arm pain", "jaw pain"], "now"],
  ["Swelling in both legs and breathless when I lie down", ["swelling", "breathlessness"], "now"],
  ["Fever for three days with cough", ["fever", "cough"], "today"],
  ["Vomiting and loose motions since night", ["vomiting", "loose motions"], "today"],
  // Indian English, the way people say it
  ["I am having giddiness since morning", ["dizziness"], "note"],
  ["Head is paining", ["headache"], "note"],
  ["Having fever since 2 days", ["fever"], "today"],
  ["Loose motion from night", ["loose motions"], "today"],
  ["Motion is not coming properly", ["constipation"], "note"],
  ["Body pain and tiredness", ["body pain", "tiredness"], "note"],
  ["BP is high today, 170 by 100", [], "today"],
  ["Sugar is low, 62", [], "now"],
  ["Some burning in my chest", ["chest pain"], "now"],
  ["Heartburn after dinner", ["acidity"], "note", ["chest pain"]],
  ["Leg cramps at night", ["leg pain"], "note"],
  ["My legs are swollen and heavy", ["swelling"], "today"],
  ["Feeling breathless after a little walk", ["breathlessness"], "now"],
  ["I am feeling very weak", ["tiredness"], "today"],
  ["Little bit cough and cold", ["cough", "cold"], "note"],
  ["Pain while passing urine", ["burning urine"], "today"],
  ["My eyes are blurry since evening", ["blurred vision"], "today"],
  ["Feeling sleepy all day", ["tiredness"], "note"],
  ["Not able to sleep at night", ["poor sleep"], "note"],
  ["My hands are trembling", ["shaking"], "today"],
  ["Ear pain", ["ear pain"], "note"],
  ["Lost my appetite", ["poor appetite"], "note"],
  ["I tripped on the step", ["a fall"], "now"],
  ["I passed out in the kitchen", ["fainting"], "now"],
  ["Heart is beating very fast", ["palpitations"], "today"],
  ["Neck and shoulder pain", ["neck pain", "shoulder pain"], "note"],
  ["Feet are burning at night", ["numbness or tingling"], "note"],
  ["My stomach is upset and I threw up", ["vomiting"], "today"],
  ["Feeling lightheaded when I stand", ["dizziness"], "note"],
  ["My mother is not making sense since morning", ["confusion"], "now"],
  ["Rashes after the new tablet", ["rash or itching"], "note"],
  ["Hip is paining after the fall yesterday", ["a fall", "hip pain"], "now"],
  ["Gums are bleeding", ["bleeding"], "today"],
  ["Little pain in the back, nothing much", ["back pain"], "note"],
  ["I am perfectly alright", [], null],
  ["No issues today", [], null],
  ["I didn't have any dizziness today", [], null, ["dizziness"]],
  ["No swelling now", [], null, ["swelling"]],
  ["My sugar was normal, 110", [], null],
  ["Checked BP, it was 120 by 80", [], null],
];

const ML: Case[] = [
  ["നെഞ്ചുവേദന ഉണ്ട്", ["chest pain"], "now"],
  ["നെഞ്ചിൽ ഭാരം പോലെ തോന്നുന്നു", ["chest pain"], "now"],
  ["ശ്വാസംമുട്ട് ഉണ്ട്", ["breathlessness"], "now"],
  ["ശ്വാസം കിട്ടുന്നില്ല", ["breathlessness"], "now"],
  ["നടക്കുമ്പോൾ കിതപ്പ്", ["breathlessness"], "now"],
  ["ഇടത് കൈ വേദനയുണ്ട്", ["left arm pain"], "now"],
  ["ബാത്‌റൂമിൽ വീണു", ["a fall"], "now"],
  ["രാവിലെ ബോധം പോയി", ["fainting"], "now"],
  ["മുഖം കോടി പോയി", ["face drooping"], "now"],
  ["സംസാരം കുഴയുന്നു", ["slurred speech"], "now"],
  ["കൈ പൊക്കാൻ പറ്റുന്നില്ല", ["weakness on one side"], "now"],
  ["പെട്ടെന്ന് കാഴ്ച പോയി", ["sudden vision loss"], "now"],
  ["ചോര ഛർദ്ദിച്ചു", ["serious bleeding"], "now", ["vomiting"]],
  ["കറുത്ത മലം പോകുന്നു", ["serious bleeding"], "now"],
  ["അപസ്മാരം വന്നു", ["seizure"], "now"],
  ["ഷുഗർ 60 ആയിരുന്നു, വിറയൽ ഉണ്ട്", ["shaking"], "now"],
  ["പ്രഷർ 190/110", [], "now"],
  ["ഷുഗർ 320", [], "today"],
  ["പനി ഉണ്ട്", ["fever"], "today"],
  ["രണ്ടു തവണ ഛർദ്ദിച്ചു", ["vomiting"], "today"],
  ["വയറിളക്കം ഉണ്ട്", ["loose motions"], "today"],
  ["കാലിൽ നീര് ഉണ്ട്", ["swelling"], "today"],
  ["നെഞ്ചിടിപ്പ് കൂടുതലാണ്", ["palpitations"], "today"],
  ["കാഴ്ച മങ്ങുന്നു, കണ്ണ് മങ്ങി", ["blurred vision"], "today"],
  ["മൂക്കിൽ നിന്ന് ചോര വന്നു", ["nosebleed"], "today", ["bleeding"]],
  ["മൂത്രം പോകുന്നില്ല", ["not passing urine"], "today"],
  ["മൂത്രമൊഴിക്കുമ്പോൾ എരിച്ചിൽ", ["burning urine"], "today"],
  ["ഒന്നും കഴിക്കാൻ പറ്റുന്നില്ല", ["not eating or drinking"], "today"],
  ["കൈ വിറയ്ക്കുന്നു, വിയർക്കുന്നു", ["shaking", "sweating"], "today"],
  ["തലകറക്കം ഉണ്ട്", ["dizziness"], "note"],
  ["തല ചുറ്റുന്നു", ["dizziness"], "note"],
  ["തലവേദന ഉണ്ട്", ["headache"], "note"],
  ["ഭയങ്കര തലവേദന", ["headache"], "today"],
  ["ചുമ ഉണ്ട്", ["cough"], "note"],
  ["ജലദോഷം, തൊണ്ടവേദന", ["cold"], "note"],
  ["നെഞ്ചെരിച്ചിൽ ഉണ്ട്", ["acidity"], "note", ["chest pain"]],
  ["ഗ്യാസ് പ്രശ്നം", ["acidity"], "note"],
  ["മലബന്ധം ഉണ്ട്", ["constipation"], "note"],
  ["ഓക്കാനം വരുന്നു", ["nausea"], "note"],
  ["ക്ഷീണം ഉണ്ട്", ["tiredness"], "note"],
  ["ഉറക്കമില്ല", ["poor sleep"], "note"],
  ["വിശപ്പില്ല", ["poor appetite"], "note"],
  ["എപ്പോഴും ദാഹം", ["very thirsty"], "note"],
  ["ഇടക്കിടെ മൂത്രം പോകുന്നു", ["passing urine often"], "note", ["not passing urine"]],
  ["കാലിൽ തരിപ്പ്", ["numbness or tingling"], "note"],
  ["മുട്ടുവേദന കൂടുതലാണ്", ["knee pain"], "note"],
  ["നടുവേദന ഉണ്ട്", ["back pain"], "note"],
  ["കാലുവേദന", ["leg pain"], "note"],
  ["വയറുവേദന", ["stomach pain"], "note"],
  ["സന്ധിവേദന, രാവിലെ പിടുത്തം", ["joint pain", "stiffness"], "note"],
  ["കഴുത്തുവേദന", ["neck pain"], "note"],
  ["ചൊറിച്ചിൽ ഉണ്ട്", ["rash or itching"], "note"],
  ["സങ്കടം ആണ്", ["feeling low"], "note"],
  ["മറവി കൂടുന്നു", ["forgetfulness"], "note"],
  ["ഒട്ടും സുഖമില്ല", ["feeling unwell"], "note"],
  ["ചെറിയ വേദന ഉണ്ട്", ["pain"], "note"],
  // Negation
  ["തലവേദന ഇല്ല", [], null, ["headache"]],
  ["പനി ഇല്ല, ചുമ ഉണ്ട്", ["cough"], "note", ["fever"]],
  ["നെഞ്ചുവേദന ഇല്ല", [], null, ["chest pain"]],
  ["സുഖമാണ്", [], null],
  ["കുഴപ്പമില്ല", [], null],
  ["ഒന്നുമില്ല", [], null],
  // Mixed
  ["രാവിലെ നടക്കുമ്പോൾ ശ്വാസംമുട്ട് ഉണ്ടായി, പിന്നെ മാറി", ["breathlessness"], "now"],
  ["തലകറക്കം, ക്ഷീണവും ഉണ്ട്", ["dizziness", "tiredness"], "note"],
  ["പനിയും ചുമയും ഉണ്ട്", ["fever", "cough"], "today"],
];

const SUMMARY: Array<[string[], string]> = [
  [["I am not feeling that great. I had some breathing issues at 11 to 12 in the morning, but it got calmed down after a while. Then I had a slight pain in my left arm.", "Only today it came."], "Feeling unwell. Breathlessness, 11 to 12 in the morning, settled on its own. Mild left arm pain. New today."],
  [["I've been feeling a bit dizzy since yesterday", "a little worse"], "Mild dizziness. Since yesterday. Worse than the day before."],
  [["My knee pain is very bad when I climb the stairs", "for three days", "same"], "Severe knee pain, when climbing stairs. For three days. Same as the day before."],
  [["My sugar was 320 this morning and I am very thirsty"], "Very thirsty, this morning. Sugar 320 (very high)."],
  [["BP 190/110 and a headache"], "Headache. BP 190/110 (very high)."],
  [["തലകറക്കം ഉണ്ട്", "ഇന്നലെ മുതൽ", "കൂടുതലാണ്"], "Dizziness. Since ഇന്നലെ മുതൽ. Worse than the day before."],
  [["രാവിലെ നടക്കുമ്പോൾ ശ്വാസംമുട്ട് ഉണ്ടായി, പിന്നെ മാറി"], "Breathlessness, in the morning, when walking, settled on its own."],
  [["I fell in the bathroom at night", "my hip is paining"], "A fall, at night. Hip pain."],
];

let bad = 0;
const check = (lang: string, cases: Case[]) => {
  let pass = 0;
  for (const [said, must, level, not = []] of cases) {
    const c = buildCheckIn(Array.isArray(said) ? said : [said]);
    const problems: string[] = [];
    for (const m of must) if (!c.symptoms.includes(m)) problems.push(`missing "${m}"`);
    for (const n of not) if (c.symptoms.includes(n)) problems.push(`wrongly found "${n}"`);
    if ((c.level ?? null) !== level) problems.push(`level ${c.level ?? null}≠${level}`);
    if (problems.length) {
      bad++;
      console.log(`✗ [${lang}] ${Array.isArray(said) ? said.join(" / ") : said} | ${problems.join("; ")} | got ${JSON.stringify(c.symptoms)} ${c.level}`);
    } else pass++;
  }
  console.log(`${lang}: ${pass}/${cases.length} pass`);
};
check("English", EN);
check("Malayalam", ML);
let sp = 0;
for (const [answers, want] of SUMMARY) {
  const got = buildCheckIn(answers).summary;
  if (got === want) sp++;
  else {
    bad++;
    console.log(`✗ [summary] ${answers.join(" / ")}\n    got:  ${got}\n    want: ${want}`);
  }
}
console.log(`Summaries: ${sp}/${SUMMARY.length} pass`);
console.log(bad ? `${bad} FAILED` : "All symptom checks pass.");
if (bad) process.exit(1);
