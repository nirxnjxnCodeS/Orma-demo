"use client";

import { useEffect, useRef, useState } from "react";
import { onHistoryChange } from "@/lib/history";
import { clearNote, loadNote, playNote, saveNote, type FamilyNote } from "@/lib/note";
import { Icon } from "./Icon";

const MAX_SECONDS = 20;
const BARS = 32;

type Rec = {
  recorder: MediaRecorder;
  stream: MediaStream;
  ctx: AudioContext;
  raf: number;
  timer: ReturnType<typeof setInterval>;
};

/**
 * The family records a few words; Orma plays them to her at the start of the
 * next reminder call. The waveform is her voice level, live, so it is obvious
 * the microphone is hearing you.
 */
export function NoteRecorder({ who, from }: { who: string; from: string }) {
  const [note, setNote] = useState<FamilyNote | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "saving">("idle");
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const bars = useRef<Array<HTMLSpanElement | null>>([]);
  const rec = useRef<Rec | null>(null);

  useEffect(() => {
    const sync = () => setNote(loadNote());
    sync();
    return onHistoryChange(sync);
  }, []);

  // Release the microphone if the page goes away mid-recording.
  useEffect(
    () => () => {
      const r = rec.current;
      if (!r) return;
      cancelAnimationFrame(r.raf);
      clearInterval(r.timer);
      r.stream.getTracks().forEach((t) => t.stop());
      void r.ctx.close();
    },
    [],
  );

  function stop() {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    cancelAnimationFrame(r.raf);
    clearInterval(r.timer);
    if (r.recorder.state !== "inactive") r.recorder.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    void r.ctx.close();
    setState("saving");
  }

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const started = Date.now();
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
        const reader = new FileReader();
        reader.onload = () => {
          saveNote({ data: String(reader.result), seconds, from, recordedAt: Date.now(), playedAt: null });
          setState("idle");
        };
        reader.readAsDataURL(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
      };

      const tick = () => {
        analyser.getByteFrequencyData(data);
        bars.current.forEach((el, i) => {
          if (!el) return;
          const v = data[2 + (i % (data.length - 2))] / 255;
          el.style.transform = `scaleY(${(0.1 + v * 0.9).toFixed(3)})`;
        });
        if (rec.current) rec.current.raf = requestAnimationFrame(tick);
      };

      const timer = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        setSecs(s);
        if (s >= MAX_SECONDS) stop();
      }, 200);

      rec.current = { recorder, stream, ctx, raf: requestAnimationFrame(tick), timer };
      recorder.start();
      setSecs(0);
      setState("recording");
    } catch {
      setError(`Couldn't use the microphone. Allow it in the browser to record a note for ${who}.`);
    }
  }

  async function listen() {
    if (!note || playing) return;
    setPlaying(true);
    await playNote(note.data);
    setPlaying(false);
  }

  const clock = (s: number) => `0:${String(s).padStart(2, "0")}`;

  return (
    <section className="mt-20 max-w-3xl">
      <h2 className="font-serif text-[1.9rem] font-semibold tracking-[-0.01em] text-ink">A note for {who}</h2>
      <p className="mt-1 text-[0.95rem] text-ink-2">
        Record a few words. Orma plays them to {who} at the start of the next reminder call.
      </p>

      <div className="mt-6 border-t border-ink pt-6">
        {state === "recording" ? (
          <div className="animate-fade flex items-center gap-5">
            <button
              type="button"
              onClick={stop}
              aria-label="Stop recording"
              className="grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-st-stopped text-white shadow-[0_0_0_6px_rgb(163_40_28/0.15)]"
            >
              <Icon name="stop" size={20} />
            </button>
            <div className="flex h-12 flex-1 items-center gap-[3px]" aria-hidden="true">
              {Array.from({ length: BARS }, (_, i) => (
                <span
                  key={i}
                  ref={(el) => {
                    bars.current[i] = el;
                  }}
                  className="h-full w-[3px] origin-center rounded-full bg-halo transition-transform duration-75"
                  style={{ transform: "scaleY(0.1)" }}
                />
              ))}
            </div>
            <span className="font-serif text-[1.6rem] font-semibold text-ink tabular-nums">
              {clock(secs)}
              <span className="text-[1rem] font-normal text-ink-3"> / {clock(MAX_SECONDS)}</span>
            </span>
          </div>
        ) : state === "saving" ? (
          <p className="animate-fade font-serif text-[1.3rem] text-ink-3 italic">Saving…</p>
        ) : note ? (
          <div className="animate-rise flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={() => void listen()}
              aria-label={playing ? "Playing" : "Play the note"}
              className={`grid size-14 shrink-0 cursor-pointer place-items-center rounded-full bg-call-bg text-halo transition-transform duration-300 hover:scale-105 ${
                playing ? "shadow-[0_0_0_6px_rgb(232_176_74/0.2)]" : ""
              }`}
            >
              <Icon name="play" size={20} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-serif text-[1.35rem] leading-tight font-semibold text-ink">
                Voice note from {note.from} · {note.seconds}s
              </p>
              {note.playedAt ? (
                <p className="text-[0.95rem] text-ok">Played to {who} during the reminder call at {fmtTime(note.playedAt)}.</p>
              ) : (
                <p className="text-[0.95rem] text-accent">Will play at {who}&apos;s next reminder call.</p>
              )}
            </div>
            <div className="flex gap-4 text-[0.9rem]">
              <button type="button" onClick={() => void start()} className="cursor-pointer text-ink-2 underline underline-offset-2 hover:text-ink">
                Record again
              </button>
              <button type="button" onClick={clearNote} className="cursor-pointer text-ink-3 underline underline-offset-2 hover:text-ink-2">
                Delete
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            className="group inline-flex cursor-pointer items-center gap-3 rounded-full bg-ink py-3 pr-6 pl-3 font-bold text-paper"
          >
            <span className="grid size-9 place-items-center rounded-full bg-halo text-call-bg transition-transform duration-300 group-hover:scale-110">
              <Icon name="mic" size={18} />
            </span>
            Record a voice note
          </button>
        )}
        {error && <p className="mt-3 text-[0.95rem] text-st-stopped">{error}</p>}
      </div>
    </section>
  );
}

function fmtTime(ms: number) {
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
