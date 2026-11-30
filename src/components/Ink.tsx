"use client";

import { Children, isValidElement, type ReactNode } from "react";
import type { Medicine } from "@/lib/types";

/** A tick that draws itself — confirmation, as a stroke of a pen. */
export function Tick({ size = 15, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`draw shrink-0 ${className}`}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

const STATUS: Record<Medicine["status"], { label: string; cls: string }> = {
  new: { label: "New", cls: "text-st-new" },
  continued: { label: "Same as before", cls: "text-st-same" },
  changed: { label: "Changed", cls: "text-st-changed" },
  stopped: { label: "Stopped", cls: "text-st-stopped" },
};

/** Status as a coloured word with a dot. Never a pill. */
export function StatusWord({ status }: { status: Medicine["status"] }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-2 text-[0.875rem] font-bold whitespace-nowrap ${s.cls}`}>
      <span aria-hidden="true" className="size-[7px] rounded-full bg-current" />
      {s.label}
    </span>
  );
}

/**
 * A sentence that settles in word by word. Strings are split on spaces;
 * anything else (an <En/>, an accent span) arrives as one unit.
 */
export function Reveal({ children, step = 45, start = 0 }: { children: ReactNode; step?: number; start?: number }) {
  let i = 0;
  const out: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (typeof child === "string") {
      for (const word of child.split(/(\s+)/)) {
        if (!word) continue;
        if (/^\s+$/.test(word)) {
          out.push(word);
          continue;
        }
        out.push(
          <span key={`w${i}`} className="animate-word inline-block" style={{ animationDelay: `${start + i * step}ms` }}>
            {word}
          </span>,
        );
        i += 1;
      }
    } else if (child !== null && child !== undefined && child !== false) {
      out.push(
        <span key={`n${i}`} className="animate-word inline-block" style={{ animationDelay: `${start + i * step}ms` }}>
          {isValidElement(child) ? child : String(child)}
        </span>,
      );
      i += 1;
    }
  });
  return <>{out}</>;
}
