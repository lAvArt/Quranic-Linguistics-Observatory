"use client";

import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { readingLabel } from "@/components/search/readingLabel";
import { ATTACHED_TEXT, groupOf, PREFIX_TEXT, SEPARATE_TEXT, SUBJECT_TEXT, valueOf } from "@/lib/search/parts/codes";
import { isQacTag, QAC_TAG_POS, posTagKey } from "@/lib/corpus/posLabel";
import type { Interpretation, Suggestion } from "@/lib/search/engine/types";

/** The pattern of each verb form, on the letters of فعل. */
const FORM_TEXT: Record<string, string> = {
  I: "فَعَلَ", II: "فَعَّلَ", III: "فَاعَلَ", IV: "أَفْعَلَ", V: "تَفَعَّلَ", VI: "تَفَاعَلَ",
  VII: "ٱنْفَعَلَ", VIII: "ٱفْتَعَلَ", IX: "ٱفْعَلَّ", X: "ٱسْتَفْعَلَ", XI: "ٱفْعَالَّ", XII: "ٱفْعَلَلَّ",
};

export interface PartLabel {
  /** The part as it is written, when it has a written form. */
  sign?: string;
  name: string;
}

const splitPrefix = (value: string) => /^([a-z]+)([A-Z]*)$/.exec(value) ?? [value, value, ""];
/** pre.wCONJ is a use of pre.w. */
export const prefixOf = (code: string) => `pre.${splitPrefix(valueOf(code))[1]}`;

/** Names a part code, short for a chip under its group's heading and in full elsewhere. */
export function usePartLabel() {
  const t = useTranslations("SearchPage.parts");
  const tAll = useTranslations();

  const label = useCallback((code: string): PartLabel => {
    const group = groupOf(code);
    const value = valueOf(code);
    const named = (key: string) => (t.has(key as never) ? t(key as never) : value);
    switch (group) {
      case "pre": {
        const [, letter, use] = splitPrefix(value);
        const written = PREFIX_TEXT[letter] ?? letter;
        // A joining stroke shows that the letter leans on what follows.
        const sign = /[وأا]$/.test(written) || letter === "al" ? written : `${written}ـ`;
        if (!use) return { sign, name: named(`pre.${letter}`) };
        return { sign, name: t.has(`use.${value}` as never) ? t(`use.${value}` as never) : isQacTag(use) ? tAll(`PosTag.${use}`) : use };
      }
      case "att": return { sign: `ـ${ATTACHED_TEXT[value] ?? ""}`, name: named(`pron.${value}`) };
      case "sep": return { sign: SEPARATE_TEXT[value], name: named(`pron.${value}`) };
      case "subj": return { sign: (SUBJECT_TEXT[value] ?? "").split("، ").map((end) => `ـ${end}`).join("، "), name: named(`pron.${value}`) };
      case "form": return { sign: FORM_TEXT[value], name: value };
      case "part": return { name: isQacTag(value) ? tAll(posTagKey({ tag: value, pos: QAC_TAG_POS[value] })) : value };
      default: return { name: named(`${group}.${value}`) };
    }
  }, [t, tAll]);

  /** One line that makes sense without its group's heading. */
  const full = useCallback((code: string): string => {
    const { sign, name } = label(code);
    const group = groupOf(code);
    const key = (["pre", "att", "on", "sep", "subj", "form", "part"] as const).find((g) => g === group) ?? "other";
    // Isolated, or the sign and a Latin name would swap sides.
    return t(`full.${key}`, { name: sign ? `\u2068${sign}\u2069 (${name})` : name });
  }, [label, t]);

  return { label, full };
}

/** As readingLabel, for readings that can also be a word part. */
export function useReadingLabel() {
  const locale = useLocale();
  const { full } = usePartLabel();
  return useCallback(
    (reading: Pick<Interpretation | Suggestion, "kind" | "label">) =>
      reading.kind === "part" ? { text: full(reading.label), arabic: locale === "ar" } : readingLabel(reading, locale),
    [full, locale],
  );
}
