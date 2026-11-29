# Orma

**A phone call that leaves a medicine record behind.**

An elderly patient in Kerala leaves an OPD consultation with instructions given
out loud and a prescription handwritten in English she reads little of. By
evening half of it is gone, and nothing carries to the next visit. Orma takes
one free call on the way out of the clinic, listens to what she remembers in her
own language, confirms it by asking rather than stating, and keeps the record.

Built for **India Runs on Voice** (Scaler × Wispr Flow), theme: Healthcare access.

---

## Run it

```bash
docker compose up
```

Then open <http://localhost:3000> and press **Call Orma**.

**No API key is needed.** With no `.env` file the app runs the complete call as a
scripted demo — the same state machine, the same screen, the same extraction,
with the audio scripted instead of recorded. Everything you see is the product
running, not a mock-up.

To run it against a real microphone and real Malayalam speech, add a Sarvam key:

```bash
cp .env.example .env     # then fill in SARVAM_API_KEY
docker compose up --build
```

Without Docker: `npm install && npm run dev`.

---

## What happens on a call

1. **Ring.** `ഓർമ്മ വിളിക്കുന്നു…` — Orma calls back, so the first thing she hears is
   a voice, not a menu.
2. **She talks.** One turn, uninterrupted, in Malayalam carrying English clinical
   nouns: *"ഡോക്ടർ പറഞ്ഞു ഷുഗർ കൂടുതലാണെന്ന്. വെള്ള ഗുളിക രണ്ട് കഴിക്കണം…"*
   The turn ends on four seconds of silence, or on `അത്രേയുള്ളൂ` followed by silence
   (she may use it mid-sentence, so silence has to follow it).
3. **Extraction.** Medicines, dose changes, tests and the next visit date, each
   marked new / continued / changed / stopped. The record builds on screen.
4. **Confirmation.** Orma asks one discriminating question per row —
   *"വെള്ള ഗുളിക ദിവസം എത്ര നേരം കഴിക്കണം?"* — never *"is that right?"*. An elderly
   patient says yes to be polite, so a yes/no confirms nothing.
5. **Summary.** Confirmed, unconfirmed and missed, in her language.

The two buttons below the record replay the **dose call** and the **pre-visit
call**: in the real product those arrive days later.

**Presenter keys:** `G` toggles an English gloss under the Malayalam, for anyone
who doesn't read it. `D` shows the state machine.

---

## The two rules the code is built around

**Her words are never resolved.** `spokenName` is stored exactly as she said it.
"വെള്ള ഗുളിക" stays "വെള്ള ഗുളിക" — never expanded to a drug name, never matched to a
generic, never autocompleted. Guessing a drug name means inventing a
prescription, which is the one failure that actually hurts someone. This is also
why extraction is rule-based rather than model-based: rules cannot invent a name
that was never said.

**A number that could mean two things gets asked about.** `രണ്ട്` can mean two
tablets or twice a day, and Malayalam marks the difference with a suffix she may
not use. `രണ്ടുനേരം` is unambiguously twice a day; `രണ്ടെണ്ണം` is unambiguously two
tablets; a bare `രണ്ട്` is neither. Orma flags it and asks
*"രണ്ട് ഗുളികയാണോ, അതോ രണ്ടുനേരമാണോ?"* — an ambiguity that exists in Malayalam and
has no English equivalent.

After two failed re-asks a row is left **visibly unconfirmed** rather than
guessed at. Unconfirmed is a valid outcome.

---

## Layout

```
src/
  strings.ts              every Malayalam string, in one place, never generated
  lib/
    malayalam.ts          surface patterns: stems, number words, status markers
    extract.ts            utterance → draft record (deterministic, offline)
    conversation.ts       which question to ask, and what an answer does
    useCall.ts            the call, phase by phase
    io.ts                 demo vs live speech, behind one interface
    types.ts  machine.ts  demoScript.ts
  components/             call surface, record sheet, medicine row
  app/api/
    transcribe/           Sarvam Saarika v2.5  (falls back to the seed transcript)
    speak/                Sarvam Bulbul v3     (falls back to silence)
```

## Dependencies

| | | |
|---|---|---|
| Speech-to-text | Sarvam **Saarika v2.5**, `language_code: ml-IN` | Saarika, not Saaras — Saaras translates to English and would destroy the verbatim record. Language is pinned rather than auto-detected, because detection drifts to English on clinical-noun-heavy speech. |
| Text-to-speech | Sarvam **Bulbul v3**, `pace 0.85` | Not v4-flash. v4-flash is the newer recommended model and has **no Malayalam** — it fails quietly. |
| Extraction | None | Deterministic. Runs offline, costs nothing, cannot hallucinate a drug name. |

Both speech models sit behind one `SpeechProvider` interface, so moving to
Google Cloud `ml-IN` is a config change.

## Limits, stated plainly

- Orma records what she **remembers**, not what the doctor said. A confidently
  wrong memory becomes a confidently wrong record. Asking discriminating
  questions narrows that gap; it does not close it.
- Orma gives no medical advice, interpretation or dosage suggestion. Every
  output is phrased as "you told me the doctor said".
- The browser prototype simulates a phone call. The real product is a toll-free
  call on a keypad phone, which needs telephony this prototype does not include.
- Only Malayalam is wired up. Another language shows the record and says so
  aloud rather than going silent.
