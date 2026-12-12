/**
 * The dashboard asks for a real phone call: Exotel rings the patient and,
 * when she answers, the flow's Voicebot step streams the call to us and the
 * visit call or dose reminder runs over the line.
 */

import { bindCall, createContext } from "@/lib/server/phone";
import { placeCall, publicBase } from "@/lib/server/exotel";
import type { CallKind } from "@/lib/history";
import { emptyRecord, type VisitRecord } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { kind?: CallKind; record?: VisitRecord; to?: string; lang?: string };
  const kind: CallKind = body.kind === "dose" ? "dose" : "visit";
  const to = (body.to ?? "").trim();
  if (!to) return Response.json({ ok: false, error: "Add the patient's phone number first (Family dashboard → Edit)." });

  const ctx = createContext(kind, body.record ?? emptyRecord, to, body.lang === "en" ? "en" : "ml");
  const placed = await placeCall(to, ctx.id, `${publicBase(request)}/api/exotel/status`);
  if (placed.ok && placed.sid) bindCall(placed.sid, ctx.id);
  return Response.json({ ...placed, contextId: ctx.id });
}
