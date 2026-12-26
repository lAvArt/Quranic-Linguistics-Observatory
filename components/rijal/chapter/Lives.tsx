"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { overlap, type Life } from "@/lib/rijal/chapter";

/** Two or more lives on one ruler, the eldest at the bottom. The years they share are lit; the years between them are bare. */
export default function Lives({ lang, lives, pair, among = lives }: { lang: "ar" | "en"; lives: Life[]; /** Everyone who may come onto this ruler: it does not move when they do. */ among?: Life[]; /** Whose years to compare. */ pair?: [younger: Life, older: Life] }) {
  const t = useTranslations("Chapter");
  // Where no birth is given the line comes out of the paper, forty years before the death.
  const from = (l: Life) => l.born ?? l.died - 40;
  const low = Math.min(...among.map(from)) - 6, high = Math.max(...among.map((l) => l.died)) + 6, at = (year: number) => ((year - low) / (high - low)) * 100;
  const span = (start: number, end: number): CSSProperties => ({ insetInlineStart: `${at(start)}%`, inlineSize: `${at(end) - at(start)}%` });
  const years = pair ? overlap(...pair) : 0;
  const tick = high - low > 170 ? 50 : 25, ticks = Array.from({ length: Math.floor(high / tick) - Math.ceil(low / tick) + 1 }, (_, i) => (Math.ceil(low / tick) + i) * tick);
  return (
    <div className="ch-lives" role="img" aria-label={[...lives.map((l) => `${l[lang]}: ${l.born === null ? t("died", { died: l.died }) : t("life", { born: l.born, died: l.died })}`), ...(pair ? [t.markup(years > 0 ? "together" : "apart", { years: Math.abs(years), n: (c) => c })] : [])].join("، ")}>
      {pair && <div className={years > 0 ? "ch-shared" : "ch-shared ch-bare"} style={years > 0 ? span(Math.max(...pair.map((l) => l.born ?? -Infinity)), Math.min(...pair.map((l) => l.died))) : span(pair[1].died, pair[0].born!)}><b>{t.rich(years > 0 ? "together" : "apart", { years: Math.abs(years), n: (c) => <em>{c}</em> })}</b></div>}
      {lives.map((l) => (
        <div className="ch-life" key={l.id}>
          <i className={l.born === null ? "ch-line ch-open" : "ch-line"} style={span(from(l), l.died)} />
          {/* The name is kept inside the ruler, whichever end its life is at. */}
          <span style={at((from(l) + l.died) / 2) > 50 ? { insetInlineEnd: `${100 - at(l.died)}%` } : { insetInlineStart: `${at(from(l))}%` }}><b>{l[lang]}</b> <small dir="ltr">{l.born ?? "?"}–{l.died}</small></span>
        </div>
      ))}
      <div className="ch-ruler">{ticks.map((year) => <span key={year} style={{ insetInlineStart: `${at(year)}%` }}>{year}</span>)}</div>
    </div>
  );
}
