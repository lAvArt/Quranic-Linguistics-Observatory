import { describe, expect, it } from "vitest";
import { separateBoxes, type SpreadBox } from "./spread";

const box = (x: number, y: number, fixed = false): SpreadBox => ({ homeX: x, homeY: y, x, y, halfWidth: 20, halfHeight: 10, fixed });
const overlaps = (a: SpreadBox, b: SpreadBox) =>
  a.halfWidth + b.halfWidth - Math.abs(a.x - b.x) > 0.5 && a.halfHeight + b.halfHeight - Math.abs(a.y - b.y) > 0.5;
const bounds = { left: -200, right: 200, top: -150, bottom: 150 };

describe("separateBoxes", () => {
  it("parts a pile, boxes on the very same spot included, and keeps it inside", () => {
    const boxes = [box(0, 0), box(0, 0), box(5, 3), box(190, 140), box(195, 145), box(-10, 2)];
    separateBoxes(boxes, bounds);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false);
    for (const b of boxes) {
      expect(b.x + b.halfWidth).toBeLessThanOrEqual(200.001);
      expect(b.y + b.halfHeight).toBeLessThanOrEqual(150.001);
    }
  });

  it("leaves a fixed box where it is, and a lone one at home", () => {
    const boxes = [box(0, 0, true), box(6, 0), box(-120, 90)];
    separateBoxes(boxes, bounds);
    expect([boxes[0].x, boxes[0].y]).toEqual([0, 0]);
    expect(overlaps(boxes[0], boxes[1])).toBe(false);
    expect([boxes[2].x, boxes[2].y]).toEqual([-120, 90]);
  });
});
