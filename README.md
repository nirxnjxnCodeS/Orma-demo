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

**To speak to it yourself, still with no key:** open it in Chrome and press
**Speak to Orma yourself**. Chrome's own Malayalam recognition listens; the
extraction, the questions and the record are the same code. While Orma waits,
the screen shows the words as they are recognised and an example of what to say.

To run it with Sarvam's speech models, for both her voice and Orma's, add a key:

```bash
cp .env.example .env     # then fill in SARVAM_API_KEY
docker compose up --build
```

Without Docker: `npm install && npm run dev`. Extractor tests: `npm test`.

How and why we built it, in our own words: [docs/how-we-built.md](docs/how-we-built.md).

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

After the visit call, two more calls can be tried from the same screen: the
**dose reminder** and the **day-before-visit call**. In the real product those
arrive on their own, days later.

**Every line has an English subtitle.** Orma speaks Malayalam; the English sits
under each line on screen, always on. In demo mode the English comes from
`strings.ts` and a short dictionary of the patient's words (`src/lib/english.ts`).
On a live call the patient's words are translated by Sarvam Translate
(`/api/translate`). The subtitle is a gloss for the viewer — the record itself
keeps her Malayalam exactly, and "വെള്ള ഗുളിക" is subtitled "white tablet", never
a drug name.

`D` shows the state machine (presenter aid).

## One call, three ways to carry the audio — and the phone line is the fourth

Everything that makes Orma Orma — extraction, the questions, the record, the
reminders — is written against one small interface, `CallIO` in `src/lib/io.ts`:

```ts
say(line)            // Orma speaks; resolves when she has finished
listen(key, attempt) // wait for the patient; resolves with what she said
```

| Adapter | `say` | `listen` | Needs |
|---|---|---|---|
| **Demo** (default) | subtitles at reading pace | scripted answers | nothing |
| **Voice** | subtitles at reading pace | Chrome, `ml-IN` | Chrome |
| **Live** | Sarvam Bulbul v3 | Sarvam Saarika v2.5 | `SARVAM_API_KEY` |
| **Phone** (branch `phone-exotel`) | Bulbul audio played into the call | her answer recorded, then Saarika | Exotel + a tunnel ([setup](docs/phone-setup.md)) |

The phone adapter is the same two functions over a call's audio stream:
Exotel (Indian numbers, including toll-free) streams call audio over a
WebSocket, and Sarvam documents that exact pairing. Nothing above the
interface changes, which is why the prototype runs
in a browser without being a different product: swap the adapter, keep the call.

## Two views

| | Who it's for | What it shows |
|---|---|---|
| **Patient's call** | Shows the judges what happens on the call. On her keypad phone this is voice only. | The call as a conversation, Malayalam with English subtitles, and what Orma is writing down. |
| **Family dashboard** | The patient's family, on any phone or laptop. English. | Current medicines, a missed-dose alert, and the full call history — each call with a one-line summary and the whole conversation. |

Calls are saved in the browser (localStorage), so history survives a refresh.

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
    io.ts                 demo / voice / live speech, behind one interface (CallIO)
    english.ts            Malayalam → English subtitles (dictionary + Sarvam, cached)
    history.ts            saved calls and patient profile (localStorage)
    types.ts  machine.ts  demoScript.ts
  components/
    AppShell.tsx          the two views
    PatientCall.tsx       the call, with subtitles, and what Orma is writing down
    FamilyDashboard.tsx   medicines, alerts, call history
  app/api/
    transcribe/           Sarvam Saarika v2.5  (falls back to the seed transcript)
    speak/                Sarvam Bulbul v3     (falls back to silence)
    translate/            Sarvam Translate     (English subtitles; falls back to the dictionary)
```

## Dependencies

| | | |
|---|---|---|
| Speech-to-text | Sarvam **Saarika v2.5**, `language_code: ml-IN` | Saarika, not Saaras — Saaras translates to English and would destroy the verbatim record. Language is pinned rather than auto-detected, because detection drifts to English on clinical-noun-heavy speech. |
| Text-to-speech | Sarvam **Bulbul v3**, `pace 0.85` | Not v4-flash. v4-flash is the newer recommended model and has **no Malayalam** — it fails quietly. |
| Translation | Sarvam **Translate** (`sarvam-translate:v1`), ml-IN → en-IN | Display only. Subtitles under her words; the record is never rewritten. |
| Speech-to-text, keyless | Chrome Web Speech API, `ml-IN` | Only for **Speak to Orma yourself** when no key is set. Chrome sends the audio to Google; it works in Chrome, Edge and Android, not Safari or Firefox. |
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
  call on a keypad phone, which needs telephony this prototype does not include —
  it is one more `CallIO` adapter (see above), not a rewrite.
- Only Malayalam is wired up. Another language shows the record and says so
  aloud rather than going silent.
- **History is stored in the browser**, on one device. The real product keeps it
  on a server, against the patient's phone number.
- **No real logins yet.** The dashboard opens as a demo family member. Planned
  linking: a family member signs up with their own number and enters the
  patient's number; on her next call Orma asks her (in Malayalam) whether to
  share her record, and she presses 1 to allow. Her phone number is the link,
  and her keypress is her consent.
- **No prescription upload or verification.** Orma only knows what she
  remembers; nobody checks it against the written prescription. A future
  version could let a family member or pharmacist upload the prescription and
  mark each row as matching or not, with a human confirming every line —
  automatic reading of handwriting risks inventing a drug name, the exact
  failure Orma is built to avoid.
