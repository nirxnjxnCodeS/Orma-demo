# Ringing a real phone (Exotel Voicebot)

Orma can call a real phone, including a keypad phone. The call is the same
conversation as the browser call: the same questions, the same verbatim record,
the same family alert. Only the audio path changes.

## How it works

1. The dashboard button "Ring {name}'s phone" posts to `/api/phone/call`.
2. That asks Exotel to call her number from the ExoPhone and run the "Orma phone" flow.
3. The flow is one **Voicebot** applet followed by **Hangup**.
4. The Voicebot opens a WebSocket to `wss://<public address>/api/exotel/media`.
   Exotel streams her voice in (8 kHz, 16-bit PCM) and plays whatever we send back.
5. On that socket Orma speaks each line with Sarvam Bulbul v3, then listens.
   When she stops talking for about 2.5 seconds, the recording goes to Sarvam
   Saarika v2.5 (Malayalam) and the words go into the conversation.
6. When the call is over Orma closes the socket, and the flow hangs up.
7. The dashboard polls `/api/phone/live` while the call runs, and saves the
   finished call to history like any other call.

Next.js route handlers can't accept WebSockets, so the phone mode runs through a
small custom server (`server/phone-server.mjs`) that serves the app and the
socket on the same port.

## One-time setup

### 1. Install the two server packages

```bash
npm install --save-dev ws tsx
```

Commit the updated `package.json` and `package-lock.json`.

### 2. Exotel dashboard

- **Whitelist** the phone you will call: Settings → Whitelist Numbers (trial
  accounts can only call whitelisted numbers).
- **App Bazaar → Create** a flow called "Orma phone":
  - Applet 1: **Voicebot**. URL: `wss://<your public address>/api/exotel/media`
  - Applet 2: **Hangup**
  - Save. Note the flow's **App ID** (Installed Apps list).
- Never click "Get this text Recorded" in a Greeting applet. It costs money and isn't used.

### 3. `.env`

```
SARVAM_API_KEY=...
EXOTEL_SID=...            # account SID
EXOTEL_API_KEY=...
EXOTEL_API_TOKEN=...
EXOTEL_SUBDOMAIN=api.exotel.com   # or api.in.exotel.com if calls fail with 404/401
EXOTEL_CALLER_ID=...      # your ExoPhone, e.g. 08047284887
EXOTEL_APP_ID=...         # the "Orma phone" flow
PUBLIC_URL=https://<your public address>
# PHONE_PAUSE_MS=2500     # silence that ends her turn
```

Never commit `.env`.

## Every time you run it

```bash
npm run build
npm run phone                  # production server on 127.0.0.1:3000
# or: PHONE_DEV=1 npm run phone   (dev mode, hot reload)

cloudflared tunnel --url http://127.0.0.1:3000
```

A quick tunnel gets a **new address every restart**. When it changes, update
both `PUBLIC_URL` in `.env` (restart `npm run phone`) and the Voicebot URL in
the Exotel flow.

Check it is ready:

```bash
curl -s https://<public address>/api/phone/status
# {"ready":true,"exotel":true,"sarvam":true}
```

Then: Family dashboard → Edit → set her phone number → "Ring {name}'s phone".
Start with the dose reminder (short), then the visit call.

## When something goes wrong

| What you see | Likely cause |
| --- | --- |
| Phone rings, silence, then hangs up | Voicebot URL wrong or tunnel down. Watch the `npm run phone` terminal for `[voicebot] start`. |
| No `[voicebot] start` at all | Voicebot may not be enabled on the trial account. Ask hello@exotel.com. |
| Orma speaks but never hears her | Line is noisy or quiet. Check `[voicebot] heard` lines; adjust `PHONE_PAUSE_MS`. |
| Call API returns 401/404 | Try `EXOTEL_SUBDOMAIN=api.in.exotel.com`; check key/token. |
| "Not whitelisted" | Add the number under Whitelist Numbers. |

## Limits

- No barge-in: she can't interrupt Orma mid-sentence. Orma waits until it has
  finished speaking before listening.
- Sessions live in memory: restart the server and live calls are lost.
- Trial: 7 days, ₹500 credit, whitelisted numbers only.
