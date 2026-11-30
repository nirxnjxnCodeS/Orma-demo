# How we built Orma

*Dictated with Wispr Flow by Niranjan, then lightly edited.*

## The problem

We built Orma for elderly patients in Kerala. When they leave an OPD, the
doctor's instructions are spoken, and the prescription is in English that most
of them can barely read. By evening half of it is forgotten, and nothing carries
over to the next visit. Their children are often in the Gulf, or in Bangalore
like me, or elsewhere in the country, and they hear about a dose change weeks
later.

## Why a phone call, not an app

Most of these patients use a keypad phone with no internet, and many can't read
small text. Their own voice, in Malayalam, is the one thing that always works.
So she makes a free call after the visit, Orma calls her back, and she just tells
it what the doctor said, the way she'd tell a neighbour.

## Why we didn't use AI to pick out the medicines

A model would turn something like "the white tablet" into a real drug name.
That's dangerous: it's basically inventing a new prescription. So the extractor
is rule-based. It reads Malayalam stems, number words, and words like "stopped"
or "changed". Rules can't invent a name nobody said, and it runs for free, with
no API key.

## The hardest part: രണ്ട് (randu)

In Malayalam, രണ്ട് can mean two tablets or twice a day, and getting that wrong
doubles the dose. So Orma never guesses. It asks, "two tablets, or twice a day?"
And it never asks "is that right?", because elderly patients say yes just to be
polite. My grandmother does exactly that. If it's still unclear after two tries,
the medicine is left marked unconfirmed, so her family can check it with her
later.

## What we got wrong, and fixed

- Our first design looked generic, so we redesigned it to be calm and easy to
  read.
- We tested the extractor on the ways people actually talk: a number said as a
  digit, "stop" said in English. People here speak Manglish, Malayalam mixed
  with English words, and the extractor has to handle that. Nine of our twenty
  test phrases failed at first; we fixed all nine (`npm test`).
- We added **Speak to Orma yourself**, so anyone can talk to Orma in Malayalam
  in Chrome, without an API key.

## Who did what

I built most of the app: the call flow, the family dashboard and the rest.
My partner Manjusha added the before-or-after-food questions, the "anything
else?" question at the end, and fixes for how Malayalam letters are written, so
the same word typed two ways still matches. She is also preparing the video and
wrote the video scripts.

## What's next

- Connect a real phone line using Exotel. It's the same call, just with a
  different audio connection.
- Let family link to the patient's number, with her pressing 1 to give consent.
- Run a pilot with 50 to 100 patients at two or three hospitals in one district
  in Kerala, and in Bangalore. A family friend here in Bangalore is a doctor; we'll
  pitch it to him first, to reach more elderly patients.
