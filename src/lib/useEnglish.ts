"use client";

import { useEffect, useState } from "react";
import { fetchTranslations, glossInline, hasMalayalam, missingRuns } from "./english";

/**
 * English for a line. Pass the line's own English when it has one (fixed copy),
 * otherwise the Malayalam. Malayalam fragments inside it — her medicine names,
 * her answers — are glossed from the dictionary, or fetched from Sarvam.
 *
 * Returns null when nothing needs translating (the text is already English
 * and there's no Malayalam), so callers don't print the same line twice.
 */
export function useEnglish(text: string | null | undefined): string | null {
  const [, bump] = useState(0);

  useEffect(() => {
    if (!text) return;
    const missing = missingRuns(text);
    if (missing.length === 0) return;
    let alive = true;
    void fetchTranslations(missing).then((changed) => {
      if (alive && changed) bump((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [text]);

  if (!text) return null;
  const out = glossInline(text);
  return out;
}

/** True when `en` still contains untranslated Malayalam. */
export const stillMalayalam = (en: string | null) => (en ? hasMalayalam(en) : false);
