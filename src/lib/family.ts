/**
 * Her voice message to the family, at the end of a check-in or an "Ask Orma"
 * call: "Is there anything you'd like me to tell your family?"
 *
 * Kept word for word, never summarised or translated in place. A "no" in any
 * form is no message. If what she says is a warning sign ("tell them I fell"),
 * it is treated as one: the family is told at once and she hears the 108 line.
 */

import { isEnglishText } from "./englishInput";
import { isNoise, isRepeatRequest } from "./malayalam";
import { readSymptoms } from "./symptoms";

export const FAMILY_LINES = {
  ask: { ml: "വീട്ടിൽ ആരോടെങ്കിലും എന്തെങ്കിലും പറയാനുണ്ടോ?", en: "Is there anything you'd like me to tell your family?" },
  will: { ml: "ശരി, ഞാൻ വീട്ടുകാരോട് പറയാം.", en: "Okay, I'll pass that on to your family." },
};

const NO_EN = /^((no|nope|nah|ok(ay)?|alright|thanks?|thank you)[ ,.!]*)*(no|nope|nah|nothing|nothing else|no thanks|no thank you|not now|that'?s all|that'?s it|it'?s okay|it'?s fine|no need|all good|nothing to say|thanks?|thank you|ok(ay)?|fine)[ .!]*$/i;
const NO_ML = /^(ഇല്ല|ഒന്നുമില്ല|ഒന്നും ഇല്ല|വേണ്ട|ഒന്നും വേണ്ട|മതി|ഒന്നും പറയാനില്ല|ഇല്ല നന്ദി|നന്ദി|ശരി|കുഴപ്പമില്ല)[ .!]*$/;

export type FamilyMessage = { kind: "message"; text: string; urgent: boolean } | { kind: "none" } | { kind: "repeat" };

/** Words that say "no message", plus the fillers around them. If nothing else is left, she has no message. */
const NOTHING_PHRASES = [
  "nothing for now", "nothing to tell", "nothing to say", "nothing much", "nothing else", "no message",
  "leave it", "not today", "not now", "that's all", "thats all", "that's it", "i'm fine", "im fine", "i am fine",
  "i'm okay", "i'm ok", "i am okay", "all okay", "all ok", "all good", "it's okay", "it's fine", "no need",
  "no thanks", "thank you", "tell me", "onnum illa",
  "nothing", "no", "nope", "nah", "thanks", "ok", "okay", "fine", "alright", "sorry", "orma", "arma", "urma", "norma", "ormaa", "dear", "please",
  "hello", "oh", "illa", "onnumilla", "venda", "mathi",
  "ഒന്നും പറയാനില്ല", "എനിക്ക് സുഖമാണ്", "എനിക്ക് കുഴപ്പമില്ല", "ഒന്നുമില്ലാട്ടോ", "ഒന്നുമില്ല", "ഒന്നും ഇല്ല",
  "ഒന്നും വേണ്ട", "ഒന്ന് പറ", "അത് വേണ്ട", "അതേ", "അത്", "ഇപ്പോൾ", "ഇപ്പോ", "ഇല്ലാ", "ഇല്ല", "വേണ്ട", "മതി", "നന്ദി", "ശരി",
  "കുഴപ്പമില്ല", "സാരമില്ല", "മോളേ", "മോളെ", "കേട്ടോ", "ഓർമേ", "ഓർമ്മേ", "ഹലോ", "പിന്നേ", "ആ", "ഉം", "ഓക്കേ",
];

const DONE_PHRASES = [
  "no more questions", "that's enough", "thats enough", "thanks a lot", "thank you so much", "i'm done", "im done",
  "i am done", "good bye", "goodbye", "bye", "done", "enough", "that is all", "nanni", "onnum venda",
  "എന്നാൽ വെക്കട്ടെ", "വെക്കട്ടെ", "അത്രേ ഉള്ളൂ", "അത്ര മതി", "അത്ര", "ഓക്കെ", "എന്നാൽ",
];

/** End of an "Ask Orma" call: "Ok thank you Orma", "ഇല്ല, അത്രേ ഉള്ളൂ", "Nothing, thanks". */
export function saysDone(said: string): boolean {
  return saysNothing(said, DONE_PHRASES);
}

export function saysNothing(said: string, extra: string[] = []): boolean {
  let t = ` ${said.toLowerCase().replace(/[’`]/g, "'").replace(/[,.!?।…]+/g, " ").replace(/\s+/g, " ").trim()} `;
  if (!t.trim()) return true;
  for (const p of [...extra, ...NOTHING_PHRASES].sort((a, b) => b.length - a.length)) t = t.split(` ${p} `).join("  ").split(` ${p} `).join("  ");
  t = t.replace(/\s+/g, " ").trim();
  return t === "" || /^(h+m+|m+)$/.test(t);
}

export function readFamilyMessage(heard: string): FamilyMessage {
  const said = heard.trim().replace(/\s+/g, " ");
  if (!said) return { kind: "none" };
  if (isNoise(said)) return { kind: "none" };
  if (isRepeatRequest(said)) return { kind: "repeat" };
  if (saysNothing(said)) return { kind: "none" };
  const plain = said.replace(/[,.!?]/g, " ").replace(/\s+/g, " ").trim();
  if ((isEnglishText(said) ? NO_EN : NO_ML).test(plain)) return { kind: "none" };
  return { kind: "message", text: said, urgent: readSymptoms(said).some((s) => s.level === "now") };
}
