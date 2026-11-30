"use client";

import { useEnglish } from "@/lib/useEnglish";

/**
 * A spoken line: Malayalam as said, with its English subtitle underneath.
 * Always both — there is no toggle.
 */
export function Said({
  ml,
  en,
  mlClass = "",
  enClass = "",
}: {
  ml?: string;
  en?: string;
  mlClass?: string;
  enClass?: string;
}) {
  const english = useEnglish(en ?? ml);
  if (!ml) return <p className={mlClass}>{english}</p>;
  return (
    <>
      <p lang="ml" className={mlClass}>
        {ml}
      </p>
      {english && english !== ml && <p className={enClass}>{english}</p>}
    </>
  );
}

/** English only, for the family dashboard. Falls back to the Malayalam if no translation. */
export function En({ text, className = "" }: { text: string | null | undefined; className?: string }) {
  const english = useEnglish(text);
  if (!english) return null;
  return <span className={className}>{english}</span>;
}
