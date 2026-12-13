/**
 * Her voice message to the family, at the end of a check-in or an "Ask Orma"
 * call: "Is there anything you'd like me to tell your family?"
 *
 * Kept word for word, never summarised or translated in place. A "no" in any
 * form is no message. If what she says is a warning sign ("tell them I fell"),
 * it is treated as one: the family is told at once and she hears the 108 line.
 */

import { isEnglishText } from "./englishInput";
import { isRepeatRequest } from "./malayalam";
import { readSymptoms } from "./symptoms";

export const FAMILY_LINES = {
  ask: { ml: "വീട്ടിൽ ആരോടെങ്കിലും എന്തെങ്കിലും പറയാനുണ്ടോ?", en: "Is there anything you'd like me to tell your family?" },
  will: { ml: "ശരി, ഞാൻ വീട്ടുകാരോട് പറയാം.", en: "Okay, I'll pass that on to your family." },
};

const NO_EN = /^((no|nope|nah|ok(ay)?|alright|thanks?|thank you)[ ,.!]*)*(no|nope|nah|nothing|nothing else|no thanks|no thank you|not now|that'?s all|that'?s it|it'?s okay|it'?s fine|no need|all good|nothing to say|thanks?|thank you|ok(ay)?|fine)[ .!]*$/i;
const NO_ML = /^(ഇല്ല|ഒന്നുമില്ല|ഒന്നും ഇല്ല|വേണ്ട|ഒന്നും വേണ്ട|മതി|ഒന്നും പറയാനില്ല|ഇല്ല നന്ദി|നന്ദി|ശരി|കുഴപ്പമില്ല)[ .!]*$/;

export type FamilyMessage = { kind: "message"; text: string; urgent: boolean } | { kind: "none" } | { kind: "repeat" };

export function readFamilyMessage(heard: string): FamilyMessage {
  const said = heard.trim().replace(/\s+/g, " ");
  if (!said) return { kind: "none" };
  if (isRepeatRequest(said)) return { kind: "repeat" };
  const plain = said.replace(/[,.!?]/g, " ").replace(/\s+/g, " ").trim();
  if ((isEnglishText(said) ? NO_EN : NO_ML).test(plain)) return { kind: "none" };
  return { kind: "message", text: said, urgent: readSymptoms(said).some((s) => s.level === "now") };
}
