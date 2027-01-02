import { isLeft, lineAngle, wordOffset, type Ring, type RingAyah, type RingWord, type RootLink } from "./layout";
import type { Camera } from "./camera";

export interface RingScene {
  ring: Ring;
  web: RootLink[];
  linksByRoot: Map<string, RootLink[]>;
  colorOf: (word: RingWord) => string;
  title: string;
  subtitle: string;
  lines: string[];
  quranFont: string;
  uiFont: string;
  ink: string;
  muted: string;
  accent: string;
  /** The faint web of shared roots. */
  thread: string;
}

export interface RingState {
  pinnedRoot: string | null;
  hoverRoot: string | null;
  selectedAyah: number | null;
  hoverAyah: number | null;
  hoverWord: string | null;
}

/** Below this many pixels per em a word is drawn as a stroke; above the second, as text. */
export const STROKE_UNTIL = 6.5;
export const TEXT_FROM = 9;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The whole-surah picture, kept from one frame to the next. It holds thousands
 * of strokes, so while a gesture runs the last one is moved, scaled and turned
 * as an image, and drawn afresh once the hand rests.
 */
export interface FarPicture {
  canvas: HTMLCanvasElement;
  camera: Camera;
  half: number;
  scene: RingScene;
  state: RingState;
}
/** Largest side of the kept picture, in device pixels; nearer than this, culling is cheaper. */
const FAR_LIMIT = 2600;
/** How far the kept picture is stretched or shrunk within one gesture before it is drawn again. */
const FAR_STRETCH = 2.4;

export function drawFar(kept: FarPicture | null, ratio: number, camera: Camera, scene: RingScene, state: RingState, moving: boolean, strokes = false): FarPicture | null {
  const same = !!kept && kept.scene === scene && sameState(kept.state, state);
  // A little soft while the hand moves, and sharp again as soon as it rests: all
  // the strokes and the web, drawn anew at every step of a zoom, cannot keep up.
  if (kept && same && moving && camera.k < TEXT_FROM) {
    const scale = camera.k / kept.camera.k;
    if (scale > 1 / FAR_STRETCH && scale < FAR_STRETCH) return kept;
  }
  // A zoom on its way to reading size keeps its strokes until there: writing
  // every word at each step between the two sizes took a tenth of a second a frame.
  if (camera.k >= (strokes ? TEXT_FROM : STROKE_UNTIL)) return null;
  const half = (scene.ring.outer + 1) * camera.k + 4;
  const side = Math.ceil(half * 2 * ratio);
  if (side > FAR_LIMIT) return null;
  if (kept && same && camera.k === kept.camera.k && camera.turn === kept.camera.turn) return kept;
  const canvas = kept?.canvas ?? document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawWords(ctx, half * 2, half * 2, ratio, { ...camera, x: half, y: half }, scene, state, true, strokes ? 0 : undefined);
  return { canvas, camera, half, scene, state };
}

function sameState(a: RingState, b: RingState): boolean {
  return a.pinnedRoot === b.pinnedRoot && a.hoverRoot === b.hoverRoot && a.selectedAyah === b.selectedAyah && a.hoverAyah === b.hoverAyah && a.hoverWord === b.hoverWord;
}

export function drawRing(ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number, camera: Camera, scene: RingScene, state: RingState, far?: FarPicture | null, lines?: LineImages | null, landing?: number | null) {
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.globalAlpha = 1;
  if (far) {
    const scale = camera.k / far.camera.k;
    ctx.translate(camera.x, camera.y);
    ctx.rotate(camera.turn - far.camera.turn);
    ctx.drawImage(far.canvas, -far.half * scale, -far.half * scale, far.half * 2 * scale, far.half * 2 * scale);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  } else {
    // In a long flight the words are strokes, giving way to the text as it lands.
    const written = landing ? landed(camera.k, landing) : undefined;
    drawWords(ctx, width, height, ratio, camera, scene, state, written === undefined ? !lines : written < 1, written);
    if (lines) drawMovingLines(ctx, width, height, ratio, camera, lines, written ?? 1);
  }
  drawLabels(ctx, width, height, camera, scene, state);
}

interface Look {
  color: string;
  alpha: number;
  hovered: boolean;
  /** Colour of the rule beneath the word; none while a root is being followed. */
  rule: string | null;
}

function lookOf(word: RingWord, isActive: boolean, scene: RingScene, state: RingState): Look {
  const root = state.hoverRoot ?? state.pinnedRoot;
  const match = !!root && word.token.root === root;
  const hovered = word.token.id === state.hoverWord;
  const someActive = state.hoverAyah ?? state.selectedAyah;
  return {
    color: match ? scene.accent : scene.ink,
    alpha: match || hovered || isActive ? 1 : root ? 0.42 : someActive ? 0.6 : 0.9,
    hovered,
    rule: root ? null : scene.colorOf(word),
  };
}

function setTextFont(ctx: CanvasRenderingContext2D, k: number, scene: RingScene) {
  ctx.font = `${k}px ${scene.quranFont}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.direction = "rtl";
}

/** One word, centred on the origin of the current transform. */
function paintWord(ctx: CanvasRenderingContext2D, word: RingWord, k: number, reading: number, look: Look, scene: RingScene) {
  if (look.hovered) {
    ctx.globalAlpha = 0.12 * reading;
    ctx.fillStyle = scene.ink;
    ctx.beginPath();
    ctx.roundRect((-word.width / 2 - 0.14) * k, -0.86 * k, (word.width + 0.28) * k, 1.62 * k, 0.28 * k);
    ctx.fill();
  }
  ctx.globalAlpha = look.alpha * reading;
  ctx.fillStyle = look.color;
  ctx.fillText(word.token.text, 0, 0.3 * k);
  if (look.rule) {
    // The word's kind (or its root's frequency), as a quiet rule beneath it.
    ctx.globalAlpha = 0.7 * look.alpha * reading;
    ctx.fillStyle = look.rule;
    ctx.fillRect((-word.width / 2) * k + 1, 0.78 * k, word.width * k - 2, Math.max(1, 0.05 * k));
  }
}

/**
 * Lines of text kept as images. Turning the ring sets every line at a new angle
 * on every frame, and shaping Arabic at each new angle is slow; so while a
 * gesture runs each line is painted once, level, and that image is turned.
 */
export interface LineImages {
  /** Each line's image and the size it was written at. */
  images: Map<number, { canvas: HTMLCanvasElement; k: number }>;
  /** The size new images are written at. */
  k: number;
  scene: RingScene;
  state: RingState;
}
const LINE_ABOVE = 1.35;
const LINE_BELOW = 1.05;
const LINE_SIDE = 0.4;
/** Ms a frame may spend writing again lines it already has at another size; the rest wait a frame, stretched. */
const LINE_TIME = 6;

/** How much of the text shows, 0 to 1, at size `k` of a flight whose reading end is `landing`. */
function landed(k: number, landing: number): number {
  return clamp((k / landing - LANDING_FROM) / 0.12, 0, 1);
}
/** The share of its reading size at which a flight's text begins to show. */
export const LANDING_FROM = 0.8;

function drawMovingLines(ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number, camera: Camera, lines: LineImages, alpha = 1) {
  const { scene, state } = lines;
  ctx.globalAlpha = alpha;
  const { ring } = scene;
  const began = performance.now();
  let late = false;
  for (const ayah of ring.ayahs) {
    if (!sliceVisible(ayah, ring, camera, width, height)) continue;
    const left = isLeft(ayah, camera.turn);
    for (let n = 0; n < ayah.lineCount; n++) {
      const index = ayah.firstLine + n;
      const line = ring.lines[index];
      const angle = lineAngle(ring, ayah, n, left) + camera.turn;
      const near = ring.inner * camera.k;
      const far = (ring.inner + line.length) * camera.k;
      const xs = [camera.x + Math.cos(angle) * near, camera.x + Math.cos(angle) * far];
      const ys = [camera.y + Math.sin(angle) * near, camera.y + Math.sin(angle) * far];
      const pad = 2 * camera.k;
      if (Math.max(...xs) < -pad || Math.min(...xs) > width + pad || Math.max(...ys) < -pad || Math.min(...ys) > height + pad) continue;
      let kept = lines.images.get(index);
      if (!kept || (kept.k !== lines.k && !late)) {
        const image = kept?.canvas ?? document.createElement("canvas");
        image.width = Math.ceil((line.length + 2 * LINE_SIDE) * lines.k * ratio);
        image.height = Math.ceil((LINE_ABOVE + LINE_BELOW) * lines.k * ratio);
        const pen = image.getContext("2d");
        if (!pen) continue;
        setTextFont(pen, lines.k, scene);
        const isActive = ayah.ayah === state.selectedAyah || ayah.ayah === state.hoverAyah;
        for (let i = line.from; i < line.to; i++) {
          const word = ring.words[i];
          const middle = LINE_SIDE + line.length - word.start - word.width / 2;
          pen.setTransform(ratio, 0, 0, ratio, middle * lines.k * ratio, LINE_ABOVE * lines.k * ratio);
          paintWord(pen, word, lines.k, 1, lookOf(word, isActive, scene, state), scene);
        }
        lines.images.set(index, (kept = { canvas: image, k: lines.k }));
        late = performance.now() - began > LINE_TIME;
      }
      const image = kept.canvas;
      const scale = camera.k / kept.k;
      const w = (image.width / ratio) * scale;
      const h = (image.height / ratio) * scale;
      const c = Math.cos(left ? angle + Math.PI : angle) * ratio;
      const s = Math.sin(left ? angle + Math.PI : angle) * ratio;
      ctx.setTransform(c, s, -s, c, ((xs[0] + xs[1]) / 2) * ratio, ((ys[0] + ys[1]) / 2) * ratio);
      ctx.drawImage(image, -w / 2, -LINE_ABOVE * kept.k * scale, w, h);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

export function keepLines(kept: LineImages | null, camera: Camera, scene: RingScene, state: RingState, moving: boolean, landing?: number | null): LineImages | null {
  if (!moving || camera.k < TEXT_FROM) return null;
  // One set of images at the size a flight ends or began at; otherwise new ones at each scale band.
  if (landing && landed(camera.k, landing) === 0) return null;
  if (!kept || kept.scene !== scene || !sameState(kept.state, state)) return { images: new Map(), k: landing || camera.k, scene, state };
  const k = landing || (camera.k / kept.k > 0.8 && camera.k / kept.k < 1.25 ? kept.k : camera.k);
  // The images of the last band stay, stretched, until their turn comes to be written again.
  return k === kept.k ? kept : { ...kept, k };
}

function drawWords(ctx: CanvasRenderingContext2D, width: number, height: number, ratio: number, camera: Camera, scene: RingScene, state: RingState, withWords = true, written?: number) {
  const { ring } = scene;
  const { k, x: cx, y: cy, turn } = camera;
  const reset = () => ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  reset();
  ctx.lineCap = "butt";
  const reading = written ?? clamp((k - STROKE_UNTIL) / (TEXT_FROM - STROKE_UNTIL), 0, 1);
  const root = state.hoverRoot ?? state.pinnedRoot;

  /* The ring line and the roots' arcs, inside the hole. */
  const foot = (ring.inner - numberBand(k)) * k;
  const near = Math.hypot(Math.max(0, -cx, cx - width), Math.max(0, -cy, cy - height)) < foot;
  if (near && foot > 0) {
    const arcs = (links: RootLink[]) => {
      ctx.beginPath();
      for (const link of links) {
        const a = ring.byAyah.get(link.from)!.mid + turn;
        const b = ring.byAyah.get(link.to)!.mid + turn;
        const x1 = cx + Math.cos(a) * foot;
        const y1 = cy + Math.sin(a) * foot;
        const x2 = cx + Math.cos(b) * foot;
        const y2 = cy + Math.sin(b) * foot;
        let span = Math.abs(b - a);
        if (span > Math.PI) span = 2 * Math.PI - span;
        const middle = Math.abs(b - a) > Math.PI ? (a + b) / 2 + Math.PI : (a + b) / 2;
        const depth = foot * Math.max(0.1, 0.78 - span * 0.3);
        const mx = cx + Math.cos(middle) * depth;
        const my = cy + Math.sin(middle) * depth;
        if (Math.max(x1, x2, mx) < 0 || Math.min(x1, x2, mx) > width || Math.max(y1, y2, my) < 0 || Math.min(y1, y2, my) > height) continue;
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(mx, my, x2, y2);
      }
      ctx.stroke();
    };
    ctx.strokeStyle = scene.ink;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, foot, 0, 2 * Math.PI);
    ctx.stroke();
    // A full web is kept fainter, line by line, than one of a few threads.
    const webAlpha = (root ? 0.08 : clamp(0.62 - scene.web.length * 0.0007, 0.34, 0.6)) * (1 - reading);
    if (webAlpha > 0.01) {
      ctx.globalAlpha = webAlpha;
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = scene.thread;
      arcs(scene.web);
      clearHub(ctx, cx, cy, foot);
    }
    if (root) {
      ctx.strokeStyle = scene.accent;
      ctx.globalAlpha = 0.75 - 0.35 * reading;
      ctx.lineWidth = 1.25;
      arcs(scene.linksByRoot.get(root) ?? []);
    }
    ctx.globalAlpha = 1;
  }

  drawSlices(ctx, width, height, camera, scene, state);

  /* The words. Only slices that reach the screen are visited in detail. */
  const strokes = new Map<string, number[]>();
  const texts: { word: RingWord; x: number; y: number; angle: number; look: Look }[] = [];
  const marks: [number, number][] = [];
  const active = state.hoverAyah ?? state.selectedAyah;
  const margin = 2 * k;
  for (const ayah of withWords ? ring.ayahs : []) {
    if (!sliceVisible(ayah, ring, camera, width, height)) continue;
    const left = isLeft(ayah, turn);
    const isActive = ayah.ayah === active || ayah.ayah === state.selectedAyah;
    for (let n = 0; n < ayah.lineCount; n++) {
      const angle = lineAngle(ring, ayah, n, left) + turn;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const line = ring.lines[ayah.firstLine + n];
      for (let i = line.from; i < line.to; i++) {
        const word = ring.words[i];
        const r0 = (ring.inner + wordOffset(ring, word, left)) * k;
        const r1 = r0 + word.width * k;
        const x0 = cx + ux * r0;
        const y0 = cy + uy * r0;
        const x1 = cx + ux * r1;
        const y1 = cy + uy * r1;
        if (Math.max(x0, x1) < -margin || Math.min(x0, x1) > width + margin || Math.max(y0, y1) < -margin || Math.min(y0, y1) > height + margin) continue;
        const match = !!root && word.token.root === root;
        const hovered = word.token.id === state.hoverWord;
        const color = match ? scene.accent : root || (active && !isActive) ? scene.ink : scene.colorOf(word);
        const alpha = match || hovered ? 1 : root ? (isActive ? 0.55 : 0.17) : active ? (isActive ? 1 : 0.28) : 0.95;
        if (match && k < 4) marks.push([(x0 + x1) / 2, (y0 + y1) / 2]);
        if (reading < 1) {
          const key = `${color}|${alpha}`;
          let list = strokes.get(key);
          if (!list) strokes.set(key, (list = []));
          list.push(x0, y0, x1, y1);
        }
        if (reading > 0 && written === undefined) {
          texts.push({ word, x: (x0 + x1) / 2, y: (y0 + y1) / 2, angle: left ? angle + Math.PI : angle, look: lookOf(word, isActive, scene, state) });
        }
      }
    }
  }
  if (reading < 1) {
    ctx.lineWidth = Math.max(1, (k < 3 ? 1.15 : 0.95) * k);
    strokes.forEach((list, key) => {
      const [color, alpha] = key.split("|");
      ctx.strokeStyle = color;
      ctx.globalAlpha = Number(alpha) * (1 - reading);
      ctx.beginPath();
      for (let i = 0; i < list.length; i += 4) {
        ctx.moveTo(list[i], list[i + 1]);
        ctx.lineTo(list[i + 2], list[i + 3]);
      }
      ctx.stroke();
    });
  }
  // From afar a match is a word a pixel or two long: mark it so it can be seen.
  if (marks.length) {
    ctx.fillStyle = scene.accent;
    ctx.globalAlpha = 1 - reading;
    ctx.beginPath();
    for (const [x, y] of marks) {
      ctx.moveTo(x + 2.4, y);
      ctx.arc(x, y, 2.4, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  if (texts.length) {
    setTextFont(ctx, k, scene);
    for (const { word, x, y, angle, look } of texts) {
      const c = Math.cos(angle) * ratio;
      const n = Math.sin(angle) * ratio;
      ctx.setTransform(c, n, -n, c, x * ratio, y * ratio);
      paintWord(ctx, word, k, reading, look, scene);
    }
    reset();
  }
  ctx.globalAlpha = 1;
}

/** Fades the web out behind the surah's name, so the name stays easy to read. */
function clearHub(ctx: CanvasRenderingContext2D, cx: number, cy: number, foot: number) {
  const radius = foot * 0.62;
  const fade = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  fade.addColorStop(0, "rgba(0,0,0,0.9)");
  fade.addColorStop(0.5, "rgba(0,0,0,0.72)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = 1;
  ctx.fillStyle = fade;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

/** Fewer ayahs than this and each slice is drawn: the lines alone leave the circle unseen. */
const SLICES_UNTIL = 40;

/** The slice of the ayah being looked at and, in a short surah, every other one. */
function drawSlices(ctx: CanvasRenderingContext2D, width: number, height: number, camera: Camera, scene: RingScene, state: RingState) {
  const { ring } = scene;
  const { k, x: cx, y: cy, turn } = camera;
  const active = state.hoverAyah ?? state.selectedAyah;
  const few = ring.ayahs.length < SLICES_UNTIL;
  const r0 = Math.max(0, (ring.inner - 0.5) * k);
  const r1 = (ring.outer + 0.5) * k;
  if (r1 <= r0) return;
  // Faint at the hub and clear at the rim, so a slice reads as light falling
  // outwards and not as a grey plate.
  const shade = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  shade.addColorStop(0, "transparent");
  shade.addColorStop(1, scene.ink);
  ring.ayahs.forEach((ayah, i) => {
    const isActive = ayah.ayah === active || ayah.ayah === state.selectedAyah;
    if (!isActive && !few) return;
    if (!sliceVisible(ayah, ring, camera, width, height)) return;
    ctx.fillStyle = shade;
    ctx.globalAlpha = isActive ? 0.2 : i % 2 === 0 ? 0.11 : 0.06;
    const inset = few ? Math.min(0.012, (ayah.a0 - ayah.a1) * 0.08) : 0;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, ayah.a1 + turn + inset, ayah.a0 + turn - inset);
    ctx.arc(cx, cy, r0, ayah.a0 + turn - inset, ayah.a1 + turn + inset, true);
    ctx.closePath();
    ctx.fill();
    if (!few) return;
    ctx.globalAlpha = isActive ? 0.9 : 0.35;
    ctx.strokeStyle = scene.ink;
    ctx.lineWidth = isActive ? 2 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, ayah.a1 + turn + inset, ayah.a0 + turn - inset);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
}

function drawLabels(ctx: CanvasRenderingContext2D, width: number, height: number, camera: Camera, scene: RingScene, state: RingState) {
  const { ring } = scene;
  const { k, x: cx, y: cy, turn } = camera;
  const reading = clamp((k - STROKE_UNTIL) / (TEXT_FROM - STROKE_UNTIL), 0, 1);
  const foot = (ring.inner - numberBand(k)) * k;
  const active = state.hoverAyah ?? state.selectedAyah;

  /* Ayah numbers, just inside the ring. */
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  const last = ring.ayahs[ring.ayahs.length - 1]?.ayah ?? 0;
  const pixelsPerLine = ring.step * ring.inner * k;
  const every = pixelsPerLine > 11 ? 1 : last > 200 ? 25 : last > 80 ? 20 : last > 20 ? 10 : 5;
  const size = clamp(0.6 * k, 11, 16);
  for (const ayah of ring.ayahs) {
    const isActive = ayah.ayah === active || ayah.ayah === state.selectedAyah;
    if (!isActive && every > 1 && ayah.ayah !== 1 && ayah.ayah % every !== 0) continue;
    if (!isActive && every > 1 && active && Math.abs(ayah.mid - (ring.byAyah.get(active)?.mid ?? 9)) * ring.inner * k < 26) continue;
    const radius = (ring.inner - numberBand(k) / 2) * k;
    // At reading size the number sits beside the ayah's first line.
    const angle = (reading === 1 ? lineAngle(ring, ayah, 0, isLeft(ayah, turn)) : ayah.mid) + turn;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue;
    ctx.font = `${isActive ? 600 : 500} ${isActive ? size + 1 : size}px ${scene.uiFont}`;
    ctx.fillStyle = isActive ? scene.accent : scene.muted;
    ctx.fillText(String(ayah.ayah), x, y);
  }

  /* The hub: what this circle is. */
  const hub = foot * 0.62;
  const hubOnScreen = cx > -hub && cy > -hub && cx < width + hub && cy < height + hub;
  if (hub > 28 && hubOnScreen && (reading < 1 || ring.inner * k < 340)) {
    ctx.globalAlpha = 1;
    const titleSize = clamp(hub * 0.36, 18, 40);
    const small = clamp(hub * 0.13, 12, 15);
    const rows = [scene.subtitle, ...scene.lines].filter(Boolean);
    let y = cy - (rows.length * small * 1.55) / 2;
    ctx.direction = "rtl";
    ctx.fillStyle = scene.ink;
    ctx.font = `700 ${titleSize}px ${scene.quranFont}`;
    ctx.fillText(scene.title, cx, y);
    y += titleSize * 0.72 + small * 0.5;
    ctx.direction = "inherit";
    ctx.font = `500 ${small}px ${scene.uiFont}`;
    rows.forEach((row) => {
      ctx.fillStyle = scene.muted;
      ctx.fillText(row, cx, y, hub * 2.4);
      y += small * 1.55;
    });
  }
}

/** Space kept for the ayah numbers, in ems: a steady ~28px whatever the zoom. */
function numberBand(k: number): number {
  return Math.max(28 / k, 1.6);
}

function sliceVisible(ayah: RingAyah, ring: Ring, camera: Camera, width: number, height: number): boolean {
  if (ring.outer * camera.k * 2 < Math.max(width, height) * 1.6) return true;
  // The slice's bounding circle against the screen.
  const middle = ((ring.inner + ring.outer) / 2) * camera.k;
  const half = ((ring.outer - ring.inner) / 2) * camera.k + ((ayah.a0 - ayah.a1) / 2) * ring.outer * camera.k;
  const x = camera.x + Math.cos(ayah.mid + camera.turn) * middle;
  const y = camera.y + Math.sin(ayah.mid + camera.turn) * middle;
  return x > -half && y > -half && x < width + half && y < height + half;
}
