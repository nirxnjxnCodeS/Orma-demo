/**
 * Orma with a phone line: the Next.js app plus the WebSocket Exotel's
 * Voicebot applet streams calls to, in one process, so both see the same
 * live calls.
 *
 *   npm run build && npm run phone      (production mode, for the demo)
 *   PHONE_DEV=1 npm run phone           (dev mode, hot reload)
 *
 * Exotel's Voicebot URL is printed at start: wss://<your tunnel>/api/exotel/media/<key>.
 * Through the tunnel only Exotel's endpoints answer; the dashboard is localhost only.
 * The normal `npm run dev` / `npm start` / Docker paths are unchanged and
 * don't need any of this.
 */

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import next from "next";
import { WebSocketServer } from "ws";
import { handleExotelStream } from "../src/lib/server/voicebot.ts";

const dev = process.env.PHONE_DEV === "1";
const port = Number(process.env.PORT || 3000);
const hostname = "127.0.0.1";

// A crash mid-call would end every live call: log instead (audit C3).
process.on("unhandledRejection", (e) => console.error("[orma] unhandled rejection:", e?.message ?? e));
process.on("uncaughtException", (e) => console.error("[orma] uncaught exception:", e?.message ?? e));

/**
 * Requests that came through the Cloudflare tunnel carry Cloudflare's
 * headers. Through the tunnel only Exotel's endpoints answer; the dashboard,
 * placing calls, call history and the Sarvam proxies work only on this
 * laptop (audit C1, C2, M1).
 */
const viaTunnel = (req) => Boolean(req.headers["cf-connecting-ip"] || req.headers["cf-ray"]);
const exotelOnly = (url = "") => url.startsWith("/api/exotel/");

async function main() {
  const app = next({ dev, hostname, port });
  await app.prepare(); // loads .env into process.env

  // The key Exotel's two URLs carry (Voicebot stream, status callback). From
  // .env if set, so the Exotel URL survives restarts; otherwise a fresh one.
  const keyFromEnv = Boolean(process.env.ORMA_LINE_KEY);
  const lineKey = process.env.ORMA_LINE_KEY || randomBytes(12).toString("hex");
  process.env.ORMA_LINE_KEY = lineKey;
  if (!process.env.PUBLIC_URL) console.warn("[orma] PUBLIC_URL is not set in .env: phone calls are off until it is.");

  const handle = app.getRequestHandler();
  const nextUpgrade = typeof app.getUpgradeHandler === "function" ? app.getUpgradeHandler() : null;

  const server = createServer((req, res) => {
    if (viaTunnel(req) && !exotelOnly(req.url)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Orma's dashboard opens only on the demo laptop: http://localhost:3000");
      return;
    }
    handle(req, res);
  });
  // Exotel's audio chunks are a few KB; nothing legitimate is bigger.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  wss.on("error", (e) => console.error("[wss]", e.message));

  server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    if (req.url === `/api/exotel/media/${lineKey}` || req.url?.startsWith(`/api/exotel/media/${lineKey}?`)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.on("error", (e) => console.error("[voicebot] socket error:", e.message));
        handleExotelStream(ws);
      });
    } else if (req.url?.startsWith("/api/exotel/media")) {
      socket.destroy(); // wrong or missing key
    } else if (nextUpgrade && !viaTunnel(req)) {
      nextUpgrade(req, socket, head); // dev-mode hot reload
    } else {
      socket.destroy();
    }
  });

  server.listen(port, hostname, () => {
    console.log(`Orma + phone line on http://${hostname}:${port} (${dev ? "dev" : "production"})`);
    const base = (process.env.PUBLIC_URL || "https://<your tunnel>").replace(/^http/, "ws").replace(/\/+$/, "");
    console.log(`Exotel Voicebot URL (paste this into the flow): ${base}/api/exotel/media/${lineKey}`);
    if (!keyFromEnv) console.log("Tip: put ORMA_LINE_KEY=" + lineKey + " in .env so this URL stays the same after a restart.");
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
