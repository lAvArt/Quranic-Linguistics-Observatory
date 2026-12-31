"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Pass a hover up to the app only once the pointer rests.
 *
 * A viz reports the hovered word so the inspector can show it, and the
 * inspector re-renders its whole card for each one. Sweeping across a ring
 * passes dozens of ayahs a second; forwarding every one re-rendered that card
 * dozens of times for words nobody stopped on. The last value always lands,
 * `delay` ms after the pointer settles, and nothing fires after unmount.
 *
 * A picture that dims around the mark in hand uses it for itself too, with
 * MARK_REST and MARK_LEAVE: soon enough to feel immediate, and slower to clear,
 * so that going from one mark to the next never flashes the picture between.
 */
export const MARK_REST = 40;
export const MARK_LEAVE = 80;

export function useRestingHover<T = string>(emit: ((mark: T | null) => void) | undefined, delay = 90, leaveDelay = delay) {
  const timer = useRef<number | undefined>(undefined);
  const emitRef = useRef(emit);
  useEffect(() => {
    emitRef.current = emit;
  }, [emit]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback(
    (mark: T | null) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => emitRef.current?.(mark), mark === null ? leaveDelay : delay);
    },
    [delay, leaveDelay],
  );
}
