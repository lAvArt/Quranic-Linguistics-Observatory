"use client";

const kept = new Map<string, Promise<unknown>>();

export class MissingFile extends Error {}

/** A file of the journey, asked for once and then kept. */
export function journeyFile<T>(name: string): Promise<T> {
  let file = kept.get(name) as Promise<T> | undefined;
  if (!file) {
    file = fetch(`/api/rijal/journey/${encodeURIComponent(name)}`).then((r) => {
      if (r.status === 404) throw new MissingFile(name);
      if (!r.ok) throw new Error(`${name} ${r.status}`);
      return r.json() as Promise<T>;
    });
    file.catch(() => kept.delete(name));
    kept.set(name, file);
  }
  return file;
}

/** The lives one came here from, so that there is always a way back. For this tab only. */
export interface Before { id: string; stop: number; ar: string; en: string }
const TRAIL = "rijal-journey-trail";

export function readTrail(): Before[] {
  try { const old: unknown = JSON.parse(sessionStorage.getItem(TRAIL) ?? "[]"); return Array.isArray(old) ? old : []; } catch { return []; }
}

export function saveTrail(trail: Before[]) {
  try { sessionStorage.setItem(TRAIL, JSON.stringify(trail.slice(-12))); } catch { /* Private window: only the way back is lost. */ }
}
