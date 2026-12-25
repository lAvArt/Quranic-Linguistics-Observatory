/**
 * Focus ids name what a view has selected: `S:A:W` is a word, and `S:A:0` is
 * "this ayah, no particular word" (words are numbered from 1).
 *
 * The distinction keeps a pinned root honest. Clicking an ayah used to focus
 * its first word, so the inspector showed that word's root instead of the one
 * the reader had chosen. useSelectionState turns `S:A:0` into the right word.
 */
export function ayahFocusId(sura: number, ayah: number): string {
  return `${sura}:${ayah}:0`;
}

/** The ayah an `S:A:0` id names, or null for a word id or anything else. */
export function parseAyahFocusId(id: string | null | undefined): { sura: number; ayah: number } | null {
  const match = id?.match(/^(\d+):(\d+):0$/);
  return match ? { sura: Number(match[1]), ayah: Number(match[2]) } : null;
}
