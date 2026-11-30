"use client";

import { useState } from "react";
import { PatientCall } from "./PatientCall";
import { FamilyDashboard } from "./FamilyDashboard";

type View = "call" | "family";

/**
 * Two views of one product:
 *   Patient's call   — what happens on her keypad phone (voice only; subtitles for the viewer)
 *   Family dashboard — what her family sees afterwards
 *
 * The call view stays mounted when hidden so a call in progress keeps running.
 */
export function AppShell() {
  const [view, setView] = useState<View>("call");

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-10 border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="mr-auto">
            <p className="text-[1.4rem] font-bold leading-none">Orma</p>
            <p className="text-[0.8rem] text-ink-2">A phone call that leaves a medicine record behind</p>
          </div>
          <nav className="flex w-full rounded-xl border border-rule bg-white p-1 sm:w-auto" aria-label="Views">
            <Tab active={view === "call"} onClick={() => setView("call")}>
              📞 Patient&apos;s call
            </Tab>
            <Tab active={view === "family"} onClick={() => setView("family")}>
              👪 Family dashboard
            </Tab>
          </nav>
        </div>
      </header>

      <main>
        <div hidden={view !== "call"}>
          <PatientCall onOpenDashboard={() => setView("family")} />
        </div>
        {view === "family" && <FamilyDashboard onOpenCall={() => setView("call")} />}
      </main>
    </div>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex-1 rounded-lg px-4 py-2 text-[1rem] font-bold whitespace-nowrap sm:flex-none ${
        active ? "bg-ink text-paper" : "text-ink-2 hover:bg-stone-100"
      }`}
    >
      {children}
    </button>
  );
}
