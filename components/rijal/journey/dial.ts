/**
 * The face of the instrument, drawn as one picture for every position. Nothing on it is an
 * element of its own, so nothing is laid out again, faded or snapped to pixels while it turns.
 * All is measured from the line of years: `out` is so far outside it, towards the rim.
 */

/** How thick the engraved rim is, and how far in the still plate begins. */
export const RIM = 30, PLATE = -52;

const INK = "#2e2822", SOFT = "#6a5d4c", GOLD = "#8a6a2f", RUST = "#96401f", TEAL = "#24606d", LIGHT = "#f4eee2";

export interface Bead { at: number; tie: number; dated: boolean; open: boolean }
export interface Sign { at: number; to: number | null; row: number | null; kind: string; met: boolean; text: string; size: number }
export interface Face {
  way: 1 | -1;
  /** Radius of the line of years, and how far the events reach outside it. */
  round: number;
  line: number;
  band: number;
  row: number;
  /** Years the rule runs over, pixels to a year, and the life itself. */
  from: number;
  to: number;
  scale: number;
  born: number | null;
  died: number;
  beads: Bead[];
  signs: Sign[];
  silences: { at: number; text: string }[];
  shown: number;
  words: string;
  figures: string;
}

const star = (() => {
  // Two squares, one turned: the eight-pointed star, with the cross that is left between two of them.
  let made: { star: Path2D; cross: Path2D } | null = null;
  return () => {
    if (made) return made;
    const star = new Path2D(), cross = new Path2D(), R = 8.6, r = R * 0.765;
    for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, k = i % 2 ? r * 0.93 : R; star[i ? "lineTo" : "moveTo"](Math.sin(a) * k, -Math.cos(a) * k); }
    star.closePath();
    star.moveTo(2.6, 0); star.arc(0, 0, 2.6, 0, Math.PI * 2);
    // The cross stands halfway to the next star.
    const c = [[-3.2, -9], [3.2, -9], [3.2, -3.4], [4.6, 0], [3.2, 3.4], [3.2, 9], [-3.2, 9], [-3.2, 3.4], [-4.6, 0], [-3.2, -3.4]];
    c.forEach(([x, y], i) => cross[i ? "lineTo" : "moveTo"](x, y));
    cross.closePath();
    return (made = { star, cross });
  };
})();

const cut = new Map<string, string>();
/** Words that fit, or as many of their letters as do. */
function fitted(ctx: CanvasRenderingContext2D, text: string, room: number) {
  const key = `${ctx.font}|${room}|${text}`, known = cut.get(key);
  if (known !== undefined) return known;
  let some = text;
  while (some.length > 3 && ctx.measureText(some === text ? some : `${some}…`).width > room) some = some.slice(0, -1).trimEnd();
  if (cut.size > 600) cut.clear();
  cut.set(key, some === text ? text : `${some}…`);
  return cut.get(key)!;
}

/** The engraved rim: a fillet, a band of eight-pointed stars, a fillet. The same one goes round everything that is round. */
export function band(ctx: CanvasRenderingContext2D, { dots, cx, cy, outer, from, to, start = 0, tone = () => 1, fade = () => 1 }: {
  dots: number; cx: number; cy: number; /** Its outermost radius. */ outer: number; /** The part of it that is seen, from the top, clockwise. */ from: number; to: number;
  /** Where the first star stands, so that the band turns with what it holds. */ start?: number; tone?: (a: number) => number; fade?: (a: number) => number;
}) {
  const place = (a: number) => { const c = Math.cos(a) * dots, s = Math.sin(a) * dots; ctx.setTransform(c, s, -s, c, cx * dots, cy * dots); };
  const ring = (r: number, wide: number, color: string) => { ctx.beginPath(); ctx.arc(0, 0, r, from - Math.PI / 2, to - Math.PI / 2); ctx.lineWidth = wide; ctx.strokeStyle = color; ctx.stroke(); };
  place(0);
  ring(outer - 14.5, 29, LIGHT);
  ring(outer - 0.8, 1.6, INK);
  ring(outer - 4, 0.7, INK);
  ring(outer - 14.5, 20, "rgba(138, 106, 47, .13)");
  ring(outer - 25, 0.7, INK);
  ring(outer - 28, 1.3, INK);
  // A whole number of stars, and of the colours that take turns on them.
  const { star: eight, cross } = star(), middle = outer - 14.5, step = (Math.PI * 2) / (Math.max(4, Math.round((Math.PI * 2 * middle) / 21 / 4)) * 4);
  ctx.lineWidth = 0.75;
  for (let i = Math.ceil((from - start) / step); start + i * step <= to; i++) {
    const a = start + i * step, full = tone(a), seen = 0.35 + 0.65 * fade(a);
    place(a);
    ctx.translate(0, -middle);
    ctx.strokeStyle = "#5d4520";
    if (i % 2 === 0) { ctx.globalAlpha = seen * full; ctx.fillStyle = i % 4 === 0 ? "rgba(36, 96, 109, .55)" : "rgba(150, 64, 31, .38)"; ctx.fill(eight, "evenodd"); }
    ctx.globalAlpha = seen * (0.35 + 0.65 * full);
    ctx.stroke(eight);
    place(a + step / 2);
    ctx.translate(0, -middle);
    ctx.scale(0.36, 1);
    ctx.stroke(cross);
  }
  ctx.globalAlpha = 1;
}

export function drawDial(canvas: HTMLCanvasElement, face: Face, at: number, lean: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dots = Math.min(3, window.devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dots) || canvas.height !== Math.round(h * dots)) { canvas.width = Math.round(w * dots); canvas.height = Math.round(h * dots); }
  canvas.dataset.turn = ((-face.way * at) / face.round).toFixed(5);
  const { way, round, line, scale, from } = face, outer = round + line + RIM, cx = w / 2, cy = outer + 1.5;
  // Nothing is drawn beyond what the frame shows.
  const most = Math.min(Math.asin(Math.min(1, (cx + 30) / outer)), Math.acos(Math.max(-1, Math.min(1, (cy - h - 20) / outer))));
  const still = () => ctx.setTransform(dots, 0, 0, dots, cx * dots, cy * dots);
  const turned = (a: number) => { const c = Math.cos(a) * dots, s = Math.sin(a) * dots; ctx.setTransform(c, s, -s, c, cx * dots, cy * dots); };
  const angle = (x: number) => (way * (x - at)) / round;
  const far = (a: number) => { const t = (Math.abs(a) / most - 0.80) / 0.20; return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t; };
  const ring = (out: number, wide: number, color: string, a = -most, b = most) => {
    ctx.beginPath(); ctx.arc(0, 0, round + out, a - Math.PI / 2, b - Math.PI / 2); ctx.lineWidth = wide; ctx.strokeStyle = color; ctx.stroke();
  };
  const clamp = (a: number) => Math.max(-most, Math.min(most, a));
  /** From one place on the rule to another, whichever way it runs. */
  const span = (x0: number, x1: number, out: number, wide: number, color: string) => {
    const a = clamp(angle(x0)), b = clamp(angle(x1));
    if (Math.abs(a - b) > 1e-4) ring(out, wide, color, Math.min(a, b), Math.max(a, b));
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";

  // ---- the rim
  band(ctx, { dots, cx, cy, outer, from: -most, to: most, start: angle(0), tone: (a) => { const y = from + (at + (way * a) * round) / scale; return y >= (face.born ?? face.from) && y <= face.died ? 1 : 0.35; }, fade: far });

  // ---- the limb: one field to a year, as round the edge of an old map
  still();
  ring(3.5, 0.7, INK);
  ring(9.5, 0.7, INK);
  ring(33, 0.6, "rgba(46, 40, 34, .45)");
  const each = scale >= 5 ? 1 : scale >= 2 ? 5 : 10, half = (most * round) / scale, y0 = Math.max(1, Math.floor((from + at / scale - half) / each) * each), y1 = from + at / scale + half;
  for (let y = y0; y <= y1; y += each) if ((y / each) % 2 === 0) span((y - from) * scale, (y + each - from) * scale, 6.5, 6, INK);
  // What lies outside the life is paler.
  const veil = "rgba(240, 233, 219, .66)", start = ((face.born ?? from) - from) * scale, end = (face.died - from) * scale, edge = most * round + 40;
  if (angle(start) * way > -most) span(at - edge, start, 6.5, 7.4, veil);
  if (angle(end) * way < most) span(end, at + edge, 6.5, 7.4, veil);

  // ---- years: long strokes at the tens, a point at the fives
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (let y = Math.ceil(y0 / 5) * 5; y <= y1; y += 5) {
    const own = angle((y - from) * scale), inside = y >= (face.born ?? from) && y <= face.died;
    turned(own);
    ctx.globalAlpha = far(own) * (inside ? 1 : 0.55);
    if (y % 10) { if (scale * 5 > 16) { ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(0, -round - 18); ctx.lineTo(2.6, -round - 21.5); ctx.lineTo(0, -round - 25); ctx.lineTo(-2.6, -round - 21.5); ctx.fill(); } continue; }
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -round - 9.5); ctx.lineTo(0, -round - 13.5); ctx.moveTo(0, -round - 29.5); ctx.lineTo(0, -round - 33); ctx.stroke();
    if (scale * 10 < 30 && y % 50) continue;
    ctx.fillStyle = INK; ctx.font = `500 14.5px ${face.figures}`; ctx.direction = "ltr";
    ctx.fillText(String(y), 0, -round - 21);
  }
  ctx.globalAlpha = 1;

  // ---- the life: hollow, and filled as far as it has been walked
  still();
  span(start, end, 0, 5, INK);
  span(start + 1, end - 1, 0, 3.4, LIGHT);
  span(start + 1, Math.max(start + 1, Math.min(end - 1, at)), 0, 3.4, RUST);

  // ---- the world above the line
  for (const s of face.signs) if (s.to !== null) { still(); span(s.at, s.to, line - 5, 3, s.met ? "rgba(36, 96, 109, .4)" : "rgba(106, 93, 76, .35)"); }
  for (const s of face.signs) {
    const own = angle(s.at);
    if (Math.abs(own) > most + 0.25) continue;
    turned(own);
    const alpha = far(own), color = s.met ? TEAL : SOFT, top = -round - line + (s.row === null ? face.band : s.row * face.row + 10);
    if (Math.abs(own) < most) {
      ctx.globalAlpha = alpha * 0.55; ctx.strokeStyle = color; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -round - 33); ctx.lineTo(0, top + 4); ctx.stroke();
      ctx.globalAlpha = alpha; ctx.fillStyle = color;
      ctx.beginPath();
      if (s.kind === "born" || s.kind === "died") ctx.arc(0, top, 3, 0, Math.PI * 2); else { ctx.moveTo(0, top - 4.4); ctx.lineTo(3.7, top); ctx.lineTo(0, top + 4.4); ctx.lineTo(-3.7, top); ctx.closePath(); }
      ctx.fill();
      if (s.kind === "born") { ctx.fillStyle = LIGHT; ctx.beginPath(); ctx.arc(0, top, 1.7, 0, Math.PI * 2); ctx.fill(); }
    }
    if (s.row === null) continue;
    // The words lie along the ring they are written on, not along the stem.
    ctx.font = face.words;
    const said = fitted(ctx, s.text, s.size - 10), half = ctx.measureText(said).width / 2 + 9;
    ctx.globalAlpha = Math.min(alpha, far(angle(s.at + half * 2)));
    turned(own + (way * half) / -top);
    ctx.fillStyle = s.met ? TEAL : INK; ctx.direction = way < 0 ? "rtl" : "ltr"; ctx.textAlign = "center";
    ctx.fillText(said, 0, top + 0.5);
  }
  ctx.textAlign = "center";
  for (const s of face.silences) {
    const own = angle(s.at);
    if (Math.abs(own) > most) continue;
    turned(own);
    ctx.globalAlpha = far(own); ctx.fillStyle = SOFT; ctx.font = face.words; ctx.direction = way < 0 ? "rtl" : "ltr";
    ctx.fillText(s.text, 0, -round + 20);
  }

  const { star: eight } = star();
  // ---- his own stops, below it: a dated one hangs straight from its year, an undated one in a slack loop
  face.beads.forEach((b, i) => {
    const own = angle(b.at);
    if (Math.abs(own) > most) return;
    const tie = way * (b.tie - b.at), now = i === face.shown, low = b.dated ? 26 : 34;
    turned(own);
    ctx.translate(tie, -round + 2.5);
    ctx.rotate(((b.dated ? 0.3 : 1) * lean * Math.PI) / 180);
    ctx.translate(-tie, 0);
    ctx.globalAlpha = far(own) * (b.open ? 1 : 0.6);
    ctx.strokeStyle = b.open ? RUST : SOFT; ctx.lineWidth = now ? 1.7 : 1;
    ctx.beginPath();
    if (b.dated) { ctx.moveTo(tie, 0); ctx.lineTo(0, low); } else { ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-6, low - 7, 0, low - 4); ctx.quadraticCurveTo(6, low - 7, 9, 0); }
    ctx.stroke();
    ctx.translate(0, low);
    if (now) { ctx.save(); ctx.scale(1.12, 1.12); ctx.fillStyle = LIGHT; ctx.fill(eight); ctx.fillStyle = RUST; ctx.fill(eight, "evenodd"); ctx.restore(); return; }
    ctx.fillStyle = b.dated && b.open ? RUST : LIGHT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // ---- what does not turn: the scalloped plate in the middle, and the hand that reads the year
  still();
  ring(PLATE, 1.2, INK);
  ring(PLATE - 3, 0.6, INK);
  const lobes = Math.floor((most * 2 * (round + PLATE)) / 26), arcs = (Math.PI * 2 * (round + PLATE - 4)) / Math.round((Math.PI * 2 * (round + PLATE - 4)) / 26);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 0.9;
  for (let i = -Math.ceil(lobes / 2); i <= lobes / 2; i++) {
    turned((i * arcs) / (round + PLATE - 4));
    ctx.translate(0, -(round + PLATE - 4));
    ctx.beginPath(); ctx.arc(0, -3, arcs * 0.58, Math.PI * 0.17, Math.PI * 0.83); ctx.stroke();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(0, 5.2, 1.2, 0, Math.PI * 2); ctx.fill();
  }
  still();
  ctx.strokeStyle = RUST; ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(0, -round - line + 1); ctx.lineTo(0, -round - 10); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = RUST;
  ctx.beginPath(); ctx.moveTo(0, -round - 3); ctx.lineTo(5.5, -round - 13); ctx.lineTo(-5.5, -round - 13); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -round - line + 3); ctx.lineTo(7, -outer + 2); ctx.lineTo(-7, -outer + 2); ctx.fill();
}
