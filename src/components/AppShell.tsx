"use client";

import { useEffect, useRef, useState } from "react";
import { PatientCall } from "./PatientCall";
import { FamilyDashboard } from "./FamilyDashboard";

type View = "call" | "family";

const TABS: Array<{ id: View; label: string }> = [
  { id: "call", label: "Patient's call" },
  { id: "family", label: "Family dashboard" },
];

/**
 * Two views of one product:
 *   Patient's call   — what happens on her keypad phone (voice only; subtitles for the viewer)
 *   Family dashboard — what her family sees afterwards
 *
 * The call view stays mounted when hidden so a call in progress keeps running.
 */
export function AppShell() {
  const [view, setView] = useState<View>("call");
  const refs = useRef<Record<View, HTMLButtonElement | null>>({ call: null, family: null });
  const [line, setLine] = useState({ left: 0, width: 0 });

  // The underline slides to whichever view is open.
  useEffect(() => {
    const place = () => {
      const el = refs.current[view];
      if (el) setLine({ left: el.offsetLeft, width: el.offsetWidth });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [view]);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-10 border-b border-rule bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-10 gap-y-3 px-5 py-4 sm:px-8 sm:py-5">
          <div className="mr-auto flex items-center gap-3">
            <Mark />
            <span className="font-serif text-[2rem] leading-none font-semibold tracking-[-0.01em]">Orma</span>
          </div>

          <nav className="relative flex gap-8" aria-label="Views">
            {TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[t.id] = el;
                }}
                type="button"
                onClick={() => setView(t.id)}
                aria-current={view === t.id ? "page" : undefined}
                className={`cursor-pointer pb-1.5 text-[1rem] transition-colors duration-300 ${
                  view === t.id ? "font-bold text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
            <span
              aria-hidden="true"
              className="nav-line absolute bottom-0 left-0 h-[2px] bg-ink"
              style={{ width: line.width, transform: `translateX(${line.left}px)` }}
            />
          </nav>
        </div>
      </header>

      <main>
        <div hidden={view !== "call"}>
          <PatientCall onOpenDashboard={() => setView("family")} />
        </div>
        {view === "family" && (
          <div className="animate-fade">
            <FamilyDashboard onOpenCall={() => setView("call")} />
          </div>
        )}
      </main>
    </div>
  );
}

/** The halo as a mark: the same ring that listens on the call. */
function Mark() {
  return (
    <span aria-hidden="true" className="grid size-[26px] place-items-center rounded-full border-2 border-accent">
      <span className="size-1.5 rounded-full bg-accent" />
    </span>
  );
}
