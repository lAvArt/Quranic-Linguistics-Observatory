import type { Segment } from "@/lib/corpus/morphologyLoader";
import { isQacTag, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import type { PartCode } from "@/lib/search/parts/codes";

/**
 * Turns the features the Quranic Arabic Corpus gives a part of a word into part
 * codes. Used only while building the index: see scripts/build-parts.ts.
 */

const PREFIXES: Record<string, string> = {
  w: "w", f: "f", l: "l", A: "a", "bi+": "b", "ka+": "k", "sa+": "s", "ta+": "t", "Al+": "al", "ya+": "ya", "ha+": "ha",
};
/** Endings that are always an object or a possessor, never a subject. */
const OBJECT_FORMS = new Set(["h", "hA", "hm", "hmA", "hn", "k", "km", "kmw", "kmA", "kn", "nY"]);
const FAMILIES: Record<string, string> = { kaAn: "kana", "<in~": "inna", kaAd: "kada" };
const DERIVED = { ACT: "act", PASS: "pass" } as const;

const letters = (form: string) => form.replace(/[^A-Za-z'|><&}{*$]/g, "").replace(/[aiuoFNK]/g, "");
/** The source names a dual's gender only now and then, so it is left out. */
const pronoun = (pgn: string) => pgn.replace(/^([23])[MF]D$/, "$1D");

const PGN = /^([123])?([MF])?([SDP])?$/;

/** The codes of each part of one word, in order. */
export function partCodes(segments: Segment[], id = ""): PartCode[][] {
  const verb = segments.find((s) => s.tag === "V");
  const verbPgn = verb?.features.find((f) => /^[123][MF]?[SDP]$/.test(f));
  let endings = 0;

  return segments.map((segment, i): PartCode[] => {
    const { tag, features } = segment;
    const unknown = (what: string): never => {
      throw new Error(`Unknown ${what} at ${id}: ${features.join("|")}`);
    };
    if (!isQacTag(tag)) unknown("tag");
    const codes: PartCode[] = [`part.${tag}`];

    if (features[0] === "PREFIX") {
      const name = features[1];
      const letter = PREFIXES[name] ?? PREFIXES[name.split(":")[0]] ?? unknown("prefix");
      codes.push(`pre.${letter}`);
      if (name.includes(":")) codes.push(`pre.${letter}${tag}`);
      return codes;
    }

    if (features[0] === "SUFFIX") {
      const pgn = features.find((f) => f.startsWith("PRON:"))?.slice(5);
      if (pgn) {
        codes[0] = "part.PRON";
        endings++;
        const subject = verb && endings === 1 && pgn === verbPgn && !OBJECT_FORMS.has(letters(segment.form));
        if (subject) codes.push(`subj.${pronoun(pgn)}`);
        else {
          const host = segments.slice(0, i).reverse().find((s) => s.features[0] === "STEM") ?? unknown("ending");
          codes.push(`att.${pronoun(pgn)}`, `on.${hostOf(host.tag)}`);
        }
      } else if (features[1] === "+n:EMPH") codes.push("suf.n");
      else if (features[1] === "+VOC") codes.push("suf.m");
      else if (features[1] !== "l:P+") unknown("ending");
      return codes;
    }

    if (features[0] !== "STEM") unknown("part");
    if (tag === "PRON") {
      const pgn = features.find((f) => /^[123][MF]?[SDP]$/.test(f)) ?? unknown("pronoun");
      // لَهُمْ: the source calls هُمْ a stem of its own, but it is joined to the ل.
      if (segments[i - 1]?.tag === "P") codes.push(`att.${pronoun(pgn)}`, "on.P");
      else codes.push(`sep.${pronoun(pgn)}`);
      return codes;
    }

    const participle = features.includes("PCPL");
    for (const feature of features.slice(1)) {
      if (/^(POS|LEM|ROOT):/.test(feature)) continue;
      const [key, value] = feature.split(":");
      const shape = PGN.exec(feature);
      if (shape) {
        if (shape[1]) codes.push(`person.${shape[1]}`);
        if (shape[2]) codes.push(`gender.${shape[2]}`);
        if (shape[3]) codes.push(`number.${shape[3]}`);
      } else if (/^\([IVX]+\)$/.test(feature)) codes.push(`form.${feature.slice(1, -1)}`);
      else if (feature === "PERF" || feature === "IMPF" || feature === "IMPV") codes.push(`aspect.${feature}`);
      else if (feature === "NOM" || feature === "ACC" || feature === "GEN") codes.push(`case.${feature}`);
      else if (feature === "INDEF") codes.push("state.INDEF");
      else if (feature === "VN") codes.push("derived.vn");
      else if (feature === "ACT" || feature === "PASS") codes.push(participle ? `derived.${DERIVED[feature]}` : `voice.${feature}`);
      else if (key === "MOOD") codes.push(`mood.${value}`);
      else if (key === "SP") codes.push(`fam.${FAMILIES[value] ?? unknown("family")}`);
      else if (feature !== "PCPL") unknown("feature");
    }
    // What the source leaves unsaid because it is the usual case.
    if (tag === "V") {
      if (!codes.some((c) => c.startsWith("form."))) codes.push("form.I");
      if (!codes.includes("voice.PASS")) codes.push("voice.ACT");
      if (codes.includes("aspect.IMPF") && !codes.some((c) => c.startsWith("mood."))) codes.push("mood.IND");
    }
    return codes;
  });
}

function hostOf(tag: string): "V" | "N" | "P" {
  const pos = isQacTag(tag) ? QAC_TAG_POS[tag] : "P";
  return pos === "V" ? "V" : pos === "N" || pos === "ADJ" ? "N" : "P";
}
