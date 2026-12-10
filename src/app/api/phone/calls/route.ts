/** Finished phone calls, so the browser can add them to the family's call history. */

import { finishedSince } from "@/lib/server/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0) || 0;
  return Response.json({ calls: finishedSince(since) });
}
