/**
 * The ring's camera: scale, centre and turn.
 *
 * Zooming in also turns the ring about the pointer, so that by the time the
 * words are large enough to read their lines are level. Dragging at reading
 * size turns it like a dial, which brings the next ayahs in level too.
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

export function zoomAt(camera: Camera, px: number, py: number, factor: number, limits: ZoomLimits): Camera {
  const min = Math.min(limits.fit.k, limits.read);
  const k = Math.min(limits.max, Math.max(min, camera.k * factor));
  const ratio = k / camera.k;
  if (ratio === 1) return camera;
  let next: Camera = { k, x: px + (camera.x - px) * ratio, y: py + (camera.y - py) * ratio, turn: camera.turn };

  if (ratio > 1) {
    if (camera.k >= limits.read) return next;
    const share = Math.min(1, Math.log(ratio) / Math.log(limits.read / camera.k));
    // Always level towards the left of the ring: there an Arabic line starts
    // at the ring and the next ayah is the one below.
    const distance = Math.hypot(px - next.x, py - next.y);
    const angle = distance < 1 ? Math.PI : Math.atan2(py - next.y, px - next.x);
    next = turnAbout(next, px, py, nearestTurn(Math.PI - angle) * share);
    // Lines settle with their first word at the free edge of the screen, so no
    // panel covers it and a zoom aimed beside the ring still lands on words.
    next.x += (limits.edge + (limits.inner - EDGE_ROOM) * k - next.x) * share;
  } else {
    const left = Math.log(camera.k / min);
    const share = left <= 0 ? 1 : Math.min(1, -Math.log(ratio) / left);
    if (share === 1) return { ...limits.fit };
    next = turnAbout(next, px, py, -nearestTurn(camera.turn) * share);
    next.x += (limits.fit.x - next.x) * share;
    next.y += (limits.fit.y - next.y) * share;
  }
  return next;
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
