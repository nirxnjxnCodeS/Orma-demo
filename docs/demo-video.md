# Demo video — shot list

**Hard limits:** YouTube, public or unlisted, **3 minutes or less**. Vimeo and
Drive links are rejected. Show the product working.

**Setup before recording**
- `npm run dev`, browser at phone width (~390px) so it reads as a phone.
- Have the Malayalam sentence ready to say out loud, or run demo mode.
- Press `G` once if you want the English gloss visible for non-Malayalam judges.
  Recommended: leave it OFF for the first run, ON for the record sheet.
- Record in one take. Editing costs more time than a retake.

---

## 0:00–0:25 · The problem

Screen: the clinic prescription, or just the idle call screen.

> "My grandmother comes back from the OPD with a prescription handwritten in
> English and instructions the doctor said out loud. By evening half of it is
> gone. Nothing is written down anywhere, so at the next visit the doctor asks
> what changed, and nobody knows."

> "She reads Malayalam perfectly well. What she can't do is read English
> handwriting or type Malayalam on a phone. So Orma listens instead."

## 0:25–1:10 · The call

Press **Call Orma**. Let the ring and the prompt play. Then speak — or let demo
mode speak:

> ഡോക്ടർ പറഞ്ഞു ഷുഗർ കൂടുതലാണെന്ന്. വെള്ള ഗുളിക രണ്ട് കഴിക്കണം. പ്രഷറിന്റെ ഗുളിക പഴയതുപോലെ
> തന്നെ. രാത്രിയിലെ ഗുളിക പകുതിയാക്കി. പിങ്ക് ഗുളിക നിർത്താൻ പറഞ്ഞു. ഒരു ബ്ലഡ് ടെസ്റ്റും
> എടുക്കണം. അടുത്ത മാസം വരാൻ പറഞ്ഞു. അത്രേയുള്ളൂ.

Say nothing over the record sheet rising. Let it be watched.

> "One sentence. Malayalam grammar, English medicine words — that's how people
> actually talk. Four medicines, one new, one unchanged, one halved, one stopped."

## 1:10–1:50 · The part that matters

Let the **രണ്ട്** question play. Then, over the re-ask:

> "രണ്ട് means two. It doesn't say two of what — two tablets, or twice a day.
> That's a doubled dose. So Orma doesn't guess. It asks."

She repeats the number. Orma says it didn't catch that and asks again. Then
she says രണ്ടുനേരം and the row closes.

> "This ambiguity exists in Malayalam and has no English equivalent. A product
> translated into Malayalam would never find it."

## 1:50–2:20 · The rule

Point at a row.

> "It says വെള്ള ഗുളിക — white tablet. Not Metformin. It never resolves her words
> into a drug name, because guessing a drug name means inventing a prescription.
> That's also why the extraction is rule-based, not a model: rules can't invent
> a name that was never said."

> "Every question is a real question. Never 'is that right?' — she'd say yes to
> be polite, and that confirms nothing."

## 2:20–2:50 · It keeps working

Press **Simulate dose call**, then **Simulate pre-visit call**.

> "A call at each dose time. Two 'later' answers and family is told. Before the
> next appointment, it reads out only what changed — so she walks in able to
> answer the question nobody could answer before."

## 2:50–3:00 · Close

> "No app, no smartphone, no internet. It runs with no API key at all —
> `docker compose up` and it's the full flow. Orma records what she was told,
> and repeats it back."

---

## Do not say
- Don't claim it's deployed to real phones. It simulates a call in the browser.
- Don't claim medical accuracy. Orma gives no advice; it records and repeats.
- Don't oversell the language coverage. Malayalam is what's wired up.
