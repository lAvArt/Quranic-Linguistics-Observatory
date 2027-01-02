import type * as THREE from "three/webgpu";
import type { Ground } from "./ground";
import type { Stage } from "./growth";

/** Where one looks from: over the town at a slant, or standing at its edge. */

export type View = "air" | "ground";
interface Pose { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number }
const STAND = 1.68, ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export class Eye {
  view: View = "air";
  /** Turn, slant, distance and middle of the view from the air. */
  private turn = -0.45; private slant = 0.34; private far = 250; private mx = 0; private mz = 8;
  private goal = { turn: -0.45, slant: 0.34, far: 250, mx: 0, mz: 8 };
  private look = 0; private nod = 0.02; private lookGoal = 0; private nodGoal = 0.02;
  private from: Pose | null = null; private since = 0; private lasts = 1; private done: (() => void) | null = null;
  constructor(readonly camera: THREE.PerspectiveCamera, private readonly ground: Pick<Ground, "height">, readonly stage: Stage, reach: number, private readonly still: boolean) {
    this.goal.far = this.far = Math.max(165, reach * 2.75); this.widest = this.far * 2.1;
    this.look = this.lookGoal = stage.way;
  }
  private readonly widest: number;
  /** How far one may come down before one stands on the ground. */
  static readonly LOW = 62;

  start(turn: number) { this.goal.turn = this.turn = turn; }
  arrive(lasts: number) { this.view = "air"; this.set(0, true); this.from = { ...this.air(), y: 620, x: this.air().x * 0.35, z: this.air().z * 0.35 + 40, fov: 42 }; this.since = 0; this.lasts = this.still ? 0.001 : lasts; }
  go(view: View, then?: () => void) {
    if (view === this.view) return;
    this.from = this.pose(); this.since = 0; this.lasts = this.still ? 0.001 : 3.4; this.view = view; this.done = then ?? null;
    if (view === "ground") { this.look = this.lookGoal = this.stage.way; this.nod = this.nodGoal = 0.02; } else { this.goal.far = this.far = Math.max(this.goal.far, 170); }
  }
  /** Turns slowly by itself until someone takes hold. */
  drift = true;
  touch() { this.drift = false; }
  get moving() { return this.from !== null; }
  drag(dx: number, dy: number, pan: boolean) {
    if (this.view === "ground") { this.lookGoal -= dx * 0.0022; this.nodGoal = Math.max(-0.5, Math.min(0.7, this.nodGoal + dy * 0.0018)); return; }
    const g = this.goal;
    if (pan) { const k = g.far * 0.0011, c = Math.cos(g.turn), s = Math.sin(g.turn); g.mx = Math.max(-150, Math.min(150, g.mx - (dx * c + dy * s) * k)); g.mz = Math.max(-150, Math.min(150, g.mz - (dy * c - dx * s) * k)); }
    else { g.turn -= dx * 0.0042; g.slant = Math.max(0.2, Math.min(1.35, g.slant + dy * 0.003)); }
  }
  /** Less than 1 comes nearer. Past the lowest point one lands; from the ground one goes up again. */
  zoom(by: number): View | null {
    this.drift = false;
    if (this.moving) return null;
    if (this.view === "ground") return by > 1 ? "air" : null;
    const far = this.goal.far * by;
    if (far < Eye.LOW) return "ground";
    this.goal.far = Math.min(this.widest, far);
    return null;
  }
  /** How much further one stands back where the free part of the screen is narrow. */
  private back = 1;
  private air(): Pose { const far = this.far * this.back, c = Math.cos(this.slant) * far, y = Math.sin(this.slant) * far; return { x: this.mx + Math.sin(this.turn) * c, y, z: this.mz + Math.cos(this.turn) * c, tx: this.mx, ty: 3, tz: this.mz, fov: 31 }; }
  private stand(): Pose { const { x, z } = this.stage, y = this.ground.height(x, z) + STAND, c = Math.cos(this.nod) * 30; return { x, y, z, tx: x + Math.cos(this.look) * c, ty: y + Math.sin(this.nod) * 30, tz: z + Math.sin(this.look) * c, fov: 47 }; }
  private pose(): Pose {
    const to = this.view === "air" ? this.air() : this.stand();
    if (!this.from) return to;
    const t = ease(Math.min(1, this.since / this.lasts)), f = this.from, m = (a: number, b: number) => a + (b - a) * t;
    return { x: m(f.x, to.x), y: Math.exp(m(Math.log(Math.max(1, f.y)), Math.log(Math.max(1, to.y)))), z: m(f.z, to.z), tx: m(f.tx, to.tx), ty: m(f.ty, to.ty), tz: m(f.tz, to.tz), fov: m(f.fov, to.fov) };
  }
  private set(dt: number, now = false) {
    const k = now || this.still ? 1 : 1 - Math.exp(-dt * 6), g = this.goal;
    this.turn += (g.turn - this.turn) * k; this.slant += (g.slant - this.slant) * k; this.far += (g.far - this.far) * k; this.mx += (g.mx - this.mx) * k; this.mz += (g.mz - this.mz) * k; this.look += (this.lookGoal - this.look) * k; this.nod += (this.nodGoal - this.nod) * k;
  }
  private age = 0;
  /** Moves on by dt seconds. */
  step(dt: number, tall: number) {
    if (this.drift && !this.still && !this.from && this.view === "air") this.goal.turn += dt * 0.012;
    this.back = Math.max(1, Math.min(1.75, 1.55 / Math.max(0.4, tall)));
    this.set(dt);
    if (this.from) { this.since += dt; if (this.since >= this.lasts) { this.from = null; const { done } = this; this.done = null; done?.(); } }
    const p = this.pose(), { camera } = this, floor = this.ground.height(p.x, p.z) + 1.2;
    // A camera that someone holds is never quite still; one in the air floats.
    this.age += dt;
    const t = this.age, live = this.still ? 0 : 1, low = Math.max(0, Math.min(1, 1 - (p.y - floor) / 40)), sway = (a: number, b: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4, held = live * (0.022 * low + 0.35 * (1 - low)), look = live * (0.05 * low + 0.5 * (1 - low));
    camera.position.set(p.x + sway(0.53, 0.91) * held, Math.max(floor, p.y + sway(0.71, 1.13) * held * 0.6), p.z + sway(0.47, 0.83) * held);
    camera.up.set(sway(0.31, 0.57) * 0.0035 * live, 1, 0);
    camera.lookAt(p.tx + sway(0.43, 0.77) * look, p.ty + sway(0.61, 0.97) * look, p.tz + sway(0.37, 0.69) * look);
    // On a tall screen the view is widened, so that as much of the town is seen from side to side.
    camera.fov = this.view === "ground" && tall < 1.1 ? Math.min(64, p.fov * 1.25) : p.fov;
    camera.near = p.y > 60 ? 4 : p.y > 12 ? 1 : 0.12; camera.far = 9000;
  }
}

interface Block { x: number; z: number; w: number; d: number; top: number }
/** The lie of the land in a coarse net, for the many looks over it that a choice needs. */
function net(ground: Ground): (x: number, z: number) => number {
  const side = 72, reach = 250, high = new Float32Array(side * side), k = (side - 1) / (2 * reach);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) high[j * side + i] = ground.height(i / k - reach, j / k - reach);
  return (x, z) => {
    const u = Math.max(0, Math.min(side - 1.001, (x + reach) * k)), v = Math.max(0, Math.min(side - 1.001, (z + reach) * k)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * side + i;
    return (high[o] * (1 - a) + high[o + 1] * a) * (1 - b) + (high[o + side] * (1 - a) + high[o + side + 1] * a) * b;
  };
}
/** How much of the picture from a place is town: 0 for none, 1 where something built stands over the horizon from side to side. What a hill hides does not count. */
export function filled(ground: Pick<Ground, "height">, { x, z, way }: Stage, built: readonly Block[]): number {
  const lines = 40, half = 0.64, own = ground.height(x, z) + STAND, hills = Array.from({ length: lines }, () => [] as number[]), out = new Float32Array(lines), far = 16;
  for (let i = 0; i < lines; i++) { const a = way + ((i + 0.5) / lines - 0.5) * 2 * half, c = Math.cos(a), s = Math.sin(a); let most = -1; for (let d = 6; d < 260; d += far) { most = Math.max(most, (ground.height(x + c * d, z + s * d) - own) / d); hills[i].push(most); } }
  for (const b of built) {
    if (b.top < 1) continue;
    const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz), r = Math.max(b.w, b.d) * 0.9;
    if (d < r + 2 || d > 250) continue;
    const at = Math.atan2(dz, dx) - way, turn = Math.atan2(Math.sin(at), Math.cos(at)), wide = Math.atan(r / d), rise = (ground.height(b.x, b.z) + b.top - own) / d;
    // A picture is about 0.43 high over the horizon; a house a tenth of that is seen, one as high as a third fills it.
    for (let i = Math.max(0, Math.floor(((turn - wide) / (2 * half) + 0.5) * lines)); i <= Math.min(lines - 1, ((turn + wide) / (2 * half) + 0.5) * lines - 0.5); i++) out[i] = Math.max(out[i], Math.min(1, Math.max(0, rise - Math.max(-0.02, hills[i][Math.min(hills[i].length - 1, Math.max(0, Math.floor((d - r - 6) / far)))])) / 0.13));
  }
  return out.reduce((sum, v) => sum + v, 0) / lines;
}
/** Whether one stands in an open lane that leads to the middle of the town, with room to both sides. */
function lane(x: number, z: number, built: readonly Block[]): boolean {
  const d = Math.hypot(x, z), ux = -x / d, uz = -z / d;
  return !built.some((b) => { const along = (b.x - x) * ux + (b.z - z) * uz; return along > 0 && along < d - 40 && Math.abs((b.x - x) * uz - (b.z - z) * ux) < Math.min(b.w, b.d) + 2.1; }) && !built.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) + 4);
}

/** Finds where to stand: outside the houses with the town before one, the sun to one side, and nothing in the face. */
export function standing(ground: Ground, sun: THREE.Vector3, houses: Block[], trees: { x: number; z: number; w: number }[], gates: { x: number; z: number; turn: number }[] = [], open = false): Stage {
  let best: Stage = { x: 0, z: 120, way: -Math.PI / 2 }, score = -Infinity;
  const bright = Math.atan2(sun.z, sun.x), flat = Math.hypot(sun.x, sun.z), ux = sun.x / flat, uz = sun.z / flat, fall = flat / sun.y, height = net(ground);
  const behind = (x: number, z: number) => { const h = height(x, z); for (let d = 6; d < 130; d += 8) if (height(x + ux * d, z + uz * d) - h > d / fall) return true; return false; };
  const shaded = (x: number, z: number) => behind(x, z) || houses.some((b) => { const along = (b.x - x) * ux + (b.z - z) * uz, off = Math.abs((b.x - x) * uz - (b.z - z) * ux); return along > 0 && along < b.top * fall + b.w && off < Math.max(b.w, b.d) + 6; });
  const leafy = (x: number, z: number) => trees.some((t) => { const along = (t.x - x) * ux + (t.z - z) * uz; return along > 0 && along < 24 && Math.abs((t.x - x) * uz - (t.z - z) * ux) < 5; });
  for (let i = 0, n = open ? 360 : 96; i < n; i++) for (let r = open ? 80 : 40; r < 210; r += open ? 4 : 8) {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    // Where the middle of the town is an open place, one looks along a lane to it, from between the houses.
    const along = open && r < 130 && lane(x, z, houses);
    if ((!along && ground.town(x, z) > 0.02) || ground.wet(x, z) > 0.02) continue;
    let near = Infinity, sx = 0, sz = 0, sum = 0;
    for (const { x: hx, z: hz, w: hw, d: hd } of houses) { const d = Math.hypot(hx - x, hz - z) - Math.min(hw, hd); near = Math.min(near, d); if (d < 75) { const w = 1 / d; sx += (hx - x) * w; sz += (hz - z) * w; sum += w; } }
    if ((!along && near < 26) || near > 62 || !sum) continue;
    if (!along && ground.trodden(x, z) > 0.1) continue;
    // A gate in the wall is worth looking at: from a little to one side of the road.
    const gate = gates.reduce<{ x: number; z: number; turn: number; d: number } | null>((has, g) => { const d = Math.hypot(g.x - x, g.z - z); return d < 78 && (!has || d < has.d) ? { ...g, d } : has; }, null), town = along ? Math.atan2(-z, -x) + 0.05 : Math.atan2(sz, sx), to = gate ? Math.atan2(gate.z - z, gate.x - x) + 0.1 : town, off = Math.abs(Math.atan2(Math.sin(to - town), Math.cos(to - town)));
    // Its wall should have the sun on this side.
    const face = gate ? Math.sin(gate.turn) * ux + Math.cos(gate.turn) * uz : 0, faced = gate ? face * Math.sign(Math.sin(gate.turn) * (x - gate.x) + Math.cos(gate.turn) * (z - gate.z)) : 0;
    const way = gate && off < 0.7 ? to : town, side = Math.abs(Math.atan2(Math.sin(way - bright), Math.cos(way - bright)));
    // Level ground under the feet, and none that rises before the eyes.
    const h = height(x, z), ahead = height(x + Math.cos(way) * 12, z + Math.sin(way) * 12) - h, across = height(x - Math.sin(way) * 8, z + Math.cos(way) * 8) - height(x + Math.sin(way) * 8, z - Math.cos(way) * 8);
    let s = -Math.max(0, height(x + Math.cos(way) * 28, z + Math.sin(way) * 28) - h - 1.5) * 0.7 - Math.abs(ahead) * 1.1 - Math.abs(across) * 0.8 - (along ? Math.abs(r - 94) * 0.06 : Math.abs(near - 46) * 0.09) - Math.abs(side - 2.1) * 3 + Math.min(sum, 0.5) * 2 + (along ? 7 : 0) + (gate && off < 0.7 && side < 2.7 && faced > 0.2 ? 4 - Math.abs(gate.d - 52) * 0.05 - off * 1.5 : 0);
    if (gate && faced < 0.2) s -= 2;
    // The town must fill the picture: a view of a bare hillside with a roof or two over it is none.
    if (s > score) { const share = filled({ height }, { x, z, way }, houses); s -= 9 * Math.max(0, 1 - share / 0.6) + 30 * Math.max(0, 0.5 - share); }
    if (s > score && !along && shaded(x, z)) s -= 4;
    if (s > score && leafy(x, z)) s -= 1;
    if (s > score) { score = s; best = { x, z, way }; }
  }
  return best;
}
