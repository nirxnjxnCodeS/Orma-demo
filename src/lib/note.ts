/**
 * A voice note from the family, played to her at the next reminder call.
 *
 * Kept in the browser like the call history. The real product would store it
 * on the server against her phone number and play it down the phone line.
 */

export type FamilyNote = {
  /** data: URL of the recording. */
  data: string;
  seconds: number;
  from: string;
  recordedAt: number;
  playedAt: number | null;
};

const KEY = "orma.note.v1";
const EVENT = "orma:history";

export function loadNote(): FamilyNote | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as FamilyNote) : null;
  } catch {
    return null;
  }
}

function announce() {
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* not in a browser */
  }
}

export function saveNote(note: FamilyNote) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(note));
  } catch {
    /* storage full or blocked: the note is a convenience, calls still work */
  }
  announce();
}

export function clearNote() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  announce();
}

export function markNotePlayed() {
  const note = loadNote();
  if (note) saveNote({ ...note, playedAt: Date.now() });
}

/** Plays a recorded note and resolves when it ends (or after a safety cap). */
export function playNote(data: string, capMs = 30000): Promise<void> {
  return new Promise((resolve) => {
    const audio = new Audio(data);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, capMs);
    audio.onended = done;
    audio.onerror = done;
    void audio.play().catch(done);
  });
}
