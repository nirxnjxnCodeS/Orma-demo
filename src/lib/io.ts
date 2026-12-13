/**
 * The two ways a call can happen.
 *
 * Both drive the same state machine and the same screen, so "demo" is not a
 * mock of the product — it is the product with scripted audio, which is what
 * lets the whole flow run on a machine with no API key.
 *
 *   DEMO (default)  speech is scripted; timings imitate a real call
 *   VOICE (no key)  you speak; Chrome's own Malayalam recogniser listens
 *   LIVE  (key set) real microphone, Saarika for speech-to-text, Bulbul for speech
 *
 * A phone line is a fourth adapter of the same shape: say() becomes TTS played
 * into the call, listen() becomes the caller's audio sent to speech-to-text.
 */

/** One line Orma says. `slow`: said more slowly, when she asked to hear it again or didn't answer. */
export type Spoken = { ml?: string; en: string; slow?: boolean };

/** What the screen should show besides subtitles: "speak now", or a problem to fix. */
export type CallHooks = {
  onListening?: (on: boolean) => void;
  onProblem?: (message: string | null) => void;
  /** VOICE only: words recognised so far in this turn. */
  onInterim?: (text: string) => void;
  /** VOICE only: an example answer for the question being asked. */
  onHint?: (hint: Spoken | null) => void;
};

export type CallMode = "demo" | "voice" | "live" | "phone";

/** The language the caller speaks. Malayalam is the product; English is for visitors. */
export type CallLang = "ml" | "en";

/**
 * An English call: Orma says only the English of each line, so the subtitle,
 * the voice and the transcript are all English. Everything else is unchanged.
 */
export function inLanguage(io: CallIO, lang: CallLang): CallIO {
  if (lang === "ml") return io;
  return { ...io, say: (line) => io.say({ en: line.en, slow: line.slow }) };
}

export type CallIO = {
  mode: CallMode;
  /** Orma speaks. Resolves when she has finished. */
  say(line: Spoken): Promise<void>;
  /** Wait for the speaker. `key` identifies which question is being answered. */
  listen(key: string, attempt: number): Promise<string>;
  /** Microphone level 0–1, for the halo. Demo synthesises a plausible envelope. */
  amplitude(): number;
  stop(): void;
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Reading pace for the scripted call. Slow on purpose: Orma talks to someone in
 * her seventies, and a demo that races through the read-back misrepresents it.
 */
function speakingTime(line: Spoken): number {
  const text = line.ml ?? line.en;
  // A slow line takes longer to say.
  return Math.min(line.slow ? 8000 : 6000, (900 + text.length * 55) * (line.slow ? 1.35 : 1));
}

export function createDemoIO(
  onSubtitle: (line: Spoken | null) => void,
  onHeard: (text: string) => void,
  answerFor: (key: string, attempt: number) => string,
  hooks: CallHooks = {},
): CallIO {
  let level = 0;
  let cancelled = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  /** A speech-like envelope: syllable-rate wobble under a slow breath. */
  const startEnvelope = () => {
    const started = Date.now();
    timer = setInterval(() => {
      const t = (Date.now() - started) / 1000;
      const syllable = 0.5 + 0.5 * Math.sin(t * 9.2);
      const breath = 0.55 + 0.45 * Math.sin(t * 1.3);
      level = Math.max(0, Math.min(1, syllable * breath * 0.85));
    }, 60);
  };
  const stopEnvelope = () => {
    if (timer) clearInterval(timer);
    timer = null;
    level = 0;
  };

  return {
    mode: "demo",
    async say(line) {
      if (cancelled) return;
      onSubtitle(line);
      startEnvelope();
      await wait(speakingTime(line));
      stopEnvelope();
    },
    async listen(key, attempt) {
      if (cancelled) return "";
      onSubtitle(null);
      hooks.onListening?.(true);
      // A beat before she starts: she is thinking, not typing.
      await wait(700);
      startEnvelope();
      const text = answerFor(key, attempt);
      await wait(Math.min(4000, 800 + text.length * 70));
      stopEnvelope();
      hooks.onListening?.(false);
      onHeard(text);
      return text;
    },
    amplitude: () => level,
    stop() {
      cancelled = true;
      stopEnvelope();
    },
  };
}

/**
 * Live call. Needs SARVAM_API_KEY on the server; the routes answer with
 * `keyMissing` when it is absent, and the caller falls back to demo.
 */
export function createLiveIO(
  onSubtitle: (line: Spoken | null) => void,
  onHeard: (text: string) => void,
  hooks: CallHooks = {},
  lang: CallLang = "ml",
): CallIO {
  let analyser: AnalyserNode | null = null;
  let context: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let buffer: Uint8Array | null = null;
  let cancelled = false;

  async function ensureMic() {
    if (stream) return;
    // The browser's own noise suppression helps a lot in a crowded room.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    context = new AudioContext();
    // Created after awaits, so the browser may start it suspended: then the
    // level reads flat and every turn looks like silence.
    await context.resume().catch(() => undefined);
    const source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    buffer = new Uint8Array(analyser.fftSize);
  }

  function rms(): number {
    if (!analyser || !buffer) return 0;
    analyser.getByteTimeDomainData(buffer as Uint8Array<ArrayBuffer>);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) {
      const v = (buffer[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / buffer.length);
  }

  return {
    mode: "live",
    async say(line) {
      if (cancelled) return;
      onSubtitle(line);
      // A network blip or a bad reply must not stop the call: the caption is
      // already on screen, so carry on without the audio (audit M9).
      let data: { audio?: string } = {};
      try {
        const res = await fetch("/api/speak", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: line.ml ?? line.en, lang, ...(line.slow ? { pace: 0.7 } : {}) }),
        });
        data = await res.json();
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
        return;
      }
      if (!data.audio) return;
      await new Promise<void>((resolve) => {
        const audio = new Audio(`data:audio/mp3;base64,${data.audio}`);
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        void audio.play().catch(() => resolve());
      });
    },
    async listen(key?: string) {
      if (cancelled) return "";
      onSubtitle(null);
      try {
        await ensureMic();
      } catch {
        hooks.onProblem?.(
          "Microphone is blocked. Allow it for this site (the icon left of the address bar) and for your browser in System Settings → Privacy & Security → Microphone, then call again.",
        );
        return "";
      }
      if (!stream) return "";
      hooks.onListening?.(true);

      const recorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "",
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.start();

      // Calibrate against the room for 500ms, then treat silence as relative to
      // it. A fixed threshold never ends the turn in a noisy OPD corridor.
      const samples: number[] = [];
      const calibrateUntil = Date.now() + 500;
      while (Date.now() < calibrateUntil) {
        samples.push(rms());
        await wait(50);
      }
      const ambient = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
      const threshold = Math.max(0.02, ambient * 1.8);

      // Open questions ("what did the doctor say?") get long pauses and up to
      // 27 s (Saarika's limit is 30). A short answer ("twice a day") ends sooner.
      const open = !key || OPEN_KEYS.some((k) => key.startsWith(k));
      // The first account of the visit is long and full of pauses: wait longest there.
      const quietFor = key === "utterance" ? 6000 : open ? 4000 : 2500;
      const hardStop = Date.now() + (open ? 27000 : 12000);
      let lastVoice = Date.now();
      let peak = 0;
      let spoke = false;
      endTurnNow = false;
      while (Date.now() < hardStop && !cancelled && !endTurnNow) {
        const level = rms();
        // Once she has spoken, chatter well below her own voice counts as
        // quiet: in a crowded room the room never goes silent.
        // Her voice drops as she goes on: a softer phrase is still her, not the room.
        const bar = spoke ? Math.max(threshold, peak * (open ? 0.2 : 0.35)) : threshold;
        if (level > bar) {
          lastVoice = Date.now();
          if (level > threshold) {
            spoke = true;
            peak = Math.max(peak, level);
          }
        }
        if (Date.now() - lastVoice > quietFor) break;
        await wait(80);
      }
      endTurnNow = false;

      recorder.stop();
      await new Promise<void>((r) => {
        recorder.onstop = () => r();
      });

      hooks.onListening?.(false);
      if (cancelled) return "";

      // Chrome labels its recording "audio/webm;codecs=opus", which Sarvam
      // rejects (400). Re-encode as 16 kHz mono WAV, which every STT accepts;
      // if decoding fails, fall back to a plain "audio/webm" label.
      const recorded = new Blob(chunks);
      let upload: Blob;
      let name: string;
      try {
        upload = await toWav16k(recorded, context!);
        name = "turn.wav";
      } catch {
        upload = new Blob([recorded], { type: "audio/webm" });
        name = "turn.webm";
      }

      const form = new FormData();
      form.append("audio", upload, name);
      form.append("lang", lang);
      let text = "";
      try {
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = (await res.json()) as { transcript?: string; error?: string };
        text = data.transcript ?? "";
        if (data.error) {
          hooks.onProblem?.(`Sarvam couldn't read the audio (${data.error}). Try the call again.`);
        } else if (!text.trim()) {
          hooks.onProblem?.(
            "Orma didn't catch anything. Start speaking after Orma finishes, then stay quiet for 4 seconds to end your turn.",
          );
        } else {
          hooks.onProblem?.(null);
        }
      } catch {
        hooks.onProblem?.("Couldn't reach the speech service. Check the internet connection and try again.");
      }
      onHeard(text);
      return text;
    },
    amplitude: () => Math.min(1, rms() * 3.5),
    stop() {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close();
      stream = null;
      context = null;
    },
  };
}

/** Keys whose answers are long and open: a longer pause before the turn ends. */
const OPEN_KEYS = ["utterance", "whichTablets", "anythingElse", "checkin-open", "ask-", "family-message"];
let endTurnNow = false;
/** "Done speaking": the person on the call ends their turn now (live calls). */
export function finishTurn() {
  endTurnNow = true;
}

/* ── VOICE: the browser listens ─────────────────────────────────────────── */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onsoundstart: (() => void) | null;
  onsoundend: (() => void) | null;
};

function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Chrome (desktop and Android) recognises Malayalam. Safari and Firefox don't. */
export const canSpeakInBrowser = () => recognitionClass() !== null;

/**
 * Speak to Orma with no API key. Chrome's built-in recogniser (ml-IN) does the
 * speech-to-text; everything after that — extraction, the questions, the
 * record — is the same code the phone call runs. Orma's side is subtitles at
 * reading pace, as in the demo; desktop Chrome has no Malayalam voice.
 */
export function createBrowserIO(
  onSubtitle: (line: Spoken | null) => void,
  onHeard: (text: string) => void,
  hintFor: (key: string, attempt: number) => Spoken | null,
  hooks: CallHooks = {},
  lang: CallLang = "ml",
): CallIO {
  const Rec = recognitionClass();
  let level = 0;
  let cancelled = false;
  let active: Recognition | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const startEnvelope = () => {
    const started = Date.now();
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      const t = (Date.now() - started) / 1000;
      level = Math.max(0, Math.min(1, (0.5 + 0.5 * Math.sin(t * 9.2)) * (0.55 + 0.45 * Math.sin(t * 1.3)) * 0.85));
    }, 60);
  };
  const stopEnvelope = () => {
    if (timer) clearInterval(timer);
    timer = null;
    level = 0;
  };

  function recognise(): Promise<string> {
    return new Promise((resolve) => {
      if (!Rec) {
        hooks.onProblem?.("Speaking needs Chrome — this browser has no Malayalam speech recognition.");
        resolve("");
        return;
      }
      const rec = new Rec();
      active = rec;
      rec.lang = lang === "en" ? "en-IN" : "ml-IN";
      rec.continuous = true; // one long sentence about four medicines has pauses in it
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finals = "";
      let interim = "";
      let quiet: ReturnType<typeof setTimeout> | null = null;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (quiet) clearTimeout(quiet);
        clearTimeout(hard);
        try {
          rec.stop();
        } catch {
          /* already stopped */
        }
        active = null;
        resolve(`${finals} ${interim}`.replace(/\s+/g, " ").trim());
      };
      // Her turn ends after a pause, as on the phone. Longer before she has said
      // anything, so a slow start isn't cut off.
      const armQuiet = (ms: number) => {
        if (quiet) clearTimeout(quiet);
        quiet = setTimeout(finish, ms);
      };
      const hard = setTimeout(finish, 45000);
      armQuiet(9000);

      rec.onresult = (e) => {
        interim = "";
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
          const r = e.results[i];
          if (r.isFinal) finals += ` ${r[0].transcript}`;
          else interim += ` ${r[0].transcript}`;
        }
        hooks.onInterim?.(`${finals} ${interim}`.trim());
        armQuiet(3000);
      };
      rec.onsoundstart = startEnvelope;
      rec.onsoundend = stopEnvelope;
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          hooks.onProblem?.(
            "Microphone is blocked. Allow it for this site (the icon left of the address bar), then call again.",
          );
        } else if (e.error === "network") {
          hooks.onProblem?.("Chrome's speech recognition needs the internet. Check the connection and call again.");
        } else if (e.error === "language-not-supported") {
          hooks.onProblem?.("This browser can't recognise Malayalam. Use Chrome on a computer or Android phone.");
        }
        // "no-speech" and "aborted" just end the turn; Orma asks again.
        finish();
      };
      // Chrome ends a session on its own now and then; keep listening until the pause.
      rec.onend = () => {
        if (done || cancelled) return finish();
        try {
          rec.start();
        } catch {
          finish();
        }
      };
      try {
        rec.start();
      } catch {
        finish();
      }
    });
  }

  return {
    mode: "voice",
    async say(line) {
      if (cancelled) return;
      onSubtitle(line);
      startEnvelope();
      await wait(speakingTime(line));
      stopEnvelope();
    },
    async listen(key, attempt) {
      if (cancelled) return "";
      onSubtitle(null);
      hooks.onHint?.(hintFor(key, attempt));
      hooks.onInterim?.("");
      hooks.onListening?.(true);
      const text = await recognise();
      stopEnvelope();
      hooks.onListening?.(false);
      hooks.onHint?.(null);
      hooks.onInterim?.("");
      if (cancelled) return "";
      if (text) hooks.onProblem?.(null);
      onHeard(text);
      return text;
    },
    amplitude: () => level,
    stop() {
      cancelled = true;
      stopEnvelope();
      try {
        active?.abort();
      } catch {
        /* nothing listening */
      }
      active = null;
    },
  };
}

/** Decode any recording the browser made and write it as 16 kHz, 16-bit mono WAV. */
async function toWav16k(blob: Blob, context: BaseAudioContext): Promise<Blob> {
  const decoded = await context.decodeAudioData(await blob.arrayBuffer());
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const pcm = (await offline.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i += 1) {
    const x = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}
