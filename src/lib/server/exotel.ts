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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The Voicemail recording. It can take a moment to appear after the step
 * ends, and may need the account's credentials, so retry with both.
 */
export async function fetchRecording(url: string): Promise<{ data: Blob; name: string } | null> {
  const c = exotelConfig();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      let res = await fetch(url);
      if ((res.status === 401 || res.status === 403) && c) res = await fetch(url, { headers: { authorization: basic(c) } });
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 200) {
          const type = res.headers.get("content-type") || "";
          const name = type.includes("wav") || url.endsWith(".wav") ? "answer.wav" : "answer.mp3";
          return { data: new Blob([buf], { type: type || "audio/mpeg" }), name };
        }
      }
    } catch {
      /* not there yet */
    }
    await wait(600);
  }
  return null;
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

/** Half a second of silence, 8 kHz mono 16-bit — for a turn with nothing to say. */
export function silenceWav(seconds = 0.5): Buffer {
  const rate = 8000;
  const samples = Math.round(rate * seconds);
  const b = Buffer.alloc(44 + samples * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples * 2, 40);
  return b;
}
