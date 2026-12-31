import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRestingHover } from "./useRestingHover";

describe("useRestingHover", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const setup = (delay?: number, leaveDelay?: number) => {
    const emit = vi.fn();
    return { emit, ...renderHook(() => useRestingHover(emit, delay, leaveDelay)) };
  };

  it("answers only for the mark the pointer rests on", () => {
    const { emit, result } = setup(40, 80);
    act(() => {
      for (const mark of ["a", "b", "c"]) {
        result.current(mark);
        vi.advanceTimersByTime(10);
        result.current(null);
        vi.advanceTimersByTime(10);
      }
      result.current("d");
      vi.advanceTimersByTime(200);
    });
    expect(emit.mock.calls).toEqual([["d"]]);
  });

  it("goes from one mark to the next without clearing between them", () => {
    const { emit, result } = setup(40, 80);
    act(() => {
      result.current("a");
      vi.advanceTimersByTime(100);
      result.current(null);
      vi.advanceTimersByTime(60);
      result.current("b");
      vi.advanceTimersByTime(100);
      result.current(null);
      vi.advanceTimersByTime(100);
    });
    expect(emit.mock.calls).toEqual([["a"], ["b"], [null]]);
  });

  it("does not fire after unmount", () => {
    const { emit, result, unmount } = setup();
    act(() => result.current("a"));
    unmount();
    vi.advanceTimersByTime(200);
    expect(emit).not.toHaveBeenCalled();
  });
});
