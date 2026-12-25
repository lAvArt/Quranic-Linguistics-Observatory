"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export class RijalError extends Error {
  constructor(readonly status: number) {
    super(`Narrator request failed (${status})`);
  }
}

function urlFor(op: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, value);
  // The address, not <html lang>, which the static shell leaves in English.
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/en/")) query.set("lang", "en");
  return `/api/rijal/${op}${query.size ? `?${query}` : ""}`;
}

async function getUrl<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new RijalError(response.status);
  return (await response.json()) as T;
}

export function fetchRijal<T>(op: string, params: Record<string, string | undefined>): Promise<T> {
  return getUrl<T>(urlFor(op, params));
}

/** GET one narrator resource. `params: null` means nothing to ask yet. A newer request aborts the older one. */
export function useRijal<T>(op: string, params: Record<string, string | undefined> | null) {
  const url = params ? urlFor(op, params) : null;
  const [settled, setSettled] = useState<{ url: string; error?: unknown } | null>(null);
  // Outlives a change of url, so the map can stay up while the next one loads.
  const [last, setLast] = useState<{ url: string; data: T } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    getUrl<T>(url, controller.signal).then(
      (data) => {
        setLast({ url, data });
        setSettled({ url });
      },
      (error) => {
        if (!controller.signal.aborted) setSettled({ url, error });
      },
    );
    return () => controller.abort();
  }, [url, attempt]);

  const retry = useCallback(() => {
    setSettled(null);
    setAttempt((n) => n + 1);
  }, []);

  const current = settled?.url === url ? settled : null;
  return {
    data: url !== null && last?.url === url ? last.data : null,
    previous: last?.data ?? null,
    error: current?.error ?? null,
    loading: url !== null && !current,
    retry,
  };
}

const NARROW = "(max-width: 699px)";

/** null until the browser has answered, so nothing is fetched for the wrong size. */
export function useNarrow(): boolean | null {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(NARROW);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(NARROW).matches,
    () => null,
  );
}
