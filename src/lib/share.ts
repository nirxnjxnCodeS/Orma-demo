/**
 * Text for WhatsApp: the family's daily summary and the note for the doctor.
 *
 * Shared through a wa.me link, which opens WhatsApp with the message filled in
 * and lets the family pick who it goes to. No WhatsApp account or API on our
 * side; nothing is sent until they press send.
 *
 * Built only from what is already on the dashboard: her words, approved
 * labels, the check-in summaries. No advice.
 */

import type { CallLog, Patient } from "./history";
import { doctorNote } from "./checkin";
import { amountOf } from "./changes";
import { glossInline } from "./english";

const day = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const en = (s: string) => {
  try {
    return glossInline(s) || s;
  } catch {
    return s;
  }
};

export function familySummary(calls: CallLog[], patient: Patient): string {
  const newest = [...calls].reverse();
  const latest = newest.find((c) => c.record.medicines.length > 0);
  const checkin = newest.find((c) => c.kind === "checkin" && c.checkin && !c.sample);
  const note = doctorNote(calls);
  const lines: string[] = [`*${patient.callsThem}: update from Orma, ${day(Date.now())}*`];
  const withMessage = newest.find((c) => !c.sample && (c.checkin?.familyMessage || c.ask?.familyMessage));
  const message = withMessage?.checkin?.familyMessage ?? withMessage?.ask?.familyMessage;
  if (message && withMessage) lines.push("", `💬 Her message for you (${day(withMessage.startedAt)}): "${message}"`);
  if (checkin?.checkin) {
    const c = checkin.checkin;
    lines.push("", `How she is (${day(checkin.startedAt)}): ${c.symptoms.length ? c.summary || c.symptoms.join(", ") : "feeling fine"}`);
    if (c.level === "now") lines.push("⚠️ Warning sign: she was told to call her doctor or 108 if it gets worse. Please call her.");
  }
  if (latest) {
    lines.push("", "Medicines (as she told Orma the doctor said):");
    for (const m of latest.record.medicines) {
      if (m.status === "stopped") lines.push(`• ${en(m.spokenName)}: stopped`);
      else lines.push(`• ${en(m.spokenName)}${amountOf(m) ? `: ${en(amountOf(m)!)}` : ""}${m.foodKind ? `, ${m.foodKind} food` : ""}`);
    }
    const next = latest.record.nextVisit ?? latest.record.nextVisitRaw;
    if (next) lines.push(`Next visit: ${en(next)}`);
  }
  if (note.missedDoses > 0) lines.push("", `Missed doses since the last visit: ${note.missedDoses}`);
  lines.push("", "_Orma records what she said. It gives no medical advice._");
  return lines.join("\n");
}

export function doctorNoteText(calls: CallLog[], patient: Patient): string {
  const note = doctorNote(calls);
  const lines: string[] = [`*${patient.name}, ${patient.age}: since the last visit (from Orma)*`];
  if (note.patterns.length) lines.push("", ...note.patterns.map((p) => `• ${p}`));
  const days = note.days.filter((d) => d.symptoms.length || d.doses.missed);
  if (days.length) {
    lines.push("", "Day by day:");
    for (const d of days) {
      lines.push(`${d.day}: ${d.summary.join(" ") || d.symptoms.join(", ") || "—"}${d.doses.missed ? ` (${d.doses.missed} dose missed)` : ""}`);
    }
  }
  if (note.changedAtLastVisit.length) lines.push("", `Changed at the last visit: ${note.changedAtLastVisit.map(en).join(", ")}`);
  lines.push("", "_Her words, by day. Orma gives no medical advice and suggests no cause._");
  return lines.join("\n");
}

export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
