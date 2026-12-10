/**
 * Phone calls, server side.
 *
 * A real call is turn-based on Exotel: a Greeting step asks us what to say,
 * a Voicemail step records her answer, a Passthru step hands us the
 * recording. Between those requests the conversation (flows.ts) is paused
 * inside listen(), so one call = one running conversation, kept in memory.
 *
 * In-memory on purpose: one Node process (`npm run dev` / `npm start` on the
 * demo laptop). Not for serverless — instances there don't share memory.
 */

import { randomUUID } from "node:crypto";
import type { CallIO, Spoken } from "@/lib/io";
import type { CallKind, CallLog, Line } from "@/lib/history";
import type { Question } from "@/lib/conversation";
import type { Phase } from "@/lib/machine";
import { emptyRecord, type VisitRecord } from "@/lib/types";
import { runDoseFlow, runVisitFlow } from "@/lib/flows";

/** What the dashboard knew when it asked for the call. */
export type CallContext = {
  id: string;
  kind: CallKind;
  record: VisitRecord;
  to: string;
  createdAt: number;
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
  /** Orma is waiting for her answer (the Voicemail step is recording). */
  listening: boolean;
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
    listen: () =>
      new Promise<string>((resolve) => {
        this.answer = resolve;
        this.wake();
      }),
    amplitude: () => 0,
    stop: () => this.hear(""),
  };

  private async run() {
    const hooks = {
      onPhase: (p: Phase) => (this.phase = p),
      onRecord: (r: VisitRecord) => (this.record = r),
      onQuestion: (q: Question | null, id: string | null) => {
        this.question = q;
        this.askingId = id;
      },
    };
    try {
      if (this.ctx.kind === "dose") {
        const out = await runDoseFlow(this.io, this.ctx.record, hooks);
        this.record = out.record;
        this.familyNotified = out.notified;
      } else {
        this.record = await runVisitFlow(this.io, hooks);
      }
    } catch {
      this.endedEarly = true;
    }
    this.finish();
  }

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
  /** callSid by context id, once Exotel has called back. */
  byContext: Map<string, string>;
  audio: Map<string, Buffer>;
  finished: CallLog[];
};

/** Survives Next's dev-mode module reloads. */
function store(): Store {
  const g = globalThis as unknown as { __ormaPhone?: Store };
  g.__ormaPhone ??= { contexts: new Map(), sessions: new Map(), byContext: new Map(), audio: new Map(), finished: [] };
  return g.__ormaPhone;
}

export function createContext(kind: CallKind, record: VisitRecord, to: string): CallContext {
  const ctx = { id: randomUUID().slice(0, 12), kind, record, to, createdAt: Date.now() };
  store().contexts.set(ctx.id, ctx);
  return ctx;
}

/**
 * The session for this call, started on Exotel's first request. Context comes
 * from CustomField (a call placed from the dashboard); a call with none — say,
 * someone dialling the ExoPhone — runs as a fresh visit call.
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

export function putAudio(buf: Buffer): string {
  const id = randomUUID();
  const a = store().audio;
  a.set(id, buf);
  // Keep memory bounded: the oldest clips go first.
  if (a.size > 400) a.delete(a.keys().next().value as string);
  return id;
}

export const getAudio = (id: string) => store().audio.get(id) ?? null;
