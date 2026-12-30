import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSelectionState } from "@/lib/hooks/useSelectionState";
import type { CorpusToken } from "@/lib/schema/types";
import { ayahFocusId, parseAyahFocusId } from "@/lib/viz/focusId";

const word = (position: number, root: string): CorpusToken => ({
  id: `2:255:${position}`,
  sura: 2,
  ayah: 255,
  position,
  text: root || "لا",
  root,
  lemma: root || "لا",
  pos: "N",
  morphology: { features: {}, gloss: null, stem: null },
});
const tokens = [word(1, "اله"), word(2, ""), word(3, "علم"), word(4, "علم")];

function setup(focusId: string, root: string | null, all = tokens) {
  const view = renderHook(({ t }) => useSelectionState(t), { initialProps: { t: all } });
  act(() => {
    view.result.current.setSelectedSurahId(2);
    view.result.current.setSelectedRoot(root);
    view.result.current.setFocusedTokenId(focusId);
  });
  return view;
}

describe("focusing a whole ayah", () => {
  it("names an ayah without naming a word", () => {
    expect(ayahFocusId(2, 255)).toBe("2:255:0");
    expect(parseAyahFocusId("2:255:0")).toEqual({ sura: 2, ayah: 255 });
    expect(parseAyahFocusId("2:255:10")).toBeNull();
    expect(parseAyahFocusId(null)).toBeNull();
  });

  it("shows the first word that carries the pinned root", () => {
    const { result } = setup(ayahFocusId(2, 255), "علم");
    expect(result.current.focusedToken?.id).toBe("2:255:3");
    expect(result.current.selectedRootValue).toBe("علم");
    expect(result.current.selectedAyahInSurah).toBe(255);
  });

  it("shows the first word when the root is absent or none is pinned", () => {
    expect(setup(ayahFocusId(2, 255), "كتب").result.current.focusedToken?.id).toBe("2:255:1");
    expect(setup(ayahFocusId(2, 255), null).result.current.focusedToken?.id).toBe("2:255:1");
  });

  it("lets an explicit word win over the pinned root", () => {
    expect(setup("2:255:2", "علم").result.current.focusedToken?.id).toBe("2:255:2");
  });

  it("previews an ayah that is only hovered", () => {
    const { result } = renderHook(() => useSelectionState(tokens));
    act(() => {
      result.current.setSelectedRoot("علم");
      result.current.setHoverTokenId(ayahFocusId(2, 255));
    });
    expect(result.current.inspectorToken?.id).toBe("2:255:3");
    expect(result.current.inspectorMode).toBe("hover");
    expect(result.current.focusedToken).toBeNull();
  });

  it("resolves once the ayah's words arrive", () => {
    const { result, rerender } = setup(ayahFocusId(2, 255), "علم", []);
    expect(result.current.focusedToken).toBeNull();
    rerender({ t: tokens });
    expect(result.current.focusedToken?.id).toBe("2:255:3");
  });
});
