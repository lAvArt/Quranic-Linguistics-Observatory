/**
 * Precompute per-LEMMA and per-FORM stats for the home-search "exact match"
 * drill-down (root → lemma → form).
 *
 * The default home search resolves a word to its ROOT and counts every
 * derivative (عزيز, عزّة, يعزّ … all under عزز). This index lets the user narrow
 * to the specific LEMMA (the word + its inflections: عزيز, عزيزًا, العزيز) or the
 * exact surface FORM, with a real occurrence count + a verse carousel for each.
 *
 * Counts are token occurrences (matching root-stats). `refs` are DISTINCT ayahs
 * (first matching word position each), capped — enough to fill the carousel; the
 * client renders them through the existing `/api/corpus/occurrences?refs=` path,
 * so no DB column or API change is needed. (No per-sūrah "top" breakdown is
 * stored — the drill-down panel shows count + carousel; the sūrah distribution
 * stays a root-level view — which keeps this file lean.)
 *
 * Emits `public/data/lemma-form-stats.json` (lazy-loaded on first drill-down).
 * Run: npx tsx scripts/build-lemma-form-stats.ts
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lemmaKeyOf } from "../lib/corpus/lemmaFormStatsClient";
import { parseMorphologyText } from "../lib/corpus/morphologyLoader";
import { normalizeArabicForSearch, foldHamza } from "../lib/search/arabicNormalize";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SRC = path.join(ROOT_DIR, "public", "data", "quranic-corpus-morphology-0.4.txt");
const OUT = path.join(ROOT_DIR, "public", "data", "lemma-form-stats.json");

const REF_CAP = 10; // distinct ayahs kept per entry (carousel shows ≤10)

interface Entry {
  d: string; // display (Arabic, with diacritics)
  c: number; // occurrence count (tokens)
  r: string | null; // bare root
  l?: string | null; // normalized lemma key (forms only — links form → lemma)
  refs: [number, number, number][]; // distinct-ayah [sura, ayah, word]
  seenAyah: Set<string>;
}

function makeEntry(d: string, r: string | null, l?: string | null): Entry {
  return { d, c: 0, r, l, refs: [], seenAyah: new Set() };
}
function record(e: Entry, sura: number, ayah: number, word: number) {
  e.c += 1;
  const ak = `${sura}:${ayah}`;
  if (!e.seenAyah.has(ak) && e.refs.length < REF_CAP) {
    e.seenAyah.add(ak);
    e.refs.push([sura, ayah, word]);
  }
}
function serialize(e: Entry) {
  const out: Record<string, unknown> = { d: e.d, c: e.c, refs: e.refs };
  if (e.r) out.r = e.r;
  if (e.l) out.l = e.l;
  return out;
}

async function main() {
  const text = await fs.readFile(SRC, "utf8");
  const words = parseMorphologyText(text, { strict: true });

  const forms = new Map<string, Entry>();
  const lemmas = new Map<string, Entry>();
  // A spelling can belong to several lemmas (كتب: كَتَبَ, كِتَٰب, كُتُب). It links to
  // the commonest, not to whichever the mushaf happens to use first.
  const lemmasOfForm = new Map<string, Map<string, number>>();
  // The same for a lemma typed without its small alef (رحمن for رَحْمَٰن).
  const rasmKeys = new Map<string, Set<string>>();

  for (const [id, w] of words) {
    const [sura, ayah, word] = id.split(":").map(Number);
    const formKey = normalizeArabicForSearch(w.text);
    const lemKey = w.hasLemma ? lemmaKeyOf(w.lemma) : "";

    if (formKey.length >= 2) {
      let fe = forms.get(formKey);
      if (!fe) { fe = makeEntry(w.text, w.root || null); forms.set(formKey, fe); }
      record(fe, sura, ayah, word);
      if (lemKey) {
        const counts = lemmasOfForm.get(formKey) ?? new Map<string, number>();
        counts.set(lemKey, (counts.get(lemKey) ?? 0) + 1);
        lemmasOfForm.set(formKey, counts);
      }
    }
    if (lemKey.length >= 2) {
      let le = lemmas.get(lemKey);
      if (!le) { le = makeEntry(w.lemma, w.root || null); lemmas.set(lemKey, le); }
      record(le, sura, ayah, word);
      const rasm = normalizeArabicForSearch(w.lemma);
      if (rasm !== lemKey) rasmKeys.set(rasm, (rasmKeys.get(rasm) ?? new Set()).add(lemKey));
    }
  }
  for (const [key, counts] of lemmasOfForm) {
    forms.get(key)!.l = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  const formsOut: Record<string, unknown> = {};
  for (const [k, e] of forms) formsOut[k] = serialize(e);
  const lemmasOut: Record<string, unknown> = {};
  for (const [k, e] of lemmas) lemmasOut[k] = serialize(e);
  for (const [rasm, keys] of rasmKeys) {
    if (rasm.length < 2 || rasm in lemmasOut) continue;
    const commonest = [...keys].sort((a, b) => lemmas.get(b)!.c - lemmas.get(a)!.c)[0];
    lemmasOut[rasm] = lemmasOut[commonest];
  }

  // Hamza-dropped aliases (قُرْءَان → قران) so a hamza-less query reaches the
  // entry. Additive: only fill a folded key that has no direct entry, so a word
  // written with an explicit hamza never clobbers a distinct plain-alef word.
  const addHamzaAliases = (out: Record<string, unknown>) => {
    let n = 0;
    for (const k of Object.keys(out)) {
      const fh = foldHamza(k);
      if (fh.length >= 2 && fh !== k && !(fh in out)) {
        out[fh] = out[k];
        n += 1;
      }
    }
    return n;
  };
  const formAliases = addHamzaAliases(formsOut);
  const lemmaAliases = addHamzaAliases(lemmasOut);

  await fs.writeFile(OUT, JSON.stringify({ version: 1, forms: formsOut, lemmas: lemmasOut }));
  const bytes = (await fs.stat(OUT)).size;
  console.log(
    `✅ lemma-form-stats.json — ${lemmas.size} lemmas (+${lemmaAliases} aliases) · ${forms.size} forms (+${formAliases} aliases) · ${(bytes / 1024).toFixed(0)} KB`,
  );
  for (const q of ["عزيز", "العزيز", "صالح", "موسي", "قران", "قرءان"]) {
    const nk = normalizeArabicForSearch(q);
    const f = formsOut[nk] as { d: string; c: number } | undefined;
    const l = lemmasOut[nk] as { d: string; c: number } | undefined;
    console.log(`   ${q}: form=${f ? `${f.d} ×${f.c}` : "—"} · lemma=${l ? `${l.d} ×${l.c}` : "—"}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
