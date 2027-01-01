/** Measures and noise that the land, its water and its plants share. */

/** One unit of a plan in metres: a house is ten metres wide. */
export const METRES = 200;
/** How far the pictures from above reach to each side, in metres. */
export const REACH = 290;
/** How far the picture of the trodden paths reaches. */
export const TRAILS = 420;

export const hash = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Even noise from 0 to 1. */
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - i), v = f(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
export const layered = (x: number, y: number, n: number) => { let sum = 0, a = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += noise(x, y) * a; all += a; a *= 0.5; const t = x * 1.62 - y * 1.18 + 13.7; y = x * 1.18 + y * 1.62 + 7.1; x = t; } return sum / all; };
/** How high a sheet lies at a place, on the very triangles it is drawn with. `line` is where its rows are, `high` a number for each corner. */
export function sheetAt(line: Float32Array, high: Float32Array, x: number, z: number): number {
  const side = line.length, cell = (v: number): [number, number] => { let a = 0, b = side - 1; while (b - a > 1) { const m = (a + b) >> 1; if (line[m] > v) b = m; else a = m; } return [a, Math.max(0, Math.min(1, (v - line[a]) / (line[b] - line[a])))]; };
  const [i, u] = cell(x), [j, v] = cell(z), k = j * side + i, b = high[k + 1], c = high[k + side];
  return u + v < 1 ? high[k] + (b - high[k]) * u + (c - high[k]) * v : high[k + side + 1] + (c - high[k + side + 1]) * (1 - u) + (b - high[k + side + 1]) * (1 - v);
}
/** The same with sharp backs, as rock wears. */
export const ridged = (x: number, y: number, n: number) => { let sum = 0, a = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += (1 - Math.abs(noise(x, y) * 2 - 1)) ** 1.6 * a; all += a; a *= 0.48; const t = x * 1.62 - y * 1.18 + 13.7; y = x * 1.18 + y * 1.62 + 7.1; x = t; } return sum / all; };
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
