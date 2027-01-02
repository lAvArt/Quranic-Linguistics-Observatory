/**
 * Grows bushes and trees as real ones grow: stems from the ground or a trunk, boughs that
 * part and part again towards the open places of the crown, and twigs at their ends. The
 * crown is given as a few masses with gaps between them; the boughs find their own way.
 */
import { frameOf } from "./twigs.mjs";

const { hypot, min, max, abs, cos, sin, floor, PI } = Math;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };

export function dice(seed) { let s = seed; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * `stems` are lines of points to start from, `masses` the parts of the crown: middle, half sizes, and how
 * thickly it is set. `step` is the length of one piece of a bough.
 */
export function grow({ stems, masses, step, reach, kill, wander = 0.25, up = 0.12, roll }) {
  const nodes = [], cell = reach, at = new Map(), key = (p) => `${floor(p[0] / cell)},${floor(p[1] / cell)},${floor(p[2] / cell)}`;
  const put = (p, parent) => { const n = { p, parent, kids: 0, i: nodes.length }; nodes.push(n); if (parent >= 0) nodes[parent].kids++; const k = key(p); (at.get(k) ?? at.set(k, []).get(k)).push(n); return n.i; };
  for (const { line, from = -1 } of stems) {
    // The nearest of what stands already is where a bough leaves its stem.
    let last = from; if (from === "near") { let far = Infinity; for (const n of nodes) { const d = hypot(...sub(n.p, line[0])); if (d < far) { far = d; last = n.i; } } }
    const loose = [roll() * 9, roll() * 9];
    for (let i = 1; i < line.length; i++) { const long = hypot(...sub(line[i], line[i - 1])), k = max(1, Math.round(long / step)); for (let j = i === 1 && last < 0 ? 0 : 1; j <= k; j++) { const t = j / k, w = sin(PI * t) * step * 1.6 * wander * 3; last = put([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t + sin(t * 5 + loose[0]) * w, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t, line[i - 1][2] + (line[i][2] - line[i - 1][2]) * t + cos(t * 4 + loose[1]) * w], last); } }
  }
  let aims = [];
  for (const [m, { c, r, n }] of masses.entries()) for (let i = 0; i < n; i++) { let d; do d = [roll() * 2 - 1, roll() * 2 - 1, roll() * 2 - 1]; while (hypot(...d) > 1); const l = hypot(...d) || 1, k = l ** -0.45; aims.push({ p: d.map((v, e) => c[e] + v * k * r[e]), m }); }
  aims = aims.filter((a) => a.p[1] > 0.04);
  for (let turn = 0; turn < 220 && aims.length; turn++) {
    const pull = new Map();
    for (const a of aims) {
      const [i, j, k] = a.p.map((v) => floor(v / cell)); let best = null, far = turn < 40 ? reach * 1.6 : reach;
      for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) for (let z = k - 1; z <= k + 1; z++) for (const n of at.get(`${x},${y},${z}`) ?? []) { const d = hypot(a.p[0] - n.p[0], a.p[1] - n.p[1], a.p[2] - n.p[2]); if (d < far) { far = d; best = n; } }
      a.far = best ? far : Infinity; if (best) { const s = pull.get(best.i) ?? [0, 0, 0]; const d = unit(sub(a.p, best.p)); pull.set(best.i, add(s, d)); }
    }
    if (!pull.size) break;
    for (const [i, s] of pull) { const n = nodes[i]; if (n.kids > 3) continue; const was = n.parent >= 0 ? unit(sub(n.p, nodes[n.parent].p)) : [0, 1, 0], d = unit(add(add(add(unit(s), was, 0.35), [0, up, 0]), [roll() - 0.5, roll() - 0.5, roll() - 0.5], wander)); put(add(n.p, d, step), i); }
    aims = aims.filter((a) => a.far > kill);
  }
  // How thick each piece is, from what it carries.
  for (const n of nodes) n.load = n.kids ? 0 : 1;
  for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if (n.parent >= 0) nodes[n.parent].load += n.load; }
  return nodes;
}
/** The wood as pipes. Only what is thicker than `least`; `sides` for the thick and the thin. `fat` makes all of it thicker, and nothing is thinner than `floor`. */
export function pipes(nodes, { thin, power = 2.3, least = 0, sides = [7, 5, 3], foot = 1.35, skip = 1, fat = 1, floor = 0 }) {
  const P = [], N = [], I = [], wide = (n) => thin * n.load ** (1 / power), drawn = (n) => max(floor, wide(n) * fat), heir = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n) => { if (n.parent >= 0 && (heir[n.parent] < 0 || nodes[heir[n.parent]].load < n.load)) heir[n.parent] = n.i; });
  const ring = (p, d, r, n, turn) => { const a = unit(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), at = P.length / 3; for (let i = 0; i < n; i++) { const t = (i / n) * 2 * PI + turn, w = add(a.map((v) => v * cos(t)), b, sin(t)); P.push(...add(p, w, r)); N.push(...w); } return at; };
  for (const start of nodes) {
    // A line of pieces starts at a root and at every parting that does not carry the most.
    if (start.parent >= 0 && heir[start.parent] === start.i) continue;
    const line = start.parent >= 0 ? [nodes[start.parent]] : []; for (let k = start.i; k >= 0; k = heir[k]) line.push(nodes[k]);
    const kept = line.filter((n, i) => i === 0 || (wide(n) >= least && (i % skip === 0 || i === line.length - 1 || i === 1))); if (kept.length < 2) continue;
    const thick = wide(line[1] ?? line[0]), n = thick > thin * 5 ? sides[0] : thick > thin * 2 ? sides[1] : sides[2]; let last = -1;
    kept.forEach((node, i) => { const a = kept[max(0, i - 1)], b = kept[min(kept.length - 1, i + 1)], d = unit(sub(b.p, a.p)), r = (i === 0 && start.parent >= 0 ? drawn(line[1]) * 0.9 : drawn(node)) * (node.parent < 0 ? foot : 1), at = ring(node.p, d, i === kept.length - 1 ? r * 0.5 : r, n, 0.3); if (last >= 0) for (let k = 0; k < n; k++) { const j = (k + 1) % n; I.push(last + k, last + j, at + k, last + j, at + j, at + k); } last = at; });
  }
  return { position: Float32Array.from(P), normal: Float32Array.from(N), index: Uint32Array.from(I) };
}
/** The same with at most so many faces: the thinnest boughs go first, the trunk never does. */
export function boughs(nodes, faces, how) {
  let low = 0, high = 1, best = pipes(nodes, { ...how, least: 0 });
  if (best.index.length / 3 <= faces) return best;
  for (let i = 0; i < 18; i++) { const least = (low + high) / 2, one = pipes(nodes, { ...how, least }); if (one.index.length / 3 > faces || !one.index.length) { if (one.index.length) low = least; else high = least; } else { best = one; high = least; } }
  return best;
}
/**
 * The twigs of a crown: cards that stand with their foot on the wood and go on where it ends.
 * `kinds` are kinds of leaves with their share, `half` half the length of a twig, `full` how many bear many leaves.
 */
export function clothe(nodes, masses, { kinds, half, much = 1, full = 0.6, shoots = 0.12, droop = 0, bare = 0, pairs = 0.8, rich = 0, roll }) {
  const out = [], middle = masses.reduce((s, m) => add(s, m.c, 1 / masses.length), [0, 0, 0]), pick = () => { let k = roll(); for (const [kind, share] of kinds) { k -= share; if (k < 0) return kind; } return kinds[0][0]; };
  for (const n of nodes) {
    if (n.parent < 0 || n.load > 4 || roll() < bare) continue;
    const times = n.kids ? (roll() < 0.5 * much ? 1 : 0) : 1 + Math.floor(much - 0.8 + roll());
    for (let k = 0; k < times; k++) {
      const own = masses.reduce((best, m) => { const d = hypot(...sub(n.p, m.c).map((v, e) => v / m.r[e])); return d < best[0] ? [d, m] : best; }, [Infinity, masses[0]]), away = unit(sub(n.p, own[1].c)), wide = unit(sub(n.p, middle)), was = unit(sub(n.p, nodes[n.parent].p));
      const top = own[0] > 0.72 && away[1] > 0.1, shoot = top && roll() < shoots, spare = n.kids ? 1.1 : 0.5, up = unit(add(add(add(was, away, n.kids ? 0.9 : 0.5), [0, (shoot ? 1.4 : 0.35) - droop, 0]), [roll() - 0.5, roll() - 0.5, roll() - 0.5], spare)), h = half * (0.75 + roll() * 0.5) * (shoot ? 1.2 : 1);
      const kind = pick(), frame = frameOf(kind, shoot ? "shoot" : roll() < rich ? "spray" : roll() < full ? "full" : "thin"), way = unit(add(add(away, wide, 0.5), up, 0.5)), mid = add(n.p, up, h * 0.96), lift = min(1, 0.55 + own[0] * 0.5);
      let side = unit(cross(up, unit(add(way, [roll() - 0.5, roll() - 0.5, roll() - 0.5], 1.1))));
      for (const stands of roll() < pairs ? [false, true] : [false]) { if (stands) side = unit(add(cross(up, side), side, (roll() - 0.5) * 0.6)); out.push({ mid, side: side.map((v) => v * h), up: up.map((v) => v * h), way, frame, bend: (roll() - 0.5) * 0.12 * h, grow: 1, lift }); }
    }
  }
  return out;
}
/**
 * A cushion: a few humps that lie in the sand with their lower half, set all over with sprays. Whatever comes near the
 * ground stands on it, so nothing shows beneath. Further in are dark pads, or the sky would show through. `out` and `rise`
 * say how far the sprays lean out and up, `pads` how many of them lie flat on the hump, as it is for the distance.
 */
export function cushion(humps, { count, half, kinds, out = 0.7, rise = 0.6, loose = 0.5, inner = 0.2, pads = 0, root = 0.1, roll }) {
  const all = [], free = (p, own) => humps.every((m) => m === own || hypot(...sub(p, m.c).map((v, e) => v / m.r[e])) > 0.92), areas = humps.map(({ r }) => r[0] * (r[0] + r[1] * 2)), sum = areas.reduce((a, b) => a + b, 0), pick = () => { let k = roll(); for (const [kind, share] of kinds) { k -= share; if (k < 0) return kind; } return kinds[0][0]; }, loosely = (k) => [(roll() - 0.5) * k, (roll() - 0.5) * k, (roll() - 0.5) * k];
  const places = new Map(); for (let i = 0; i < count * 14; i++) {
    let k = roll() * sum, j = 0; while (j < humps.length - 1 && (k -= areas[j]) > 0) j++;
    const m = humps[j], y = roll() < 0.2 ? roll() * 0.15 : roll(), a = roll() * 2 * PI, f = Math.sqrt(1 - y * y), d = [cos(a) * f, y, sin(a) * f], p = d.map((v, e) => m.c[e] + v * m.r[e] * (0.94 + roll() * 0.12)); if (free(p, m)) places.set(p, unit(d.map((v, e) => v / m.r[e])));
  }
  for (const p of spaced([...places.keys()], count, roll)[0]) {
    const n = places.get(p), h = half * (0.78 + roll() * 0.5), flat = roll() < pads;
    let up, side, mid;
    if (flat) { const face = unit(add(n, loosely(1))), e = unit(cross(abs(face[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], face)), g = cross(face, e), t = roll() * 6.283; side = add(e.map((v) => v * cos(t)), g, sin(t)); up = cross(face, side); mid = add(p, n, -h * 0.3); mid[1] = max(mid[1], h * 0.25); }
    else { up = unit(add(add(n.map((v) => v * out), [0, rise, 0]), loosely(loose * 2))); if (up[1] < 0.12) up = unit([up[0], 0.12, up[2]]); side = unit(cross(up, unit(add(n, loosely(1.3))))); mid = add(p, up, -h * 0.72); const foot = mid[1] - up[1] * h; if (foot < h * 0.5 || p[1] < h) mid[1] -= foot + root * (0.6 + roll() * 0.8); }
    all.push({ mid, side: side.map((v) => v * h), up: up.map((v) => v * h), way: unit(add(n, [0, 0.3, 0])), frame: frameOf(pick(), flat ? "pad" : "spray"), bend: (roll() - 0.5) * 0.25 * h, grow: 1, lift: 1 });
  }
  for (let i = 0, n = Math.round(count * inner); i < n; i++) { const m = humps[i % humps.length], a = roll() * 2 * PI, y = roll() * 0.8, f = Math.sqrt(1 - y * y), d = [cos(a) * f, y, sin(a) * f], h = half * 1.15, p = d.map((v, e) => m.c[e] + v * max(0, m.r[e] - h * 0.9) * 0.8), side = unit(cross([0, 1, 0], unit([d[0] + 1e-3, 0, d[2]]))); p[1] = max(p[1], h * 0.45); all.push({ mid: p, side: side.map((v) => v * h), up: [0, h, 0], way: unit(add(d, [0, 0.3, 0])), frame: frameOf(pick(), "pad"), bend: 0, grow: 1, lift: 0.45 }); }
  return all;
}
/** Chooses places in a crown, no two nearer than `gap`. */
export function apart(points, gap, roll) {
  const at = new Map(), key = (p) => p.map((v) => floor(v / gap)), out = [];
  const order = points.map((p) => [roll(), p]).sort((a, b) => a[0] - b[0]);
  for (const [, p] of order) { const [i, j, k] = key(p); let free = true; for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) for (let c = -1; c <= 1 && free; c++) for (const q of at.get(`${i + a},${j + b},${k + c}`) ?? []) if (hypot(...sub(p, q)) < gap) { free = false; break; } if (!free) continue; const name = `${i},${j},${k}`; at.set(name, [...(at.get(name) ?? []), p]); out.push(p); }
  return out;
}
/** As `apart`, but so many of them: the gap is found. */
export function spaced(points, count, roll) {
  let low = 0.001, high = 4, best = [points, 0]; if (points.length <= count) return best;
  for (let i = 0; i < 16; i++) { const gap = Math.sqrt(low * high), some = apart(points, gap, roll); if (some.length > count) low = gap; else { high = gap; best = [some, gap]; } }
  return best;
}
/** The same crown for the distance: so many pads of leaves at the ends of its boughs, each as large as the room it has. */
export function tufts(cards, { count, size = 1, kinds, across = 0.5, roll }) {
  const of = new Map(cards.map((c) => [c.mid, c])), [places, gap] = spaced(cards.map((c) => c.mid), Math.round(count / (1 + across)), roll), half = gap * size;
  return places.flatMap((p) => {
    const { way, lift } = of.get(p); let k = roll(), kind = kinds[0][0]; for (const [name, share] of kinds) { k -= share; if (k < 0) { kind = name; break; } }
    let face = unit(add(way, [roll() - 0.5, roll() - 0.5, roll() - 0.5], 0.9)); if (abs(face[1]) > 0.95) face = unit([face[0] + 0.4, face[1], face[2] + 0.2]);
    let side = unit(cross([0, 1, 0], face)), up = cross(face, side); const lean = (roll() - 0.5) * 3, h = half * (0.8 + roll() * 0.45), c = cos(lean), s = sin(lean); [side, up] = [add(side.map((v) => v * c), up, s), add(up.map((v) => v * c), side, -s)];
    const list = [{ side, up }]; if (roll() < across) list.push({ side: cross(side, up), up });
    return list.map((l) => ({ mid: add(p, way, -h * 0.3), side: l.side.map((v) => v * h), up: l.up.map((v) => v * h), way, frame: frameOf(kind, "pad"), bend: 0, grow: 1, lift }));
  });
}
