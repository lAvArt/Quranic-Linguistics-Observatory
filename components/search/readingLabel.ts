import { surahDisplayName } from "@/lib/data/surahData";
import type { Interpretation, Suggestion } from "@/lib/search/engine/types";

/** Root letters set apart, the way dictionaries print them, and never on two lines. */
export function spacedRoot(root: string): string {
  return [...root].join("\u00A0");
}

/** How a reading or suggestion is written, and whether that is Arabic text. */
export function readingLabel(reading: Pick<Interpretation | Suggestion, "kind" | "label">, locale: string) {
  if (reading.kind === "surah") return { text: surahDisplayName(Number(reading.label), locale), arabic: locale === "ar" };
  if (reading.kind === "verse") {
    const [surah, ayah] = reading.label.split(":");
    return { text: `${surahDisplayName(Number(surah), locale)} ${surah}:${ayah}`, arabic: locale === "ar" };
  }
  if (reading.kind === "root" || reading.kind === "meaning") return { text: spacedRoot(reading.label), arabic: true };
  return { text: reading.label, arabic: true };
}
