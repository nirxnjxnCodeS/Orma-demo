# Real phone calls with Exotel

Orma rings a real phone (keypad phones included) from an Indian number, speaks
Malayalam with Sarvam's voice, records her answers, and runs the same
conversation as the browser call. The call screen mirrors it live, and the
call lands in the family's history.

**Runs on the demo laptop, not Vercel.** Each call is a conversation kept in
memory between Exotel's requests; serverless instances don't share memory.

## How a call works

```
Exotel rings her ──► [Greeting]  GET /api/exotel/say    → Orma's next lines, as 8 kHz audio
                     [Voicemail] beep, records her answer
                     [Passthru]  GET /api/exotel/heard  → Saarika transcribes, conversation moves on
                                 200 → next round      302 → last lines, then hang up
```

One round = Greeting → Voicemail → Passthru. A **dose reminder needs 2
rounds**. A **full visit call needs about 11** (the demo transcript: one long
answer, four medicines, three food questions, next visit, "anything else").

## One-time setup

1. **Tunnel.** Exotel must reach your laptop over HTTPS:
   ```bash
   brew install cloudflared
   cloudflared tunnel --url http://localhost:3000
   ```
   Copy the `https://….trycloudflare.com` address it prints. It changes every
   time you restart cloudflared, so keep that terminal open.

2. **`.env`** (never committed):
   ```
   SARVAM_API_KEY=…            # your new key
   EXOTEL_SID=kensaltensi1     # from my.exotel.com/<this>/…
   EXOTEL_API_KEY=…            # Exotel → API Credentials
   EXOTEL_API_TOKEN=…
   EXOTEL_SUBDOMAIN=api.exotel.com   # use api.in.exotel.com if API Credentials shows that
   EXOTEL_CALLER_ID=08047284887
   EXOTEL_APP_ID=…             # the new flow's ID (step 4)
   PUBLIC_URL=https://….trycloudflare.com
   ```

3. **Whitelist the phone you will ring.** Exotel → Settings → Whitelist
   Numbers → add it with the country code → enter the OTP. (Trial: max 10.)

4. **Build the flow.** Exotel → App Bazaar → Custom Apps → **Create** → name it
   *Orma phone*. Note its App ID for `.env`. Then, for each round:

   - **Greeting** → Audio choice → *Type text* → paste
     `https://….trycloudflare.com/api/exotel/say` → click the small **Save**.
     **Never "Get this text Recorded"** — that is a paid human voice-over
     (₹600 a time).
   - **Voicemail** → greeting: upload `public/phone/beep.wav` (a short beep, so
     she knows to speak). Max length about 25 s.
   - **Passthru** → URL `https://….trycloudflare.com/api/exotel/heard`. Leave
     **Make Passthru Async unchecked.** Connect **200** to the next round's
     Greeting, and **302** to a final Greeting (same `say` URL) → **Hangup**.

   After the last round, connect both branches to the final Greeting → Hangup.
   Start with **2 rounds** and the dose reminder; add rounds for the visit call.

## Each time

```bash
cloudflared tunnel --url http://localhost:3000   # terminal 1 (update PUBLIC_URL + flow URLs if it changed)
npm run dev                                      # terminal 2
```

In the app: **Family dashboard → Edit → Phone** = the whitelisted number. Then
on the call screen:

- **Ring Saraswathi's phone** — the visit call, over the phone.
- **Dose reminder, on her real phone** — appears once there is a visit record.

The buttons only appear when Exotel and Sarvam are both set in `.env`.

## First test: two questions to answer

Watch terminal 2. Every Exotel request is logged (`[exotel/say]`,
`[exotel/heard]`, and the transcript).

1. **Does the call carry on after the Voicemail step**, or hang up? If it hangs
   up, this turn-based design can't work on Exotel; ask Exotel support to
   enable the **Voicebot** applet (live audio streaming) instead.
2. **Does `[exotel/heard]` show a `RecordingUrl`** and a transcript? If the
   parameter has a different name, the log shows every parameter Exotel sent.

No Sarvam key yet? Orma's lines come back as English text, read in Exotel's
own voice, but her answers can't be understood, so the call ends politely after
two turns. That still proves the wiring. (The app's buttons need both keys, so
for this test place the call from the Exotel dashboard instead.)
