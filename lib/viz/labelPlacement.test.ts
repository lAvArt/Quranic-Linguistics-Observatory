import { describe, expect, it } from "vitest";
import { fitLabels, spreadDown } from "./labelPlacement";

describe("label placement", () => {
  it("keeps the earlier of two labels that touch", () => {
    const box = { width: 20, height: 10 };
    const fitted = fitLabels([
      { id: "a", x: 0, y: 0, ...box },
      { id: "b", x: 15, y: 0, ...box },
      { id: "c", x: 15, y: 12, ...box },
    ]);
    expect([...fitted]).toEqual(["a", "c"]);
  });

  it("separates crowded rows and leaves roomy ones alone", () => {
    expect(spreadDown([0, 3, 40], 14)).toEqual([0, 14, 40]);
  });
});
