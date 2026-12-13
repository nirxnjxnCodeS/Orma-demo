/**
 * Only Orma's own pages may use the speech routes: another website can't
 * spend the Sarvam credit through a visitor's browser. (A script can still
 * fake the header, so the real cap is the credit limit on the Sarvam account.)
 */
export function fromOrma(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // same-origin GETs and server-side calls send none
  try {
    const o = new URL(origin);
    if (/^(localhost|127\.0\.0\.1)$/.test(o.hostname)) return true;
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
    return o.host === host;
  } catch {
    return false;
  }
}

export const notFromOrma = () => Response.json({ error: "Not allowed." }, { status: 403 });
