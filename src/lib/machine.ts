/** Call phases. The debug readout lists these so a reviewer can follow the flow. */
export const PHASES = [
  "IDLE",
  "RINGING",
  "LISTENING",
  "PROCESSING",
  "CONFIRMING",
  "SUMMARY",
  "ENDED",
] as const;

export type Phase = (typeof PHASES)[number];
