import type { World } from "@/lib/rijal/journey";
import { provinceOf } from "@/lib/rijal/provinces";
import type { Lettering } from "./scene";

/** The seas under the names the early geographers wrote, in map pixels. */
const SEAS: (Omit<Lettering, "text" | "sea"> & { ar: string; en: string })[] = [
  { ar: "بحر الروم", en: "Sea of al-Rum", at: [1890, 968], size: 1.7, bend: 0.12 },
  { ar: "بحر القلزم", en: "Sea of al-Qulzum", at: [2200, 1530], size: 1.7, turn: 1.02, bend: 0.02 },
  { ar: "بحر فارس", en: "Sea of Fars", at: [2835, 1262], size: 1.7, turn: 0.62, bend: 0.05 },
  { ar: "بحر الخزر", en: "Sea of the Khazars", at: [2815, 545], size: 1.8, turn: 1.25, bend: 0.04 },
  { ar: "بحر الهند", en: "Sea of al-Hind", at: [3190, 1745], size: 2.1, turn: -0.45, bend: 0.14 },
];

/** Province names, each at the middle of its towns and sized by how far they spread. */
export function lettering(world: World, lang: "ar" | "en"): Lettering[] {
  const towns = new Map<string, [number, number][]>();
  for (const p of world.places) if (p.province && !p.region) towns.set(p.province, [...(towns.get(p.province) ?? []), p.at]);
  const middle = (n: number[]) => [...n].sort((a, b) => a - b)[n.length >> 1];
  const out: Lettering[] = [];
  for (const [code, at] of towns) {
    if (at.length < 8) continue;
    const x = middle(at.map((a) => a[0])), y = middle(at.map((a) => a[1]));
    const spread = middle(at.map((a) => Math.hypot(a[0] - x, a[1] - y)));
    out.push({ text: provinceOf(code)[lang].replace(/ \(.*\)/, "").toLocaleUpperCase(lang), at: [x, y], size: Math.min(2.8, Math.max(1.5, spread / 52)), sea: false });
  }
  return [...out, ...SEAS.map(({ ar, en, ...rest }) => ({ ...rest, text: lang === "ar" ? ar : en, sea: true }))];
}
