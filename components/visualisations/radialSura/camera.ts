/**
 * The ring's camera: scale, centre and turn.
 *
 * Zooming keeps what is under the pointer where it is, and never turns the ring
 * on the way in. Choosing an ayah is what brings its lines level; dragging at
 * reading size turns the ring like a dial, which brings the next ayahs in too.
 */
export interface Camera {
  /** Pixels per em. */
  k: number;
  /** The ring's centre on screen. */
  x: number;
  y: number;
  turn: number;
}

const TAU = Math.PI * 2;

/** The same turn, expressed within half a revolution of zero. */
export function nearestTurn(turn: number): number {
  const t = ((turn % TAU) + TAU) % TAU;
  return t > Math.PI ? t - TAU : t;
}

/** Turn the ring about a screen point, leaving what is under that point in place. */
export function turnAbout(camera: Camera, px: number, py: number, by: number): Camera {
  const cos = Math.cos(by);
  const sin = Math.sin(by);
  const dx = camera.x - px;
  const dy = camera.y - py;
  return { k: camera.k, x: px + dx * cos - dy * sin, y: py + dx * sin + dy * cos, turn: camera.turn + by };
}

export interface ZoomLimits {
  fit: Camera;
  /** The scale at which words are comfortably read. */
  read: number;
  max: number;
  /** Where the words begin and end, in ems from the centre. */
  inner: number;
  outer: number;
  /** Where lines should start on screen: the right edge of the free area. */
  edge: number;
}

/** Room for the ayah number before a line, in ems. */
export const EDGE_ROOM = 1.9;

/** The pointer itself, or, when it is beside the words, the nearest place on them: zooming never ends in the empty middle. */
function anchor(camera: Camera, px: number, py: number, { inner, outer }: ZoomLimits): [number, number] {
  const distance = Math.hypot(px - camera.x, py - camera.y);
  if (distance < 1) return [px, py];
  const on = Math.min(outer * camera.k, Math.max(inner * camera.k, distance)) / distance;
  return [camera.x + (px - camera.x) * on, camera.y + (py - camera.y) * on];
}

export function zoomAt(camera: Camera, px: number, py: number, factor: number, limits: ZoomLimits): Camera {
  const { fit } = limits;
  const k = Math.min(limits.max, Math.max(fit.k, camera.k * factor));
  const ratio = k / camera.k;
  if (ratio === 1) return camera;
  if (ratio < 1 && k === fit.k) return { ...fit };
  const [ax, ay] = ratio > 1 ? anchor(camera, px, py, limits) : [px, py];
  const next: Camera = { k, x: ax + (camera.x - ax) * ratio, y: ay + (camera.y - ay) * ratio, turn: camera.turn };
  if (ratio > 1) return next;

  // On the way out the ring turns upright again about the pointer, and its
  // centre may stray less and less, so the whole ring is framed at the end
  // without a jump. Out from where one zoomed in, nothing is moved at all.
  const back = turnAbout(next, px, py, -nearestTurn(camera.turn) * (Math.log(ratio) / Math.log(fit.k / camera.k)));
  const left = (k / fit.k - 1) / (camera.k / fit.k - 1);
  const room = Math.max(limits.outer * (k - fit.k), Math.hypot(camera.x - fit.x, camera.y - fit.y) * left);
  const astray = Math.hypot(back.x - fit.x, back.y - fit.y);
  if (astray <= room) return back;
  return { ...back, x: fit.x + ((back.x - fit.x) / astray) * room, y: fit.y + ((back.y - fit.y) / astray) * room };
}

/** Keep some of the words on screen however far the ring is dragged. */
export function keepInView(camera: Camera, limits: ZoomLimits): Camera {
  const vx = limits.fit.x;
  const vy = limits.fit.y;
  const distance = Math.hypot(camera.x - vx, camera.y - vy);
  const room = limits.fit.k * limits.outer * 0.7;
  const furthest = limits.outer * camera.k;
  const nearest = Math.max(0, limits.inner * camera.k - room);
  const wanted = Math.min(furthest, Math.max(nearest, distance));
  if (wanted === distance || distance < 1) return camera;
  return { ...camera, x: vx + ((camera.x - vx) / distance) * wanted, y: vy + ((camera.y - vy) / distance) * wanted };
}

/** Drag: slide the whole ring, or, at reading size, turn it under the finger. */
export function dragBy(camera: Camera, px: number, py: number, dx: number, dy: number, reading: boolean): Camera {
  if (!reading) return { ...camera, x: camera.x + dx, y: camera.y + dy };
  const rx = px - camera.x;
  const ry = py - camera.y;
  const radius = Math.max(1, Math.hypot(rx, ry));
  const ux = rx / radius;
  const uy = ry / radius;
  const along = dx * ux + dy * uy;
  const across = dy * ux - dx * uy;
  return { ...camera, x: camera.x + along * ux, y: camera.y + along * uy, turn: camera.turn + across / radius };
}

export function mix(a: Camera, b: Camera, t: number): Camera {
  // Scale moves geometrically, and the centre with it, so a long zoom does not
  // rush past everything in its first frames.
  const k = a.k * Math.pow(b.k / a.k, t);
  const s = Math.abs(b.k - a.k) < 1e-6 ? t : (k - a.k) / (b.k - a.k);
  return { k, x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, turn: a.turn + (b.turn - a.turn) * t };
}

/** A wheel step smaller than this (the log of its factor) is applied as it comes: a
 *  trackpad sends many. A notch is 100 px, or as little as 33 on a screen scaled up threefold. */
export const WHEEL_DIRECT = 0.055;
/** The pull of a wheel notch towards its target, per ms: it arrives in about 150 ms. */
const WHEEL_PULL = 1 / 26;

/**
 * A wheel notch on its way: `left` is what remains of it (the log of the zoom
 * factor), `speed` how fast it is being applied, per ms. It starts and ends
 * gently, further notches only add to `left`, and it never passes its target.
 */
export function easeWheel(left: number, speed: number, ms: number): { left: number; speed: number } {
  const fade = Math.exp(-WHEEL_PULL * ms);
  const drift = left * WHEEL_PULL - speed;
  const next = { left: (left + drift * ms) * fade, speed: (speed + drift * WHEEL_PULL * ms) * fade };
  // Less than half a percent to go, and slower than that per frame: it has arrived.
  return Math.abs(next.left) < 0.004 && Math.abs(next.speed) < 0.0003 ? { left: 0, speed: 0 } : next;
}
