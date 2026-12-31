import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useOnboardingState } from "@/lib/hooks/useOnboardingState";

const KEY = "quran-corpus-onboarding";

describe("useOnboardingState", () => {
  beforeEach(() => localStorage.clear());

  it("greets a first visit", () => {
    const { result } = renderHook(() => useOnboardingState(false));
    expect(result.current.firstRunState).toBe("intent-selection");
  });

  it("stays out of the way of a link, and stores nothing about it", () => {
    const { result } = renderHook(() => useOnboardingState(false, { autoOpen: false }));
    expect(result.current.firstRunState).toBe("completed");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("can still be replayed after arriving by a link", () => {
    const { result } = renderHook(() => useOnboardingState(false, { autoOpen: false }));
    act(() => result.current.handleReplayExperience());
    expect(result.current.firstRunState).toBe("intent-selection");
  });

  it("does not close the welcome when the address bar gains a view", () => {
    const { result, rerender } = renderHook(({ autoOpen }) => useOnboardingState(false, { autoOpen }), {
      initialProps: { autoOpen: true },
    });
    rerender({ autoOpen: false });
    expect(result.current.firstRunState).toBe("intent-selection");
  });
});
