import { describe, expect, it } from "vitest";
import { easeWheel, WHEEL_DIRECT, zoomAt, type Camera, type ZoomLimits } from "./camera";

const limits: ZoomLimits = { fit: { k: 2, x: 500, y: 400, turn: 0 }, read: 20, max: 40, inner: 60, outer: 180, edge: 900 };
const NOTCH = 0.18; // deltaY 100 × 0.0018
const near = (a: Camera, b: Camera, digits = 6) => {
  expect(a.k).toBeCloseTo(b.k, digits);
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
  expect(a.turn).toBeCloseTo(b.turn, digits);
};
/** The same zoom, taken in `steps` equal parts. */
const inSteps = (from: Camera, px: number, py: number, factor: number, steps: number) => {
  let camera = from;
  for (let i = 0; i < steps; i++) camera = zoomAt(camera, px, py, Math.pow(factor, 1 / steps), limits);
  return camera;
};
/** Where the ring point under (px, py) is drawn by another camera. */
const carried = (from: Camera, to: Camera, px: number, py: number) => {
  const dx = (px - from.x) / from.k;
  const dy = (py - from.y) / from.k;
  const by = to.turn - from.turn;
  return [to.x + (dx * Math.cos(by) - dy * Math.sin(by)) * to.k, to.y + (dx * Math.sin(by) + dy * Math.cos(by)) * to.k];
};

describe("zoomAt taken in small steps", () => {
  const fit = limits.fit;

  it("ends where one step ends on the way in: on the words, in the hole and outside the ring", () => {
    for (const [px, py] of [[500 + 240, 400 - 100], [500 + 30, 400 + 20], [500 + 420, 400 - 300]]) {
      near(inSteps(fit, px, py, 6, 40), zoomAt(fit, px, py, 6, limits));
    }
  });

  it("keeps what is under the pointer there at every step, in and out", () => {
    const [px, py] = [740, 300];
    let camera: Camera = fit;
    for (let i = 0; i < 30; i++) {
      const next = zoomAt(camera, px, py, 1.06, limits);
      const [x, y] = carried(camera, next, px, py);
      expect(Math.hypot(x - px, y - py)).toBeLessThan(1e-6);
      camera = next;
    }
    // Out again from the same place moves nothing.
    for (let i = 0; i < 29; i++) {
      const next = zoomAt(camera, px, py, 1 / 1.06, limits);
      const [x, y] = carried(camera, next, px, py);
      expect(Math.hypot(x - px, y - py)).toBeLessThan(1e-6);
      camera = next;
    }
  });

  it("ends where one step ends on the way out, turning upright as it goes", () => {
    const from = { ...zoomAt(fit, 740, 300, 8, limits), turn: 0.7 };
    near(inSteps(from, 740, 300, 1 / 3, 25), zoomAt(from, 740, 300, 1 / 3, limits));
  });

  it("frames the whole ring at the end, exactly, however many steps it took", () => {
    const from = { ...zoomAt(fit, 900, 120, 10, limits), turn: -1.1 };
    expect(inSteps(from, 100, 700, 1 / 50, 60)).toEqual(fit);
    expect(zoomAt(from, 100, 700, 1 / 50, limits)).toEqual(fit);
    // And it closes in on that frame all the way: no jump at the last step.
    let camera: Camera = from;
    const stray = Math.max(limits.outer, Math.hypot(from.x - fit.x, from.y - fit.y) / (from.k - fit.k));
    for (let i = 0; i < 400 && camera.k > fit.k; i++) {
      camera = zoomAt(camera, 100, 700, 1 / 1.03, limits);
      expect(Math.hypot(camera.x - fit.x, camera.y - fit.y)).toBeLessThanOrEqual((camera.k - fit.k) * stray + 1e-9);
    }
    expect(camera).toEqual(fit);
  });

  it("stops at the largest size and does not move there", () => {
    const most = inSteps(fit, 740, 300, 1000, 50);
    expect(most.k).toBe(limits.max);
    expect(zoomAt(most, 740, 300, 1.2, limits)).toBe(most);
  });
});

describe("easeWheel", () => {
  const run = (left: number, frame = 1000 / 60) => {
    const steps: number[] = [];
    let speed = 0;
    while (left !== 0 && steps.length < 200) {
      const next = easeWheel(left, speed, frame);
      steps.push(left - next.left);
      ({ left, speed } = next);
    }
    return steps;
  };

  it("takes a notch to its target in 120 to 180 ms, in steps of a few percent", () => {
    const steps = run(NOTCH);
    expect(steps.length * (1000 / 60)).toBeGreaterThanOrEqual(120);
    expect(steps.length * (1000 / 60)).toBeLessThanOrEqual(180);
    expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(NOTCH, 12);
    for (const step of steps) {
      expect(step).toBeGreaterThan(0); // never back, never past the target
      expect(Math.exp(step) - 1).toBeLessThan(0.05);
    }
    // It starts and ends gently: the largest step is neither the first nor the last.
    const largest = steps.indexOf(Math.max(...steps));
    expect(largest).toBeGreaterThan(0);
    expect(largest).toBeLessThan(steps.length - 1);
  });

  it("is the same movement out as in", () => {
    expect(run(-NOTCH)).toEqual(run(NOTCH).map((step) => -step));
  });

  it("does not depend on how often it is drawn", () => {
    const once = easeWheel(NOTCH, 0, 32);
    const half = easeWheel(NOTCH, 0, 16);
    const twice = easeWheel(half.left, half.speed, 16);
    expect(twice.left).toBeCloseTo(once.left, 12);
    expect(twice.speed).toBeCloseTo(once.speed, 12);
  });

  it("takes a further notch up at the speed it has, so a burst is one movement", () => {
    let left = NOTCH;
    let speed = 0;
    const speeds: number[] = [];
    for (let frame = 0; frame < 40; frame++) {
      if (frame > 0 && frame % 4 === 0 && frame <= 20) {
        left += NOTCH; // a notch every 67 ms
        expect(easeWheel(left, speed, 0.001).speed).toBeCloseTo(speed, 5); // it is not a jolt
      }
      ({ left, speed } = easeWheel(left, speed, 1000 / 60));
      speeds.push(speed);
    }
    expect(Math.min(...speeds.slice(2, 22))).toBeGreaterThan(0.0005); // it does not stop between notches
    expect(Math.exp(Math.max(...speeds) * (1000 / 60)) - 1).toBeLessThan(0.07);
  });

  it("arrives exactly, and stays", () => {
    expect(easeWheel(0.003, 0.0001, 16)).toEqual({ left: 0, speed: 0 });
    expect(easeWheel(0, 0, 16)).toEqual({ left: 0, speed: 0 });
  });

  it("leaves a trackpad's small steps alone and eases a wheel's notch", () => {
    expect(25 * 0.0018).toBeLessThan(WHEEL_DIRECT);
    expect(NOTCH).toBeGreaterThan(WHEEL_DIRECT);
  });
});
