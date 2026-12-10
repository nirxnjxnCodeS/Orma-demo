/** Whether this server can place real phone calls (Exotel and Sarvam both set). */

import { exotelConfig } from "@/lib/server/exotel";
import { sarvamKey } from "@/lib/server/sarvam";

export const dynamic = "force-dynamic";

export async function GET() {
  const exotel = Boolean(exotelConfig());
  const sarvam = Boolean(sarvamKey());
  return Response.json({ ready: exotel && sarvam, exotel, sarvam });
}
