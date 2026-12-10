/** The call screen polls this while a real phone call is in progress. */

import { liveByContext } from "@/lib/server/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const live = liveByContext(id);
  return live ? Response.json(live) : Response.json({ error: "unknown call" }, { status: 404 });
}
