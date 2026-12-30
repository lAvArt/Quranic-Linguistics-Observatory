import type { Both } from "./journey";

/** What cities.json holds: the recorded form of each city, with its sources, and a note for each span of years. */
export interface CityFeature extends Both { id: string; from: number; to?: number; sources: { id: string; at?: string }[] }
export interface City { id: string; at: [number, number]; features: CityFeature[]; phases: (Both & { from: number })[] }
export interface CityFile { about: string; rest: Both; plain: Both; sources: Record<string, { name: string; ar: string; /** Left out where only a copy still in copyright is online. */ url?: string }>; cities: City[] }

export interface CityNote extends Both { known: boolean; sources: { name: string; ar: string; url?: string; at?: string }[] }

/** What the model of a town tells in a year, what in it is recorded and by whom, and that the rest is a pattern. */
export function noteOf(file: CityFile, place: string, year: number): CityNote {
  const city = file.cities.find((one) => one.id === place);
  if (!city) return { ...file.plain, known: false, sources: [] };
  const phase = city.phases.filter((one) => one.from <= year).at(-1) ?? city.phases[0], seen = new Map<string, CityNote["sources"][number]>();
  for (const feature of city.features) {
    // What was described later than this year still speaks for the model, unless it was built later.
    if (feature.to !== undefined && feature.to <= year) continue;
    for (const { id, at } of feature.sources) if (!seen.has(id)) seen.set(id, { ...file.sources[id], ...(at ? { at } : {}) });
  }
  return { ar: `${phase.ar} ${file.rest.ar}`, en: `${phase.en} ${file.rest.en}`, known: true, sources: [...seen.values()] };
}

/** The file is some 100 KB, so it comes only when a note is asked for. */
export const loadCities = async (): Promise<CityFile> => (await import("./cities.json")).default as unknown as CityFile;
