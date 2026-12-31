import featured from "@/lib/data/homeFeatured.json";

// Server only in practice: page.tsx picks the days, so the list itself never
// reaches the browser.

export interface TodaysRoot {
  /** Days since 1970-01-01, the calendar day this root belongs to. */
  epochDay: number;
  bare: string;
  root: string;
  translit: string;
  gloss: string | null;
}

/** `featured[epochDay % length]` is a contract: the desktop root-of-the-day
 *  widget works out the same root without asking this site. */
function rootForDay(epochDay: number): TodaysRoot {
  const { bare, root, translit, gloss } = featured[epochDay % featured.length];
  return { epochDay, bare, root, translit, gloss };
}

/** Yesterday, today and tomorrow by UTC — every local calendar day a reader
 *  can be living in while the server is on this one. */
export function todaysRootCandidates(now: number): TodaysRoot[] {
  const utcDay = Math.floor(now / 86_400_000);
  return [utcDay - 1, utcDay, utcDay + 1].map(rootForDay);
}
