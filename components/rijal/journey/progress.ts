"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { lifeOf, NEW, rewards, rewardsAcross, toLife, toProgress, type Life, type Progress, type Reward } from "@/lib/rijal/game";
import type { Journey } from "@/lib/rijal/journey";

/**
 * What the player has found, kept on this device only. Each life has its save,
 * and a short note of itself so the lives can stand side by side. In a private
 * window everything still works, it is just not remembered.
 */

const SAVE = "rijal-journey:", LIFE = "rijal-life:";

const saves = new Map<string, Progress>();
const notes = new Map<string, Life | null>();
const listeners = new Set<() => void>();

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}

function write(key: string, value: unknown) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* Not kept, and that is all right. */ }
}

/** Every id with this kind of entry, in storage or only in this visit. */
function idsOf(prefix: string, kept: Map<string, unknown>): string[] {
  const ids = new Set(kept.keys());
  try { for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith(prefix)) ids.add(key.slice(prefix.length)); } } catch { /* As above. */ }
  return [...ids];
}

function get(id: string): Progress {
  let found = saves.get(id);
  if (!found) saves.set(id, (found = toProgress(read(SAVE + id))));
  return found;
}

function note(id: string): Life | null {
  if (!notes.has(id)) notes.set(id, toLife(read(LIFE + id)));
  return notes.get(id)!;
}

function setNote(id: string, life: Life | null) {
  notes.set(id, life);
  write(LIFE + id, life);
}

function set(id: string, progress: Progress) {
  saves.set(id, progress);
  write(SAVE + id, progress.reached < 0 && !progress.met.length ? null : progress);
  listeners.forEach((tell) => tell());
}

const all = (): Record<string, Progress> => Object.fromEntries(idsOf(SAVE, saves).map((id) => [id, get(id)] as const).filter(([, p]) => p.reached >= 0));
const lives = (): Life[] => idsOf(LIFE, notes).flatMap((id) => note(id) ?? []);

// Another tab may be travelling too.
const elsewhere = (event: StorageEvent) => {
  if (event.key !== null && !event.key.startsWith(SAVE) && !event.key.startsWith(LIFE)) return;
  saves.clear(); notes.clear();
  listeners.forEach((tell) => tell());
};

function subscribe(tell: () => void) {
  if (!listeners.size) window.addEventListener("storage", elsewhere);
  listeners.add(tell);
  return () => { listeners.delete(tell); if (!listeners.size) window.removeEventListener("storage", elsewhere); };
}

/** The person of a save now has another id. What was found goes along, unless the new one already has a save. */
export function moveProgress(from: string, to: string) {
  const old = get(from);
  if (old.reached < 0) return;
  if (get(to).reached < 0) set(to, old);
  setNote(from, null);
  set(from, NEW);
}

/** Pass the journey once it is loaded: without it progress is kept, and nothing can be rewarded. */
export function useProgress(id: string, journey?: Journey | null) {
  const progress = useSyncExternalStore(subscribe, () => get(id), () => NEW);
  const [waiting, setWaiting] = useState<Reward[]>([]);
  const own = journey?.id === id ? journey : null;

  // A save from before the notes existed gets its note here.
  useEffect(() => { if (own && get(id).reached >= 0) setNote(id, lifeOf(own, get(id))); }, [id, own]);

  const save = useCallback((change: (old: Progress) => Progress) => {
    const old = get(id), next = change(old);
    if (next === old) return;
    set(id, next);
    if (!own) return;
    const before = lives(), life = next.reached < 0 ? null : lifeOf(own, next);
    setNote(id, life);
    const won = [...rewards(old, next, own), ...rewardsAcross(before, lives())];
    // The greatest come last. A few moments are enough; the rest is in the passport.
    if (won.length) setWaiting((rest) => [...rest, ...won.slice(-2)]);
  }, [id, own]);

  const reset = useCallback(() => { setWaiting([]); set(id, NEW); setNote(id, null); }, [id]);
  const done = useCallback(() => setWaiting((rest) => rest.slice(1)), []);

  return { progress, save, reset, all, lives, reward: waiting[0] ?? null, done };
}
