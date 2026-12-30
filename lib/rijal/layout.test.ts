// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  addNeighbour, buildGraph, columnX, CARD_H, CARD_W, collapse, expand, fitText, layoutEgo, MAX_CARDS, nextStop, outwardSide, startState,
  type EgoState,
} from "@/lib/rijal/layout";
import type { Card, Neighbour, NeighbourPage, Side } from "@/lib/rijal/types";
import { estimateTextWidth } from "@/lib/viz/structureMap/layout";

function card(id: string, ordinal: number | null = null): Card {
  return {
    id, display: `راوٍ ${id}`, kunya: null, death: [], opinionCount: 0, criticCount: 0, homonymCount: 0,
    teacherCount: 50, studentCount: 50, tabaqat: ordinal === null ? [] : [{ schemeId: "k", ordinal, raw: String(ordinal) }],
  };
}
const item = (id: string, ordinal?: number | null): Neighbour => ({ card: card(id, ordinal), link: { statedBy: ["table"], prov: [] } });
const page = (prefix: string, count: number, total = count): NeighbourPage => ({
  total, offset: 0, items: Array.from({ length: count }, (_, i) => item(`${prefix}${i}`, i % 3 === 0 ? null : (i % 2) + 1)),
});

/** Ten a side, then branches opened out to the third step. */
function threeSteps(): EgoState {
  let state = startState({ center: card("c"), teachers: page("t", 10, 30), students: page("s", 10, 30) });
  for (const [prefix, side] of [["t", "teachers"], ["s", "students"]] as [string, Side][]) {
    for (const i of [0, 4, 9]) state = expand(state, `${prefix}${i}`, side, page(`${prefix}${i}-`, 8, 20));
    for (const i of [0, 7]) state = expand(state, `${prefix}4-${i}`, side, page(`${prefix}4-${i}-`, 8));
  }
  return state;
}

describe("layoutEgo", () => {
  it.each([undefined, "k"])("never overlaps two cards at three steps a side (scheme %s)", (scheme) => {
    const { cards, more } = layoutEgo(buildGraph(threeSteps()), "rtl", scheme);
    expect(cards.length).toBe(1 + 2 * (10 + 24 + 16));
    const boxes = [...cards, ...more];
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        expect(Math.abs(a.x - b.x) >= CARD_W || Math.abs(a.y - b.y) >= CARD_H).toBe(true);
      }
    }
  });

  it("puts teachers on the right in Arabic and on the left in English", () => {
    const graph = buildGraph(threeSteps());
    const sides = (dir: "rtl" | "ltr", side: Side) => layoutEgo(graph, dir).cards.filter((c) => c.side === side).map((c) => Math.sign(c.x));
    expect(new Set(sides("rtl", "teachers"))).toEqual(new Set([1]));
    expect(new Set(sides("rtl", "students"))).toEqual(new Set([-1]));
    expect(new Set(sides("ltr", "teachers"))).toEqual(new Set([-1]));
    expect(new Set(sides("ltr", "students"))).toEqual(new Set([1]));
  });

  it("groups each column by class with the unknown last", () => {
    const { headers } = layoutEgo(buildGraph(threeSteps()), "rtl", "k");
    const first = headers.filter((h) => h.x === columnX("teachers", 1, "rtl")).sort((a, b) => a.y - b.y);
    expect(first.map((h) => h.ordinal)).toEqual([1, 2, null]);
  });

  it("gives the same layout every time", () => {
    expect(layoutEgo(buildGraph(threeSteps()), "rtl")).toEqual(layoutEgo(buildGraph(threeSteps()), "rtl"));
  });
});

describe("buildGraph", () => {
  it("refuses the 121st card and counts it", () => {
    const at = (n: number) => buildGraph(startState({ center: card("c"), teachers: page("t", n), students: page("s", 0) }));
    expect(at(119).nodes.size).toBe(MAX_CARDS);
    expect(at(119).refused).toBe(0);
    expect(at(120).nodes.size).toBe(MAX_CARDS);
    expect(at(120).refused).toBe(1);
  });

  it("links a narrator already shown instead of adding a second card", () => {
    const state = expand(
      startState({ center: card("c"), teachers: { total: 2, offset: 0, items: [item("a"), item("b")] }, students: page("s", 0) }),
      "a", "teachers", { total: 2, offset: 0, items: [item("b"), item("c")] },
    );
    const graph = buildGraph(state);
    expect([...graph.nodes.keys()]).toEqual(["c", "a", "b"]);
    expect(graph.edges).toContainEqual({ teacherId: "b", studentId: "a" });
    expect(graph.edges).toContainEqual({ teacherId: "c", studentId: "a" });
  });

  it("closes a branch with everything opened from it", () => {
    const state = collapse(threeSteps(), "t4");
    expect(state.expansions.some((e) => e.parentId.startsWith("t4"))).toBe(false);
    expect(buildGraph(state).nodes.has("t4-0-0")).toBe(false);
    expect(buildGraph(state).nodes.has("t9-0")).toBe(true);
  });

  it("stops at three steps", () => {
    const graph = buildGraph(threeSteps());
    expect(outwardSide(graph.nodes.get("t4-0")!)).toBe("teachers");
    expect(outwardSide(graph.nodes.get("t4-0-0")!)).toBeNull();
    expect(outwardSide(graph.nodes.get("c")!)).toBeNull();
  });

  it("adds a chosen narrator once", () => {
    const state = addNeighbour(addNeighbour(threeSteps(), "c", "teachers", item("new")), "c", "teachers", item("new"));
    expect(state.expansions[0].items).toHaveLength(11);
    expect(buildGraph(state).nodes.get("new")).toMatchObject({ step: 1, side: "teachers" });
  });
});

describe("nextStop", () => {
  it("follows the screen, not the reading order", () => {
    const { cards } = layoutEgo(buildGraph(threeSteps()), "rtl");
    const center = cards[0];
    expect(nextStop(cards, center, "ArrowRight")!.side).toBe("teachers");
    expect(nextStop(cards, center, "ArrowLeft")!.side).toBe("students");
    const teacher = cards.find((c) => c.card.id === "t0")!;
    expect(nextStop(cards, teacher, "ArrowDown")!.card.id).toBe("t1");
    expect(nextStop(cards, teacher, "ArrowUp")).toBeNull();
  });
});

describe("fitText", () => {
  it("cuts only what does not fit", () => {
    expect(fitText("راوٍ أ", 17, 148)).toBe("راوٍ أ");
    const cut = fitText("راوٍ أ بن راوٍ ب بن راوٍ ج بن راوٍ د التجريبي", 17, 148);
    expect(cut.endsWith("…")).toBe(true);
    expect(estimateTextWidth(cut, 17)).toBeLessThanOrEqual(148);
  });
});
