/**
 * The two ways a call can happen.
 *
 * Both drive the same state machine and the same screen, so "demo" is not a
 * mock of the product — it is the product with scripted audio, which is what
 * lets the whole flow run on a machine with no API key.
 *
 *   DEMO (default)  speech is scripted; timings imitate a real call
 *   LIVE  (key set) real microphone, Saarika for speech-to-text, Bulbul for speech
 */

export type Spoken = { ml?: string; en: string };

export type CallIO = {
  mode: "demo" | "live";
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
  return Math.min(6000, 900 + text.length * 55);
}

export function createDemoIO(
  onSubtitle: (line: Spoken | null) => void,
  onHeard: (text: string) => void,
  answerFor: (key: string, attempt: number) => string,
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
      // A beat before she starts: she is thinking, not typing.
      await wait(700);
      startEnvelope();
      const text = answerFor(key, attempt);
      await wait(Math.min(4000, 800 + text.length * 70));
      stopEnvelope();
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
): CallIO {
  let analyser: AnalyserNode | null = null;
  let context: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let buffer: Uint8Array | null = null;
  let cancelled = false;

  async function ensureMic() {
    if (stream) return;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    context = new AudioContext();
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
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: line.ml ?? line.en }),
      });
      const data = await res.json();
      if (!data.audio) return;
      await new Promise<void>((resolve) => {
        const audio = new Audio(`data:audio/mp3;base64,${data.audio}`);
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        void audio.play().catch(() => resolve());
      });
    },
    async listen() {
      if (cancelled) return "";
      onSubtitle(null);
      await ensureMic();
      if (!stream) return "";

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

      let lastVoice = Date.now();
      const hardStop = Date.now() + 30000;
      while (Date.now() < hardStop && !cancelled) {
        if (rms() > threshold) lastVoice = Date.now();
        if (Date.now() - lastVoice > 4000) break;
        await wait(80);
      }

      recorder.stop();
      await new Promise<void>((r) => {
        recorder.onstop = () => r();
      });

      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      const form = new FormData();
      form.append("audio", blob, "turn.webm");
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json();
      const text: string = data.transcript ?? "";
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
