/**
 * The dashboard asks for a real phone call: Exotel rings the patient and,
 * when she answers, the flow's Voicebot step streams the call to us and the
 * visit call or dose reminder runs over the line.
 */

import { bindCall, createContext } from "@/lib/server/phone";
import { placeCall, publicBase } from "@/lib/server/exotel";
import type { CallKind } from "@/lib/history";
import type { DoseEvent } from "@/lib/ask";
import { emptyRecord, type VisitRecord } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  // Only this app's own page may place a call: JSON from a localhost page (audit C1, CSRF).
  const origin = request.headers.get("origin");
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return Response.json({ ok: false, error: "Bad request." }, { status: 415 });
  }
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return Response.json({ ok: false, error: "Calls can only be placed from Orma on this laptop." }, { status: 403 });
  }
  const base = publicBase();
  if (!base) return Response.json({ ok: false, error: "Set PUBLIC_URL in .env to your tunnel address, then restart." });
  const body = (await request.json().catch(() => ({}))) as { kind?: CallKind; record?: VisitRecord; to?: string; lang?: string; doses?: DoseEvent[] };
  const kind: CallKind = body.kind === "dose" ? "dose" : body.kind === "checkin" ? "checkin" : body.kind === "ask" ? "ask" : "visit";
  const to = (body.to ?? "").trim();
  if (!to) return Response.json({ ok: false, error: "Add the patient's phone number first (Family dashboard → Edit)." });

  const ctx = createContext(kind, body.record && Array.isArray(body.record.medicines) ? body.record : emptyRecord, to, body.lang === "en" ? "en" : "ml", Array.isArray(body.doses) ? body.doses.slice(-60) : undefined);
  const key = process.env.ORMA_LINE_KEY ? `?key=${process.env.ORMA_LINE_KEY}` : "";
  const placed = await placeCall(to, ctx.id, `${base}/api/exotel/status${key}`);
  if (placed.ok && placed.sid) bindCall(placed.sid, ctx.id);
  return Response.json({ ...placed, contextId: ctx.id });
}
