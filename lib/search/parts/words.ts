import { baseKey, hasArabic, isSpecific } from "@/lib/search/engine/keys";
import { ATTACHED_TEXT, PREFIX_TEXT, SEPARATE_TEXT, SUBJECT_TEXT, type PartCode } from "@/lib/search/parts/codes";
import { PART_COUNTS } from "@/lib/search/parts/partCounts";

/** What people call these things, so that typing the term offers the search. */
const TERMS: Record<string, readonly string[]> = {
  "aspect.PERF": ["past", "past tense", "perfect", "perfect verb", "ماض", "ماضي", "الماضي", "فعل ماض", "الفعل الماضي"],
  "aspect.IMPF": ["present", "present tense", "imperfect", "imperfect verb", "مضارع", "المضارع", "فعل مضارع", "الفعل المضارع"],
  "aspect.IMPV": ["imperative", "command", "commands", "فعل أمر", "فعل الأمر", "أفعال الأمر"],
  "voice.PASS": ["passive", "passive voice", "passive verb", "المبني للمجهول", "مبني للمجهول", "المجهول", "لم يسم فاعله"],
  "voice.ACT": ["active", "active voice", "المبني للمعلوم", "مبني للمعلوم"],
  "mood.IND": ["indicative", "مضارع مرفوع"],
  "mood.SUBJ": ["subjunctive", "مضارع منصوب"],
  "mood.JUS": ["jussive", "مجزوم", "المجزوم", "مضارع مجزوم"],
  "derived.act": ["active participle", "اسم الفاعل", "اسم فاعل"],
  "derived.pass": ["passive participle", "اسم المفعول", "اسم مفعول"],
  "derived.vn": ["verbal noun", "masdar", "مصدر", "المصدر", "المصادر"],
  "case.NOM": ["nominative", "مرفوع", "المرفوع"],
  "case.ACC": ["accusative", "منصوب", "المنصوب"],
  "case.GEN": ["genitive", "مجرور", "المجرور"],
  "state.INDEF": ["indefinite", "نكرة", "النكرة", "تنوين", "tanwin"],
  "number.S": ["singular", "مفرد", "المفرد"],
  "number.D": ["dual", "مثنى", "المثنى"],
  "number.P": ["plural", "جمع", "الجمع"],
  "gender.M": ["masculine", "مذكر", "المذكر"],
  "gender.F": ["feminine", "مؤنث", "المؤنث"],
  "person.1": ["first person", "متكلم", "المتكلم"],
  "person.2": ["second person", "مخاطب", "المخاطب"],
  "person.3": ["third person", "الغائب"],
  "pre.al": ["definite article", "definite", "أداة التعريف", "ال التعريف", "معرف بأل"],
  "pre.aINTG": ["همزة الاستفهام", "interrogative hamza"],
  "pre.lEMPH": ["لام التوكيد", "emphatic lam"],
  "pre.lIMPV": ["لام الأمر", "imperative lam"],
  "pre.lPRP": ["لام التعليل", "purpose lam"],
  "pre.wCONJ": ["واو العطف"],
  "pre.wCIRC": ["واو الحال"],
  "pre.wP": ["واو القسم", "oath", "oath waw"],
  "pre.fCAUS": ["فاء السببية"],
  "pre.ya": ["vocative", "ياء النداء", "نداء", "النداء"],
  "suf.n": ["نون التوكيد", "emphatic nun"],
  "fam.kana": ["كان وأخواتها", "kana and her sisters", "kana and its sisters"],
  "fam.inna": ["إن وأخواتها", "inna and her sisters", "inna and its sisters"],
  "fam.kada": ["كاد وأخواتها"],
  "on.V": ["object pronoun", "ضمير نصب متصل"],
  "on.N": ["possessive", "possessive pronoun", "ضمير جر متصل"],
  "subj.3MP": ["واو الجماعة"],
  "subj.3FP": ["نون النسوة"],
  "part.NEG": ["negation", "negative", "حرف نفي", "النفي", "نفي"],
  "part.PRO": ["prohibition", "النهي", "لا الناهية"],
  "part.COND": ["conditional", "الشرط", "أداة شرط", "حرف شرط"],
  "part.INTG": ["interrogative", "question", "الاستفهام", "استفهام"],
  "part.P": ["preposition", "prepositions", "حرف جر", "حروف الجر"],
  "part.CONJ": ["conjunction", "حرف عطف", "حروف العطف"],
  "part.INL": ["muqattaat", "disjointed letters", "الحروف المقطعة", "حروف مقطعة", "المقطعات"],
  "part.DEM": ["demonstrative", "اسم إشارة", "أسماء الإشارة"],
  "part.REL": ["relative pronoun", "اسم موصول", "الاسم الموصول", "الأسماء الموصولة"],
  "part.EXP": ["exception", "أداة استثناء", "الاستثناء"],
  "part.PN": ["proper noun", "proper nouns", "اسم علم", "أسماء الأعلام"],
};
for (const [form, names] of Object.entries({
  I: ["فعل", "ثلاثي مجرد"], II: ["فعّل"], III: ["فاعل"], IV: ["أفعل"], V: ["تفعّل"], VI: ["تفاعل"], VII: ["انفعل"], VIII: ["افتعل"], IX: ["افعلّ"], X: ["استفعل"],
})) TERMS[`form.${form}`] = [`form ${form.toLowerCase()}`, ...(form.length > 1 || form === "X" ? names : names.slice(1))];

const plain = (value: string) => (hasArabic(value) ? baseKey(value) : value.toLowerCase()).replace(/\s+/g, " ").trim();

const termIndex: [term: string, code: PartCode][] = Object.entries(TERMS).flatMap(([code, terms]) =>
  terms.map((term): [string, PartCode] => [plain(term), code as PartCode]));

const written: [text: string, code: PartCode][] = [
  ...Object.entries(PREFIX_TEXT).map(([v, text]): [string, PartCode] => [text, `pre.${v}`]),
  ...Object.entries(ATTACHED_TEXT).map(([v, text]): [string, PartCode] => [text, `att.${v}`]),
  ...Object.entries(SEPARATE_TEXT).map(([v, text]): [string, PartCode] => [text, `sep.${v}`]),
  ...Object.entries(SUBJECT_TEXT).flatMap(([v, texts]) => texts.split("\u060C ").map((text): [string, PartCode] => [text, `subj.${v}`])),
];

export const countOfPart = (code: string) => PART_COUNTS[code] ?? 0;
const commonestFirst = (codes: PartCode[]) => [...new Set(codes)].filter(countOfPart).sort((a, b) => countOfPart(b) - countOfPart(a));

/** Parts written like this: هم is a joined pronoun and a separate one. */
export function partsWritten(text: string): PartCode[] {
  if (!hasArabic(text)) return [];
  const typed = text.trim();
  const key = plain(typed);
  const found = written.filter(([sign]) => plain(sign) === key);
  // كِ means the feminine; ك alone could be either.
  const exact = isSpecific(typed) ? found.filter(([sign]) => sign === typed) : [];
  return commonestFirst((exact.length ? exact : found).map(([, code]) => code));
}

/** Parts called this by grammarians, in either language. `soFar` also takes an unfinished term. */
export function partsCalled(text: string, soFar = false): PartCode[] {
  const typed = plain(text);
  if (typed.length < 3) return [];
  const same = termIndex.filter(([term]) => term === typed);
  const found = same.length || !soFar ? same : termIndex.filter(([term]) => term.startsWith(typed));
  return commonestFirst(found.map(([, code]) => code));
}
