/**
 * One phone call over Exotel's Voicebot applet (AgentStream, bidirectional).
 *
 * Exotel opens a WebSocket to us and streams her audio as base64 16-bit
 * 8 kHz mono PCM. We stream Orma's audio back the same way. Turn-taking:
 *
 *   Orma speaks (Bulbul) → wait until Exotel says it has played (mark)
 *   → listen: her turn starts when the line gets louder than the room,
 *     and ends after a pause → Saarika → the conversation decides what's next
 *
 * No barge-in: while Orma is speaking, the line is not listened to — an elderly
 * caller shouldn't be cut off by her own echo.
 *
 * When the conversation ends we close the socket; Exotel then moves to the
 * next applet in the flow (Hangup).
 */

import { contextFor, onHangUp, sessionFor } from "./phone";
import { STRINGS } from "@/strings";
import { speakForPhone, transcribe } from "./sarvam";

/** The parts of a `ws` WebSocket we use (no type dependency on the package). */
export type MediaSocket = {
  send(data: string): void;
  close(): void;
  on(event: "message", listener: (data: unknown) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  on(event: "error", listener: (err: Error) => void): unknown;
};

export type Speech = {
  /** Text → WAV (any rate; converted to 8 kHz). */
  speak(text: string, lang?: "ml" | "en", slow?: boolean): Promise<Buffer | null>;
  /** 16 kHz mono 16-bit WAV of her turn → her words. */
  hear(wav16k: Buffer, lang?: "ml" | "en"): Promise<string>;
};

const defaultSpeech: Speech = {
  speak: (text, lang, slow) => speakForPhone(text, lang, slow),
  hear: (wav, lang) => transcribe(new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "turn.wav", lang),
};

const RATE = 8000;
/** Outgoing chunks: a multiple of 320 bytes and at least 3.2 KB (Exotel's rule). */
const CHUNK = 3200;
const PAUSE_MS = Number(process.env.PHONE_PAUSE_MS || 2500);
/**
 * Open questions ("what did the doctor say?") get a longer pause: an older
 * speaker stops to remember the next tablet mid-list, and that isn't the end.
 */
const LONG_PAUSE_MS = Number(process.env.PHONE_LONG_PAUSE_MS || 3500);
const OPEN_QUESTIONS = ["ask-open", "ask-more", "checkin-open", "checkin-more", "checkin-since", "checkin-trend", "utterance", "anythingElse", "whichTablets"];
const NO_SPEECH_MS = 9000;
const MAX_TURN_MS = 25000;
/** Packets louder than this are never treated as background noise. */
const QUIET_MAX = 900;
/** However noisy the line, a voice this loud always counts as speech. */
const VOICE_MAX_THRESHOLD = 1200;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The PCM samples inside a WAV (assumed 8 kHz mono 16-bit, as speakForPhone returns). */
export function wavData(wav: Buffer): Buffer {
  if (wav.toString("ascii", 0, 4) !== "RIFF") return wav;
  let off = 12;
  while (off + 8 <= wav.length) {
    const id = wav.toString("ascii", off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === "data") return wav.subarray(off + 8, Math.min(wav.length, off + 8 + size));
    off += 8 + size + (size % 2);
  }
  return Buffer.alloc(0);
}

/** 8 kHz PCM → 16 kHz WAV for Saarika (linear interpolation). */
export function to16kWav(pcm8k: Buffer): Buffer {
  const n = Math.floor(pcm8k.length / 2);
  const out = Buffer.alloc(44 + n * 4);
  for (let i = 0; i < n; i += 1) {
    const a = pcm8k.readInt16LE(i * 2);
    const b = i + 1 < n ? pcm8k.readInt16LE((i + 1) * 2) : a;
    out.writeInt16LE(a, 44 + i * 4);
    out.writeInt16LE(Math.round((a + b) / 2), 44 + i * 4 + 2);
  }
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + n * 4, 4);
  out.write("WAVE", 8);
  out.write("fmt ", 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(16000, 24);
  out.writeUInt32LE(32000, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(n * 4, 40);
  return out;
}

function rms(pcm: Buffer): number {
  const n = Math.floor(pcm.length / 2);
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const v = pcm.readInt16LE(i * 2);
    sum += v * v;
  }
  return Math.sqrt(sum / n);
}

/** Every fixed line Orma says, in both languages. Medicine questions are not here: they carry her words. */
const FIXED_LINES = new Set<string>(
  Object.values(STRINGS).flatMap((group) =>
    Object.values(group as Record<string, unknown>).flatMap((v) => {
      const line = v as { ml?: unknown; en?: unknown };
      return [line?.ml, line?.en].filter((t): t is string => typeof t === "string" && !t.includes("{"));
    }),
  ),
);
const voiceCache = new Map<string, Promise<Buffer | null>>();

export function handleExotelStream(ws: MediaSocket, speech: Speech = defaultSpeech): void {
  let streamSid = "";
  let closed = false;
  let session: ReturnType<typeof sessionFor> | null = null;
  const marks = new Map<string, () => void>();
  let markSeq = 0;

  // Listening state for the current turn.
  let turn: {
    resolve: (pcm: Buffer | null) => void;
    pause: number;
    elapsed: number;
    floor: number;
    floorN: number;
    started: boolean;
    lastVoice: number;
    pre: Buffer[];
    frames: Buffer[];
  } | null = null;

  /** Fixed lines ("One moment", "Take care") are made once and reused. */
  const voiceFor = (text: string, lang: "ml" | "en", slow = false): Promise<Buffer | null> => {
    const key = `${lang}:${slow ? "slow:" : ""}${text}`;
    const hit = voiceCache.get(key);
    if (hit) return hit;
    const made = speech.speak(text, lang, slow).catch(() => null);
    if (FIXED_LINES.has(text)) {
      voiceCache.set(key, made);
      // A failed one isn't kept, so the next call tries again.
      void made.then((b) => {
        if (!b) voiceCache.delete(key);
      });
    }
    return made;
  };

  const send = (msg: object) => {
    if (!closed) ws.send(JSON.stringify(msg));
  };

  const endTurn = (pcm: Buffer | null) => {
    const t = turn;
    turn = null;
    t?.resolve(pcm);
  };

  /** Her side of the line, one Exotel media packet at a time. */
  const onAudio = (pcm: Buffer) => {
    const t = turn;
    if (!t) return; // Orma is speaking, or thinking: not her turn.
    const ms = (pcm.length / 2 / RATE) * 1000;
    t.elapsed += ms;
    const level = rms(pcm);

    // Learn how loud the line is when she is quiet. Only quiet packets count:
    // if she starts talking straight away, her voice must not become the
    // "background" — then she would never be heard.
    if (!t.started && level < QUIET_MAX) {
      t.floor = (t.floor * t.floorN + level) / (t.floorN + 1);
      t.floorN = Math.min(t.floorN + 1, 20);
    }
    const threshold = Math.min(VOICE_MAX_THRESHOLD, Math.max(350, t.floor * 2.5));

    if (level > threshold) {
      if (!t.started) {
        t.started = true;
        t.frames = [...t.pre]; // keep the start of her first word
      }
      t.lastVoice = t.elapsed;
    }
    if (t.started) t.frames.push(pcm);
    else {
      t.pre.push(pcm);
      if (t.pre.length > 4) t.pre.shift();
    }

    if (t.started && t.elapsed - t.lastVoice > t.pause) endTurn(Buffer.concat(t.frames));
    else if (!t.started && t.elapsed > NO_SPEECH_MS) endTurn(null);
    else if (t.started && t.elapsed > MAX_TURN_MS) endTurn(Buffer.concat(t.frames));
  };

  const listen = (pause: number) =>
    new Promise<Buffer | null>((resolve) => {
      turn = { resolve, pause, elapsed: 0, floor: 0, floorN: 0, started: false, lastVoice: 0, pre: [], frames: [] };
    });

  /** Orma says one line; resolves when Exotel reports it played (or a safe timeout). */
  const play = async (audio: Promise<Buffer | null>) => {
    const wav = await audio.catch(() => null);
    if (!wav || closed) return;
    const pcm = wavData(wav);
    for (let off = 0; off < pcm.length; off += CHUNK) {
      let chunk = pcm.subarray(off, off + CHUNK);
      if (chunk.length < CHUNK) chunk = Buffer.concat([chunk, Buffer.alloc(CHUNK - chunk.length)]);
      send({ event: "media", stream_sid: streamSid, media: { payload: chunk.toString("base64") } });
    }
    const name = `orma-${markSeq++}`;
    const durationMs = (pcm.length / 2 / RATE) * 1000;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        marks.delete(name);
        resolve();
      }, durationMs + 4000);
      marks.set(name, () => {
        clearTimeout(timer);
        marks.delete(name);
        resolve();
      });
      send({ event: "mark", stream_sid: streamSid, mark: { name } });
    });
  };

  const drive = async () => {
    const s = session;
    if (!s) return;
    while (!closed) {
      await s.waitUntilBlocked(15000);
      // Make every line's audio at once, then play them in order: the next
      // line is ready while the current one is still playing, so no gaps.
      const audio = s.drain().map((line) => voiceFor(line.ml ?? line.en, s.lang, Boolean(line.slow)));
      for (const a of audio) {
        if (closed) return;
        await play(a);
      }
      if (s.done) {
        await wait(400);
        closed = true;
        ws.close(); // Exotel moves on to the next applet: Hangup.
        return;
      }
      if (!s.blocked) continue; // still working out what to say

      const pcm = await listen(OPEN_QUESTIONS.includes(s.listenKey) ? LONG_PAUSE_MS : PAUSE_MS);
      if (closed) return;
      let words = "";
      if (pcm && pcm.length > 0) {
        words = await speech.hear(to16kWav(pcm), s.lang).catch(() => "");
      }
      // Patient's words stay out of the log unless PHONE_DEBUG=1 (audit M8).
      console.log("[voicebot] heard:", process.env.PHONE_DEBUG === "1" ? words || "(nothing)" : `${words.length} chars`);
      s.hear(words);
    }
  };

  const stop = () => {
    if (closed) return;
    closed = true;
    endTurn(null);
    marks.forEach((done) => done());
    if (session && !session.done) session.finish(true);
  };

  ws.on("message", (raw) => {
    let msg: {
      event?: string;
      stream_sid?: string;
      streamSid?: string;
      start?: { stream_sid?: string; call_sid?: string; custom_parameters?: Record<string, string> };
      media?: { payload?: string };
      mark?: { name?: string };
    };
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    switch (msg.event) {
      case "start": {
        if (session) return; // one call per socket: a second start is ignored (audit M7)
        streamSid = msg.stream_sid ?? msg.start?.stream_sid ?? msg.streamSid ?? "";
        const callSid = msg.start?.call_sid ?? streamSid;
        const ctx = contextFor(callSid, msg.start?.custom_parameters?.ctx);
        // Only calls Orma placed get a session; anyone dialling the ExoPhone is
        // hung up on, unless inbound is switched on (audit H1, H2).
        if (!ctx && process.env.ORMA_ALLOW_INBOUND !== "1") {
          console.log("[voicebot] unknown call, closing");
          ws.close();
          return;
        }
        console.log("[voicebot] start");
        session = sessionFor(callSid, ctx);
        onHangUp(callSid, () => ws.close());
        void drive();
        break;
      }
      case "media":
        if (msg.media?.payload) onAudio(Buffer.from(msg.media.payload, "base64"));
        break;
      case "mark":
        if (msg.mark?.name) marks.get(msg.mark.name)?.();
        break;
      case "stop":
        console.log("[voicebot] stop");
        stop();
        break;
    }
  });
  ws.on("close", stop);
  ws.on("error", () => stop());
}
