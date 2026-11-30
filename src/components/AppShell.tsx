"use client";

import { useState } from "react";
import { PatientCall } from "./PatientCall";
import { FamilyDashboard } from "./FamilyDashboard";
import { Icon, type IconName } from "./Icon";

type View = "call" | "family";

const TABS: Array<{ id: View; label: string; icon: IconName }> = [
  { id: "call", label: "Patient's call", icon: "phone" },
  { id: "family", label: "Family dashboard", icon: "users" },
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
  const active = TABS.findIndex((t) => t.id === view);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-10 border-b border-rule bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="mr-auto flex items-center gap-3">
            <Mark />
            <div>
              <p className="text-[1.45rem] font-bold leading-none tracking-[-0.02em]">Orma</p>
              <p className="mt-1 text-[0.82rem] text-ink-2">A phone call that leaves a medicine record behind</p>
            </div>
          </div>

          <nav
            className="relative grid w-full grid-cols-2 rounded-full border border-rule bg-white p-1 sm:w-auto"
            aria-label="Views"
          >
            <span
              aria-hidden="true"
              className="tab-pill absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-ink"
              style={{ transform: `translateX(${active * 100}%)` }}
            />
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                aria-current={view === t.id ? "page" : undefined}
                className={`relative z-[1] flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2 text-[0.98rem] font-bold whitespace-nowrap transition-colors duration-300 ${
                  view === t.id ? "text-paper" : "text-ink-2 hover:text-ink"
                }`}
              >
                <Icon name={t.icon} size={17} />
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main>
        <div hidden={view !== "call"}>
          <PatientCall onOpenDashboard={() => setView("family")} />
        </div>
        {view === "family" && (
          <div className="animate-fade-in">
            <FamilyDashboard onOpenCall={() => setView("call")} />
          </div>
        )}
      </main>
    </div>
  );
}

/** The halo, as a mark: the same ring that listens on the call screen. */
function Mark() {
  return (
    <span aria-hidden="true" className="relative grid size-10 place-items-center rounded-full bg-call-bg">
      <span className="absolute inset-[7px] rounded-full border-2 border-halo" />
      <span className="size-1.5 rounded-full bg-halo" />
    </span>
  );
}
