/** Shapes shared by extraction, the confirmation loop and the record sheet. */

export type MedicineStatus = "new" | "continued" | "changed" | "stopped";
export type Confirmation = "unconfirmed" | "asking" | "confirmed";
export type Ambiguity = "count_or_frequency" | "name_collision" | "stop_or_continue";

export type Medicine = {
  id: string;
  /** Verbatim, in the language she used. NEVER resolved to a drug name. */
  spokenName: string;
  /**
   * How Orma says this tablet in a question when she has two with the same
   * name: her name plus what she said about it ("വെള്ള ഗുളിക മൂന്നു നേരം").
   */
  label?: string;
  /** Verbatim dose as said, e.g. "രണ്ട്". null when she didn't say one. */
  dose: string | null;
  frequency: string | null;
  /** How long, as she said it: "അഞ്ച് ദിവസത്തേക്ക്" (for five days). */
  duration?: string | null;
  /** On the list from the last visit and not mentioned this time: Orma asks "stopped, or same as before?". */
  fromLastVisit?: boolean;
  /** Once a week, or only when needed: not a daily tablet, so no daily reminder. */
  when?: "weekly" | "as_needed";
  status: MedicineStatus;
  /** Only when status is "changed": what it was before. */
  previousDose?: string | null;
  confirmation: Confirmation;
  ambiguity?: Ambiguity;
  /** Set when a name_collision needs resolving against another row. */
  collidesWith?: string;
  /** How many times we've re-asked this row. Two is the cap. */
  reasks: number;
  /** Before or after food, as she said it (verbatim). */
  food?: string | null;
  foodKind?: "before" | "after" | null;
  foodConfirmation?: Confirmation;
  foodReasks?: number;
  /** Dose-call outcome, used by the summary. */
  doseOutcome?: "taken" | "missed";
};

export type VisitRecord = {
  medicines: Medicine[];
  tests: string[];
  /** Resolved date, or null when she never gave one / it stayed vague. */
  nextVisit: string | null;
  /** Her words for it, e.g. "അടുത്ത മാസം". */
  nextVisitRaw: string | null;
  nextVisitConfirmation: Confirmation;
  /** Re-asks spent on the next-visit question. Two is the cap, as for a row. */
  nextVisitReasks: number;
  /**
   * What she said that Orma couldn't turn into a medicine, test or date — kept
   * word for word, so nothing she said is thrown away.
   */
  notes?: string[];
  /**
   * What she said about how she feels (pain, dizziness, a fall), word for
   * word. Orma never advises on it; the family is told.
   */
  mentions?: string[];
  /** What she asked Orma to tell her family at the end of the visit call, word for word. */
  familyMessage?: string;
  /** Dominant language of the utterance, excluding English clinical words. */
  dominantLanguage: "ml" | "en" | "other";
};

export const emptyRecord: VisitRecord = {
  medicines: [],
  tests: [],
  nextVisit: null,
  nextVisitRaw: null,
  nextVisitConfirmation: "unconfirmed",
  nextVisitReasks: 0,
  dominantLanguage: "ml",
};
