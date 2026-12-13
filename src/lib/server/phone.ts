/**
 * Phone calls, server side.
 *
 * One call = one running conversation (flows.ts), kept in memory. The audio
 * side (voicebot.ts) feeds it: it plays whatever the conversation says, and
 * hands back her words whenever the conversation is waiting in listen().
 *
 * In-memory on purpose: one Node process on the demo laptop (`npm run phone`),
 * shared by the WebSocket and the app's API routes. Not for serverless.
 */

import { randomUUID } from "node:crypto";
import { inLanguage, type CallIO, type CallLang, type Spoken } from "@/lib/io";
import type { CallKind, CallLog, Line } from "@/lib/history";
import type { Question } from "@/lib/conversation";
import type { Phase } from "@/lib/machine";
import { emptyRecord, type VisitRecord } from "@/lib/types";
import { runAskFlow, runCheckinFlow, runDoseFlow, runVisitFlow } from "@/lib/flows";
import type { DoseEvent } from "@/lib/ask";
import type { CheckIn } from "@/lib/checkin";

/** What the dashboard knew when it asked for the call. */
export type CallContext = {
  id: string;
  kind: CallKind;
  record: VisitRecord;
  to: string;
  createdAt: number;
  /** The language the caller speaks; Malayalam unless chosen otherwise. */
  lang?: CallLang;
  /** Set when the call ended before Orma's line connected: busy, no answer, a wrong Voicebot URL. */
  failure?: string;
  /** "Ask Orma": the reminder log the dashboard sent, so "did I take it?" can be answered. */
  doses?: DoseEvent[];
};

export type LiveState = {
  contextId: string;
  callSid: string | null;
  status: "ringing" | "live" | "done";
  kind: CallKind;
  phase: Phase;
  lines: Line[];
  record: VisitRecord;
  question: Question | null;
  askingId: string | null;
  familyNotified: boolean;
  /** Orma is waiting for her answer. */
  listening: boolean;
  /** Why the call never reached Orma, for the screen. */
  problem?: string;
  startedAt: number;
};

class PhoneSession {
  readonly lines: Line[] = [];
  record: VisitRecord;
  phase: Phase = "RINGING";
  question: Question | null = null;
  askingId: string | null = null;
  familyNotified = false;
  done = false;
  endedEarly = false;
  readonly startedAt = Date.now();

  private pending: Spoken[] = [];
  private answer: ((text: string) => void) | null = null;
  private wakers: (() => void)[] = [];

  readonly callSid: string;
  readonly ctx: CallContext;

  constructor(callSid: string, ctx: CallContext) {
    this.callSid = callSid;
    this.ctx = ctx;
    this.record = ctx.kind === "visit" ? emptyRecord : ctx.record;
    void this.run();
  }

  /** The conversation is waiting for her, or has finished. */
  get blocked() {
    return this.done || this.answer !== null;
  }

  private wake() {
    const w = this.wakers;
    this.wakers = [];
    w.forEach((f) => f());
  }

  readonly io: CallIO = {
    mode: "phone",
    say: async (line) => {
      this.pending.push(line);
      this.lines.push({ who: "orma", ml: line.ml, en: line.en, at: Date.now() });
    },
    listen: (key) =>
      new Promise<string>((resolve) => {
        this.listenKey = key;
        this.answer = resolve;
        this.wake();
      }),
    amplitude: () => 0,
    stop: () => this.hear(""),
  };

  /** Which question she is answering, so the line can wait longer on open questions. */
  listenKey = "";

  get lang(): CallLang {
    return this.ctx.lang ?? "ml";
  }

  private async run() {
    const io = inLanguage(this.io, this.lang);
    const hooks = {
      onPhase: (p: Phase) => (this.phase = p),
      onRecord: (r: VisitRecord) => (this.record = r),
      onQuestion: (q: Question | null, id: string | null) => {
        this.question = q;
        this.askingId = id;
      },
    };
    try {
      if (this.ctx.kind === "ask") {
        this.ask = await runAskFlow(io, { record: this.ctx.record, doses: this.ctx.doses ?? [], now: new Date() }, hooks);
        this.familyNotified = this.ask.urgent;
      } else if (this.ctx.kind === "checkin") {
        this.checkin = await runCheckinFlow(io, hooks);
        this.familyNotified = this.checkin.level === "now" || this.checkin.level === "today";
      } else if (this.ctx.kind === "dose") {
        const out = await runDoseFlow(io, this.ctx.record, hooks);
        this.record = out.record;
        this.familyNotified = out.notified;
      } else {
        // The record the dashboard sent is the latest visit: tablets she doesn't mention get asked about.
        this.record = await runVisitFlow(io, hooks, this.ctx.record.medicines.length ? this.ctx.record : null);
        // She said how she feels: the family is told, as for a missed dose.
        this.familyNotified = (this.record.mentions ?? []).length > 0;
      }
    } catch {
      this.endedEarly = true;
    }
    this.finish();
  }

  checkin: CheckIn | undefined;
  ask: { questions: string[]; forDoctor: string[]; urgent: boolean; familyMessage?: string } | undefined;

  finish(early = false) {
    if (this.done) return;
    if (early) this.endedEarly = true;
    this.done = true;
    this.phase = this.endedEarly ? "ENDED" : "SUMMARY";
    store().finished.push(this.toLog());
    this.answer?.("");
    this.wake();
  }

  /** Resolves once the conversation is waiting for her (or done), or after `ms`. */
  waitUntilBlocked(ms: number): Promise<void> {
    if (this.blocked) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      this.wakers.push(() => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  /** Everything Orma has said since the last time Exotel asked. */
  drain(): Spoken[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  hear(text: string) {
    if (text.trim()) this.lines.push({ who: "patient", ml: text, at: Date.now() });
    const resolve = this.answer;
    this.answer = null;
    resolve?.(text);
  }

  toLog(): CallLog {
    return {
      id: `phone-${this.callSid}`,
      kind: this.ctx.kind,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      lines: this.lines,
      record: this.record,
      familyNotified: this.familyNotified,
      mode: "phone",
      endedEarly: this.endedEarly,
      checkin: this.checkin,
      ask: this.ask,
    };
  }

  live(): LiveState {
    return {
      contextId: this.ctx.id,
      callSid: this.callSid,
      status: this.done ? "done" : "live",
      kind: this.ctx.kind,
      phase: this.phase,
      lines: this.lines,
      record: this.record,
      question: this.question,
      askingId: this.askingId,
      familyNotified: this.familyNotified,
      listening: !this.done && this.answer !== null,
      startedAt: this.startedAt,
    };
  }
}

type Store = {
  contexts: Map<string, CallContext>;
  sessions: Map<string, PhoneSession>;
  /** callSid by context id, once the call has connected. */
  byContext: Map<string, string>;
  /** context id by callSid, known as soon as Exotel accepts the call request. */
  bySid: Map<string, string>;
  finished: CallLog[];
  /** Closes a live call's audio socket, by callSid: the dashboard's hang-up button (audit M5). */
  closers?: Map<string, () => void>;
};

/** Survives Next's dev-mode module reloads. */
function store(): Store {
  const g = globalThis as unknown as { __ormaPhone?: Store };
  g.__ormaPhone ??= { contexts: new Map(), sessions: new Map(), byContext: new Map(), bySid: new Map(), finished: [] };
  return g.__ormaPhone;
}

const RING_TIMEOUT_MS = 75_000;

/**
 * Exotel says the call ended, but its audio never reached us. Say why on the
 * screen instead of leaving it on "Ringing…".
 */
export function failCall(callSid: string, status: string): void {
  const s = store();
  const id = s.bySid.get(callSid);
  const ctx = id ? s.contexts.get(id) : null;
  if (!ctx || s.byContext.has(ctx.id) || ctx.failure) return;
  const st = status.toLowerCase();
  ctx.failure =
    st === "busy"
      ? "Her line was busy. Try again in a minute."
      : st === "no-answer"
        ? "No answer. Try again, or check her number."
        : st === "failed"
          ? "The call didn't go through. Check her number and that it is whitelisted in Exotel."
          : "The call connected but Orma's line didn't. Check the tunnel address and the Voicebot URL in Exotel.";
}

export function createContext(kind: CallKind, record: VisitRecord, to: string, lang: CallLang = "ml", doses?: DoseEvent[]): CallContext {
  const ctx = { id: randomUUID().slice(0, 12), kind, record, to, createdAt: Date.now(), lang, doses };
  store().contexts.set(ctx.id, ctx);
  return ctx;
}

/** Remember which dashboard request this Exotel call belongs to. */
export function bindCall(callSid: string, contextId: string): void {
  store().bySid.set(callSid, contextId);
}

/** The context id for a connecting call: bound by callSid, or passed as a stream parameter. */
export function contextFor(callSid: string, param?: string | null): string | null {
  const s = store();
  const bound = s.bySid.get(callSid);
  if (bound) return bound;
  // A stream parameter counts only if it names a call this server placed.
  return param && s.contexts.has(param) ? param : null;
}

/** The voicebot tells us how to close this call's socket. */
export function onHangUp(callSid: string, close: () => void): void {
  const s = store();
  (s.closers ??= new Map()).set(callSid, close);
}

/** The dashboard hung up: end the session and the phone line. */
export function hangUpContext(contextId: string): boolean {
  const s = store();
  const sid = s.byContext.get(contextId);
  const session = sid ? s.sessions.get(sid) : null;
  if (!session || !sid) {
    const ctx = s.contexts.get(contextId);
    if (ctx && !ctx.failure) ctx.failure = "You ended the call before it connected.";
    return Boolean(ctx);
  }
  if (!session.done) session.finish(true);
  s.closers?.get(sid)?.();
  s.closers?.delete(sid);
  return true;
}

/**
 * The session for this call, started when its audio connects. With no
 * context — someone dialling the ExoPhone — it runs as a fresh visit call.
 */
export function sessionFor(callSid: string, customField?: string | null): PhoneSession {
  const s = store();
  const existing = s.sessions.get(callSid);
  if (existing) return existing;
  const ctx =
    (customField && s.contexts.get(customField)) ||
    ({ id: `inbound-${callSid}`, kind: "visit", record: emptyRecord, to: "", createdAt: Date.now() } as CallContext);
  const session = new PhoneSession(callSid, ctx);
  s.sessions.set(callSid, session);
  s.byContext.set(ctx.id, callSid);
  return session;
}

export const findSession = (callSid: string) => store().sessions.get(callSid) ?? null;

export function liveByContext(contextId: string): LiveState | null {
  const s = store();
  const ctx = s.contexts.get(contextId);
  const sid = s.byContext.get(contextId);
  const session = sid ? s.sessions.get(sid) : null;
  if (session) return session.live();
  if (!ctx) return null;
  // Ringing with no audio for too long: unanswered, or Orma's line never connected.
  if (!ctx.failure && Date.now() - ctx.createdAt > RING_TIMEOUT_MS) {
    ctx.failure = "No answer. If her phone did ring and she picked up, Orma's line didn't connect: check the tunnel and the Voicebot URL.";
  }
  if (ctx.failure) {
    return {
      contextId,
      callSid: null,
      status: "done",
      kind: ctx.kind,
      phase: "ENDED",
      lines: [],
      record: ctx.kind === "visit" ? emptyRecord : ctx.record,
      question: null,
      askingId: null,
      familyNotified: false,
      listening: false,
      startedAt: ctx.createdAt,
      problem: ctx.failure,
    };
  }
  return {
    contextId,
    callSid: null,
    status: "ringing",
    kind: ctx.kind,
    phase: "RINGING",
    lines: [],
    record: ctx.kind === "visit" ? emptyRecord : ctx.record,
    question: null,
    askingId: null,
    familyNotified: false,
    listening: false,
    startedAt: ctx.createdAt,
  };
}

export const finishedSince = (since: number) => store().finished.filter((l) => l.endedAt > since);
