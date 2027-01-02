import { GOLDEN_ANGLE, separateBoxes, type SpreadBox } from "@/lib/viz/spread";
import { estimateLabelWidth, fitLabels, type LabelBox } from "@/lib/viz/labelPlacement";

/**
 * Geometry of the surah's roots: every root a disc whose area is its count,
 * the commonest in the middle and the rest outwards in order, each with its
 * commonest forms fanned out on the side away from the middle. In pixels,
 * relative to the centre of the free canvas.
 */

export interface FieldRoot {
  root: string;
  count: number;
  forms: { lemma: string; count: number }[];
}

export interface PlacedForm {
  lemma: string;
  x: number;
  y: number;
  r: number;
  labelX: number;
  labelY: number;
  anchor: "start" | "middle" | "end";
  /** Its name has room; otherwise it waits for a hover or a closer look. */
  named: boolean;
}

export interface PlacedRoot {
  root: string;
  x: number;
  y: number;
  r: number;
  fontSize: number;
  /** Text size of its forms' names. */
  formPx: number;
  /** The disc is wide enough to hold the count under the name. */
  countInside: boolean;
  forms: PlacedForm[];
}

export interface RootField {
  roots: PlacedRoot[];
  /** 1 when everything fits the canvas; above it, how much larger the field is. */
  scale: number;
}

const FORM_LABEL_PX = 13;
/** With few roots there is room to write their forms larger. */
const FORM_LABEL_PX_FEW = 20;
const STEM = 11;
/** The least clear space between two discs. */
const DISC_GAP = 8;
const FORM_SPREAD = 0.72;
/** Share of the canvas the cells may take before the field outgrows it. */
const MAX_FILL = 0.8;
/** Up to this many roots sit on one ring round the middle one. */
const ONE_RING = 9;

function fanForms(root: FieldRoot, x: number, y: number, r: number, maxCount: number, labelPx: number): PlacedForm[] {
  const isMiddle = Math.hypot(x, y) < 1;
  const outward = isMiddle ? -Math.PI / 2 : Math.atan2(y, x);
  return root.forms.map((form, i) => {
    const turn = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (isMiddle ? 2.1 : FORM_SPREAD * (1 + 8 / r));
    const angle = outward + turn;
    const size = 3 + 6 * Math.sqrt(form.count / maxCount);
    const reach = r + STEM + size;
    const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
    const anchor = ux > 0.4 ? "start" : ux < -0.4 ? "end" : "middle";
    const [fx, fy] = [x + ux * reach, y + uy * reach];
    return {
      lemma: form.lemma,
      x: fx,
      y: fy,
      r: size,
      labelX: fx + (anchor === "middle" ? 0 : Math.sign(ux) * (size + 4)),
      labelY: fy + (anchor === "middle" ? Math.sign(uy) * (size + labelPx * 0.75) : uy * 4),
      anchor,
      named: true,
    };
  });
}

const labelBox = (id: string, form: PlacedForm, labelPx: number): LabelBox => {
  const width = estimateLabelWidth(form.lemma.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, ""), labelPx);
  const x = form.anchor === "start" ? form.labelX + width / 2 : form.anchor === "end" ? form.labelX - width / 2 : form.labelX;
  return { id, x, y: form.labelY, width, height: labelPx * 1.2 };
};

export function layoutRootField(roots: readonly FieldRoot[], width: number, height: number, middle?: string | null): RootField {
  if (!roots.length || width <= 0 || height <= 0) return { roots: [], scale: 1 };
  // A narrow canvas can leave large discs no way past each other: draw them smaller.
  let field = placeRoots(roots, width, height, middle, 1);
  for (let size = 0.86; size > 0.5 && discsTouch(field.roots); size *= 0.86) field = placeRoots(roots, width, height, middle, size);
  return field;
}

function discsTouch(roots: readonly PlacedRoot[]): boolean {
  return roots.some((a, i) => roots.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + DISC_GAP));
}

function placeRoots(roots: readonly FieldRoot[], width: number, height: number, middle: string | null | undefined, size: number): RootField {
  const compact = Math.min(width, height) < 480;
  const maxCount = Math.max(...roots.map((d) => d.count));
  const share = Math.sqrt((width * height) / roots.length);
  const formPx = roots.length <= ONE_RING + 1 && !compact ? FORM_LABEL_PX_FEW : FORM_LABEL_PX;
  const largest = Math.min(compact ? 46 : 76, share * 0.42) * size;
  const smallest = Math.min(17, largest);
  const radiusOf = (count: number) => Math.max(smallest, largest * Math.sqrt(count / maxCount));

  const ranked = [...roots].sort((a, b) => b.count - a.count || a.root.localeCompare(b.root));
  const first = ranked.findIndex((d) => d.root === middle);
  if (first > 0) ranked.unshift(...ranked.splice(first, 1));

  // How much room a root's disc, forms and names take, whichever way they fan.
  const cell = (d: FieldRoot, x: number, y: number) => {
    const r = radiusOf(d.count);
    let [left, right, top, bottom] = [x - r, x + r, y - r, y + r];
    fanForms(d, x, y, r, maxCount, formPx).forEach((form) => {
      const box = labelBox("", form, formPx);
      left = Math.min(left, form.x - form.r, box.x - box.width / 2);
      right = Math.max(right, form.x + form.r, box.x + box.width / 2);
      top = Math.min(top, form.y - form.r, box.y - box.height / 2);
      bottom = Math.max(bottom, form.y + form.r, box.y + box.height / 2);
    });
    return { left: left - x, right: right - x, top: top - y, bottom: bottom - y };
  };
  const needed = ranked.reduce((sum, d) => {
    const c = cell(d, 300, 200);
    return sum + (c.right - c.left + 6) * (c.bottom - c.top + 6);
  }, 0);
  const scale = Math.max(1, Math.sqrt(needed / (width * height * MAX_FILL)));
  const [halfW, halfH] = [(width * scale) / 2, (height * scale) / 2];

  const others = ranked.length - 1;
  const boxes: (SpreadBox & { offsetX: number; offsetY: number })[] = ranked.map((d, i) => {
    let [x, y] = [0, 0];
    if (i > 0) {
      const oneRing = others <= ONE_RING;
      const angle = oneRing ? -Math.PI / 2 + ((i - 0.5) / others) * 2 * Math.PI : i * GOLDEN_ANGLE - Math.PI / 2;
      const out = oneRing ? 0.68 : 0.22 + 0.72 * Math.sqrt(i / others);
      [x, y] = [Math.cos(angle) * halfW * out, Math.sin(angle) * halfH * out];
    }
    const c = cell(d, x, y);
    const [offsetX, offsetY] = [(c.left + c.right) / 2, (c.top + c.bottom) / 2];
    return {
      homeX: x + offsetX,
      homeY: y + offsetY,
      x: x + offsetX,
      y: y + offsetY,
      halfWidth: (c.right - c.left) / 2 + 3,
      halfHeight: (c.bottom - c.top) / 2 + 3,
      offsetX,
      offsetY,
      fixed: i === 0,
    };
  });
  separateBoxes(boxes, { left: -halfW, right: halfW, top: -halfH, bottom: halfH });

  const placed: PlacedRoot[] = ranked.map((d, i) => {
    const r = radiusOf(d.count);
    const x = boxes[i].x - boxes[i].offsetX;
    const y = boxes[i].y - boxes[i].offsetY;
    return {
      root: d.root,
      x,
      y,
      r,
      fontSize: Math.max(14, Math.min(40, r * 0.6)),
      formPx,
      countInside: r >= 25,
      forms: fanForms(d, x, y, r, maxCount, formPx),
    };
  });

  // Names give way to every disc, and to the names of commoner roots.
  const discs = placed.map((p) => ({ id: `disc-${p.root}`, x: p.x, y: p.y, width: p.r * 1.8, height: p.r * 1.8 }));
  const names = placed.flatMap((p) => p.forms.map((form, i) => labelBox(`${p.root}|${i}`, form, formPx)));
  const fitted = fitLabels([...discs, ...names]);
  for (const p of placed) p.forms.forEach((form, i) => (form.named = fitted.has(`${p.root}|${i}`)));
  return { roots: placed, scale };
}

/** Of the roots given, those that share ayahs with one of them, most first. */
export function sharedAyahs(ayahsByRoot: ReadonlyMap<string, ReadonlySet<string>>, root: string, among: readonly string[]): { root: string; shared: number }[] {
  const own = ayahsByRoot.get(root);
  if (!own) return [];
  return among
    .filter((other) => other !== root)
    .map((other) => {
      let shared = 0;
      ayahsByRoot.get(other)?.forEach((ayah) => {
        if (own.has(ayah)) shared++;
      });
      return { root: other, shared };
    })
    .filter((tie) => tie.shared > 0)
    .sort((a, b) => b.shared - a.shared);
}
