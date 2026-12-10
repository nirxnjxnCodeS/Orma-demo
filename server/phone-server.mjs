/**
 * Orma with a phone line: the Next.js app plus the WebSocket Exotel's
 * Voicebot applet streams calls to, in one process, so both see the same
 * live calls.
 *
 *   npm run build && npm run phone      (production mode, for the demo)
 *   PHONE_DEV=1 npm run phone           (dev mode, hot reload)
 *
 * Exotel's Voicebot URL: wss://<your tunnel>/api/exotel/media
 * The normal `npm run dev` / `npm start` / Docker paths are unchanged and
 * don't need any of this.
 */

import { createServer } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { handleExotelStream } from "../src/lib/server/voicebot.ts";

const dev = process.env.PHONE_DEV === "1";
const port = Number(process.env.PORT || 3000);
const hostname = "127.0.0.1";

async function main() {
  const app = next({ dev, hostname, port });
  await app.prepare();
  const handle = app.getRequestHandler();
  const nextUpgrade = typeof app.getUpgradeHandler === "function" ? app.getUpgradeHandler() : null;

  const server = createServer((req, res) => handle(req, res));
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    if (req.url && req.url.startsWith("/api/exotel/media")) {
      wss.handleUpgrade(req, socket, head, (ws) => handleExotelStream(ws));
    } else if (nextUpgrade) {
      nextUpgrade(req, socket, head); // dev-mode hot reload
    } else {
      socket.destroy();
    }
  });

  server.listen(port, hostname, () => {
    console.log(`Orma + phone line on http://${hostname}:${port} (${dev ? "dev" : "production"})`);
    console.log("Exotel Voicebot URL: wss://<your tunnel>/api/exotel/media");
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
