"use client";

import { useEffect, useRef, useState } from "react";
import { STRINGS } from "@/strings";
import { useCall } from "@/lib/useCall";
import { Halo } from "./Halo";
import { CallTimer } from "./CallTimer";
import { DebugReadout } from "./DebugReadout";
import { RecordSheet } from "./RecordSheet";

export function Orma() {
  const haloRef = useRef<HTMLDivElement>(null);
  const { view, start, hangUp } = useCall(haloRef);
  const [gloss, setGloss] = useState(false);
  const [debug, setDebug] = useState(false);

  // Presenter keys. Not product features: G glosses the Malayalam for a judge
  // who doesn't read it, D shows the state machine.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "g" || e.key === "G") setGloss((v) => !v);
      if (e.key === "d" || e.key === "D") setDebug((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { phase, subtitle, record, askingId, question, sheetOpen, mode, familyNotified } = view;
  const idle = phase === "IDLE" || phase === "ENDED";
  const live = phase !== "IDLE" && phase !== "ENDED";
  const haloMode = idle ? "idle" : phase === "RINGING" ? "ringing" : "live";
  const thinking = phase === "PROCESSING";

  if (sheetOpen) {
    return (
      <main className="flex min-h-dvh flex-col bg-call-bg">
        {debug && <DebugReadout phase={phase} />}

        {/* The call shrinks to a strip but keeps running: the timer is the
            signal every phone already uses for "still connected". */}
        <div
          className="mx-auto flex w-full max-w-xl shrink-0 items-center gap-4 px-5"
          style={{
            height: "var(--spacing-callbar)",
            paddingTop: "env(safe-area-inset-top)",
            boxSizing: "content-box",
          }}
        >
          <div className="relative size-10 shrink-0">
            <div
              ref={haloRef}
              className={`halo-ring absolute inset-0 rounded-full border-2 border-halo ${
                thinking ? "animate-breathe" : ""
              }`}
            />
          </div>
          <span className="text-call-fg text-[1.125rem] font-bold">Orma</span>
          <CallTimer connectedAt={view.connectedAt} />
          <div className="flex-1" />
          {live && (
            <button
              type="button"
              onClick={hangUp}
              className="rounded-full bg-end px-4 py-2 text-[0.95rem] font-bold text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-call-fg"
            >
              End
            </button>
          )}
        </div>

        {/* What Orma is saying right now, over the strip. */}
        <div className="mx-auto flex min-h-[3.5rem] w-full max-w-xl shrink-0 items-center px-5 pb-2">
          {subtitle && (
            <p lang={subtitle.ml ? "ml" : "en"} className="text-[1.125rem] text-call-dim" role="status">
              {subtitle.ml ?? subtitle.en}
              {gloss && subtitle.ml && (
                <span className="ml-2 text-call-dim/70">({subtitle.en})</span>
              )}
            </p>
          )}
        </div>

        <RecordSheet
          record={record}
          askingId={askingId}
          question={question}
          gloss={gloss}
          summary={phase === "SUMMARY" || phase === "ENDED"}
          familyNotified={familyNotified}
        />

        {(phase === "SUMMARY" || phase === "ENDED") && (
          <PresenterBar onDose={() => void start("dose")} onPreVisit={() => void start("previsit")} />
        )}
      </main>
    );
  }

  return (
    <main
      className="relative flex min-h-dvh flex-col items-center bg-call-bg px-4 text-call-fg"
      style={{
        paddingTop: "max(12vh, env(safe-area-inset-top))",
        paddingBottom: "max(3rem, calc(env(safe-area-inset-bottom) + 3rem))",
      }}
    >
      {debug && <DebugReadout phase={phase} />}
      {mode === "demo" && idle && <ModeBadge />}

      <CallTimer connectedAt={view.connectedAt} />
      <h1 className="mt-4 text-call-name font-bold">Orma</h1>

      <div className="mt-10">
        <Halo mode={haloMode} ringRef={haloRef} />
      </div>

      <div className="mt-8 flex min-h-[7rem] items-start justify-center px-2 text-center">
        {subtitle && (
          <p lang={subtitle.ml ? "ml" : "en"} className="text-call-state text-call-fg" role="status">
            {subtitle.ml ?? subtitle.en}
            {gloss && subtitle.ml && (
              <span className="mt-2 block text-[1.125rem] text-call-dim">{subtitle.en}</span>
            )}
          </p>
        )}
        {!subtitle && phase === "LISTENING" && (
          <p lang="ml" className="text-call-state text-call-dim" role="status">
            {STRINGS.call.listening.ml}
          </p>
        )}
      </div>

      <div className="flex-1" />

      {idle ? (
        <button
          type="button"
          onClick={() => void start("visit")}
          className="flex h-target w-full max-w-xs items-center justify-center gap-3 rounded-full bg-halo text-[1.5rem] font-bold text-call-bg transition-transform active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-call-fg"
        >
          <PhoneIcon />
          Call Orma
        </button>
      ) : (
        <button
          type="button"
          onClick={hangUp}
          aria-label="End call"
          className="grid size-target place-items-center rounded-full bg-end text-white transition-transform active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-call-fg"
        >
          <PhoneIcon className="rotate-[135deg]" />
        </button>
      )}
    </main>
  );
}

/** Says plainly that no key is set, so nothing on screen is overclaimed. */
function ModeBadge() {
  return (
    <p className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-call-dim/30 px-3 py-1 text-[0.8rem] text-call-dim">
      Demo mode · no API key
    </p>
  );
}

function PresenterBar({ onDose, onPreVisit }: { onDose: () => void; onPreVisit: () => void }) {
  return (
    <div
      className="fixed inset-x-0 bottom-0 border-t border-rule bg-paper px-5 py-3"
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex w-full max-w-xl gap-3">
        <PresenterButton onClick={onDose}>Simulate dose call</PresenterButton>
        <PresenterButton onClick={onPreVisit}>Simulate pre-visit call</PresenterButton>
      </div>
    </div>
  );
}

function PresenterButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-target-min flex-1 rounded-lg border border-ink-2/40 px-3 text-[1rem] font-bold text-ink-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {children}
    </button>
  );
}

function PhoneIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
    </svg>
  );
}
