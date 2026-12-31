"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { prefixOf, usePartLabel } from "@/components/search/partLabel";
import { Count } from "@/components/search/results/Count";
import { groupOf, PART_GROUPS, valueOf, type PartGroup } from "@/lib/search/parts/codes";
import styles from "@/components/search/search.module.css";

/** Word classes the "part of speech" filter already lists, or another group covers. */
const LISTED_ELSEWHERE = new Set(["part.N", "part.V", "part.ADJ", "part.PRON", "part.DET"]);
const PRONOUN_ORDER = ["3MS", "3FS", "3D", "3MP", "3FP", "2MS", "2FS", "2D", "2MP", "2FP", "1S", "1P"];
const FORM_ORDER = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

interface PartPickerProps {
  /** Words per code: the whole Quran's, or what the current results hold. */
  counts: Readonly<Record<string, number>>;
  chosen: readonly string[];
  onChange: (codes: string[]) => void;
  /** Beside results: groups fold away, and what they do not hold is left out. */
  folded?: boolean;
}

export default function PartPicker({ counts, chosen, onChange, folded = false }: PartPickerProps) {
  const t = useTranslations("SearchPage.parts");
  const codes = [...new Set([...Object.keys(counts), ...chosen])].filter((code) => !LISTED_ELSEWHERE.has(code));

  const toggle = (code: string) => {
    const on = chosen.includes(code);
    // One use of a prefix at a time: a و cannot join and swear at once.
    const rest = chosen.filter((other) => other !== code && !(groupOf(code) === "pre" && groupOf(other) === "pre" && prefixOf(other) === prefixOf(code)));
    // Leaving a use goes back to the prefix itself.
    if (on) onChange(code === prefixOf(code) || groupOf(code) !== "pre" ? rest : [...rest, prefixOf(code)]);
    else onChange([...rest, code]);
  };

  return (
    <div className={folded ? styles.partGroupsFolded : styles.partGroups} data-testid="part-picker">
      {PART_GROUPS.map((group) => {
        const own = codes.filter((code) => groupOf(code) === group);
        const listed = sortCodes(group, group === "pre" ? own.filter((code) => prefixOf(code) === code || !own.includes(prefixOf(code))) : own, counts);
        const picked = chosen.filter((code) => groupOf(code) === group);
        if (!listed.length || (folded && listed.length < 2 && !picked.length)) return null;
        return (
          <Group key={group} title={t(`groups.${group}`)} folded={folded} startOpen={picked.length > 0} name={group}>
            <Chips codes={listed} counts={counts} pressed={(code) => chosen.includes(code) || (group === "pre" && picked.some((p) => prefixOf(p) === code))} onToggle={(code) => {
              const use = group === "pre" ? picked.find((p) => p !== code && prefixOf(p) === code) : undefined;
              if (use) onChange(chosen.filter((other) => other !== use));
              else toggle(code);
            }} />
            {group === "pre" ? [...new Set(picked.map(prefixOf))].map((prefix) => {
              const uses = own.filter((code) => code !== prefix && prefixOf(code) === prefix);
              return uses.length > 1 || uses.some((use) => chosen.includes(use)) ? (
                <Uses key={prefix} prefix={prefix} codes={sortCodes(group, uses, counts)} counts={counts} chosen={chosen} onToggle={toggle} />
              ) : null;
            }) : null}
          </Group>
        );
      })}
    </div>
  );
}

function sortCodes(group: PartGroup, codes: string[], counts: Readonly<Record<string, number>>): string[] {
  const order = group === "att" || group === "sep" || group === "subj" ? PRONOUN_ORDER : group === "form" ? FORM_ORDER : null;
  return [...codes].sort((a, b) => (order ? order.indexOf(valueOf(a)) - order.indexOf(valueOf(b)) : (counts[b] ?? 0) - (counts[a] ?? 0)));
}

function Group({ title, folded, startOpen, name, children }: { title: string; folded: boolean; startOpen: boolean; name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  if (!folded) {
    return (
      <fieldset className={styles.facet} data-testid={`parts-${name}`}>
        <legend>{title}</legend>
        {children}
      </fieldset>
    );
  }
  return (
    <div className={styles.partFold} data-testid={`parts-${name}`}>
      <button type="button" className={styles.partFoldHead} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? <div role="group" aria-label={title}>{children}</div> : null}
    </div>
  );
}

function Uses({ prefix, codes, counts, chosen, onToggle }: { prefix: string; codes: string[]; counts: Readonly<Record<string, number>>; chosen: readonly string[]; onToggle: (code: string) => void }) {
  const t = useTranslations("SearchPage.parts");
  const { label } = usePartLabel();
  const title = t("kinds", { sign: `\u2068${label(prefix).sign ?? ""}\u2069` });
  return (
    <div className={styles.partUses} role="group" aria-label={title}>
      <p className={styles.smallHead}>{title}</p>
      <Chips codes={codes} counts={counts} pressed={(code) => chosen.includes(code)} onToggle={onToggle} plain />
    </div>
  );
}

interface ChipsProps {
  codes: string[];
  counts: Readonly<Record<string, number>>;
  pressed: (code: string) => boolean;
  onToggle: (code: string) => void;
  /** Leave out the written form: the heading has it. */
  plain?: boolean;
}

function Chips({ codes, counts, pressed, onToggle, plain }: ChipsProps) {
  const { label, full } = usePartLabel();
  return (
    <div className={styles.chipRow}>
      {codes.map((code) => {
        const { sign, name } = label(code);
        return (
          <button key={code} type="button" className={styles.chip} aria-pressed={pressed(code)} title={full(code)} data-testid={`part-${code}`} onClick={() => onToggle(code)}>
            {sign && !plain ? <bdi className={styles.arabicLabel} lang="ar">{sign}</bdi> : null}
            <span className={sign && !plain ? styles.chipKind : undefined}>{name}</span>
            <Count n={counts[code] ?? 0} />
          </button>
        );
      })}
    </div>
  );
}
