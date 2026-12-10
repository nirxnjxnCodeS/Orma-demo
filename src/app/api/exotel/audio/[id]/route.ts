/** Serves a clip made for this call. Exotel downloads it and plays it into the call. */

import { getAudio } from "@/lib/server/phone";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const buf = getAudio(id.replace(/\.wav$/, ""));
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "audio/wav", "content-length": String(buf.length), "cache-control": "no-store" },
  });
}
