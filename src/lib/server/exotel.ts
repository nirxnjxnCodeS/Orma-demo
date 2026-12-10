/**
 * Exotel, server side: config, the outbound call, fetching recordings.
 *
 * Every value comes from the environment (.env on the demo laptop); none is
 * needed for the app to start. Without them the phone buttons stay hidden.
 */

export type ExotelConfig = {
  sid: string;
  apiKey: string;
  apiToken: string;
  subdomain: string;
  callerId: string;
  appId: string;
};

export function exotelConfig(): ExotelConfig | null {
  const c = {
    sid: process.env.EXOTEL_SID || "",
    apiKey: process.env.EXOTEL_API_KEY || "",
    apiToken: process.env.EXOTEL_API_TOKEN || "",
    // Singapore cluster is api.exotel.com; Mumbai is api.in.exotel.com.
    subdomain: process.env.EXOTEL_SUBDOMAIN || "api.exotel.com",
    callerId: process.env.EXOTEL_CALLER_ID || "",
    appId: process.env.EXOTEL_APP_ID || "",
  };
  return c.sid && c.apiKey && c.apiToken && c.callerId && c.appId ? c : null;
}

const basic = (c: ExotelConfig) => "Basic " + Buffer.from(`${c.apiKey}:${c.apiToken}`).toString("base64");

/** A 10-digit Indian mobile becomes +91…; anything else is passed through. */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (/^0\d{10}$/.test(digits)) return `+91${digits.slice(1)}`;
  return digits;
}

/** Exotel rings `to`; when she answers, the call enters our flow carrying `customField`. */
export async function placeCall(to: string, customField: string, statusUrl: string): Promise<{ ok: boolean; error?: string; sid?: string }> {
  const c = exotelConfig();
  if (!c) return { ok: false, error: "Exotel is not configured on this server (.env)." };
  const body = new URLSearchParams({
    From: normalisePhone(to),
    CallerId: c.callerId,
    Url: `http://my.exotel.com/${c.sid}/exoml/start_voice/${c.appId}`,
    CallType: "trans",
    CustomField: customField,
    StatusCallback: statusUrl,
  });
  try {
    const res = await fetch(`https://${c.subdomain}/v1/Accounts/${c.sid}/Calls/connect.json`, {
      method: "POST",
      headers: { authorization: basic(c), "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const text = await res.text();
    if (!res.ok) return { ok: false, error: `Exotel ${res.status}: ${text.slice(0, 300)}` };
    const sid = /"Sid"\s*:\s*"([^"]+)"/.exec(text)?.[1];
    return { ok: true, sid };
  } catch (e) {
    return { ok: false, error: `Couldn't reach Exotel (${(e as Error).message}).` };
  }
}

/** The address Exotel can reach this server on: PUBLIC_URL, else the request's own host. */
export function publicBase(request: Request): string {
  const env = process.env.PUBLIC_URL?.replace(/\/+$/, "");
  if (env) return env;
  const h = request.headers;
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
