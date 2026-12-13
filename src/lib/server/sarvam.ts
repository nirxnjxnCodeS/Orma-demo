/**
 * Sarvam calls for the phone line, server side only.
 *
 * Same models as the browser call: Saarika v2.5 pinned to ml-IN (never Saaras,
 * which translates), Bulbul v3 (v4-flash has no Malayalam). The difference is
 * the audio shape: a phone line wants 8 kHz mono, 16-bit WAV.
 */

const TTS_URL = "https://api.sarvam.ai/text-to-speech";
const STT_URL = "https://api.sarvam.ai/speech-to-text";

export const sarvamKey = () => process.env.SARVAM_API_KEY || "";

async function tts(text: string, key: string, rate?: number, lang: "ml" | "en" = "ml", pace = 0.85): Promise<Buffer | null> {
  const res = await fetch(TTS_URL, {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 2500),
      target_language_code: lang === "en" ? "en-IN" : "ml-IN",
      model: "bulbul:v3",
      speaker: process.env.SARVAM_SPEAKER || "ishita",
      pace,
      output_audio_codec: "wav",
      ...(rate ? { speech_sample_rate: rate } : {}),
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { audios?: string[] };
  const b64 = data.audios?.[0];
  return b64 ? Buffer.from(b64, "base64") : null;
}

/**
 * Malayalam (or English) text → 8 kHz mono 16-bit WAV, the only shape Exotel
 * plays. Asks Sarvam for 8 kHz; if it refuses, takes the default and converts.
 */
export async function speakForPhone(text: string, lang: "ml" | "en" = "ml", slow = false): Promise<Buffer | null> {
  const key = sarvamKey();
  if (!key || !text.trim()) return null;
  const pace = slow ? 0.7 : 0.85;
  const wav = (await tts(text, key, 8000, lang, pace)) ?? (await tts(text, key, undefined, lang, pace));
  return wav ? toPhoneWav(wav) : null;
}

/** Any PCM WAV → 8 kHz, mono, 16-bit. Returns it unchanged if it already is. */
export function toPhoneWav(wav: Buffer): Buffer {
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") return wav;
  let off = 12;
  let rate = 0, channels = 1, bits = 16, format = 1, dataOff = -1, dataLen = 0;
  while (off + 8 <= wav.length) {
    const id = wav.toString("ascii", off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === "fmt ") {
      format = wav.readUInt16LE(off + 8);
      channels = wav.readUInt16LE(off + 10);
      rate = wav.readUInt32LE(off + 12);
      bits = wav.readUInt16LE(off + 22);
    } else if (id === "data") {
      dataOff = off + 8;
      dataLen = Math.min(size, wav.length - dataOff);
      break;
    }
    off += 8 + size + (size % 2);
  }
  if (dataOff < 0 || format !== 1 || bits !== 16) return wav;
  if (rate === 8000 && channels === 1) return wav;

  const frames = Math.floor(dataLen / (2 * channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) sum += wav.readInt16LE(dataOff + (i * channels + c) * 2);
    mono[i] = sum / channels;
  }
  // Average over each output sample's window: a simple low-pass, enough for speech.
  const ratio = rate / 8000;
  const outLen = Math.floor(frames / ratio);
  const out = Buffer.alloc(44 + outLen * 2);
  for (let j = 0; j < outLen; j += 1) {
    const start = Math.floor(j * ratio);
    const end = Math.max(start + 1, Math.floor((j + 1) * ratio));
    let acc = 0;
    for (let k = start; k < end && k < frames; k += 1) acc += mono[k];
    const v = Math.max(-32768, Math.min(32767, Math.round(acc / (end - start))));
    out.writeInt16LE(v, 44 + j * 2);
  }
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + outLen * 2, 4);
  out.write("WAVE", 8);
  out.write("fmt ", 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(8000, 24);
  out.writeUInt32LE(16000, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(outLen * 2, 40);
  return out;
}

/** A recorded answer from the call → her words, in Malayalam script. */
export async function transcribe(audio: Blob, filename: string, lang: "ml" | "en" = "ml"): Promise<string> {
  const key = sarvamKey();
  if (!key) return "";
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", "saarika:v2.5");
  form.append("language_code", lang === "en" ? "en-IN" : "ml-IN");
  const res = await fetch(STT_URL, { method: "POST", headers: { "api-subscription-key": key }, body: form });
  if (!res.ok) throw new Error(`stt ${res.status}`);
  const data = (await res.json()) as { transcript?: string };
  return data.transcript ?? "";
}
