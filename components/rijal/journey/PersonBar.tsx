"use client";

import { ofName } from "@/lib/rijal/names";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Hint } from "@/lib/rijal/game";
import type { Journey } from "@/lib/rijal/journey";
import Emblem from "./Emblem";
import { DOWN } from "./icons";
import type { Before } from "./files";
import type { Words } from "./words";

/** Whose life this is, always in sight. It opens in place for the rest. */
export default function PersonBar({ lang, journey, words, color, year, age, doing, stop, people, next, nextPlace, mark, before, busy, onGo, onPicture, onChange, onBack, children }: {
  lang: "ar" | "en";
  journey: Journey;
  words: Words;
  color: string;
  /** The year shown now, already in words. */
  year: string | null;
  age: string | null;
  doing: string;
  stop: string | null;
  people: string;
  next: Hint | null;
  nextPlace: string;
  /** The small mark of the whole picture. */
  mark: ReactNode;
  before: Before | null;
  busy: boolean;
  onGo: (hint: Hint) => void;
  onPicture: () => void;
  onChange: () => void;
  onBack: () => void;
  children?: ReactNode;
}) {
  const { say, life } = words;
  const game = useTranslations("Game");
  const [open, setOpen] = useState(false);
  /** Whether the bar had no room for the whole name when it was opened. */
  const [cut, setCut] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  const then = (act: () => void) => () => { setOpen(false); act(); };
  const name = journey[lang];

  return (
    <div className={open ? "jr-who jr-who-open" : "jr-who"} ref={root}>
      <div className="jr-who-line">
        <button ref={toggle} className="jr-who-name" aria-expanded={open} aria-controls="jr-who-more" onClick={(e) => { const word = e.currentTarget.querySelector("b > span"); if (!open) setCut(Boolean(word && word.scrollWidth > word.clientWidth)); setOpen(!open); }}>
          <Emblem id={journey.id} color={color} size={44} />
          <span>
            <b><span>{name}</span><i aria-hidden>{DOWN}</i></b>
            <small>{year ? <><em>{year}</em>{age && <em>{age}</em>}</> : life(journey.born, journey.died)}</small>
          </span>
        </button>
        {mark && <button className="jr-who-mark" onClick={then(onPicture)} disabled={busy} aria-label={say("bar.picture")}>{mark}</button>}
      </div>
      {open && (
        <div className="jr-who-more" id="jr-who-more">
          {cut && <p className="jr-who-doing" aria-hidden>{name}</p>}
          <p className="jr-kicker"><span>{life(journey.born, journey.died)}</span>{stop && <span>{stop}</span>}<span>{people}</span></p>
          <p className="jr-who-doing">{doing}</p>
          {journey.about[lang] && <><p className="jr-text">{journey.about[lang]}</p><p className="jr-quiet">{say("person.unreviewed")}</p></>}
          {next && !busy && (
            <button className="jr-who-next" onClick={then(() => onGo(next))}><small>{say("bar.next")}</small><b>{game(`hint.${next.kind}`, { place: nextPlace, count: next.count })}</b></button>
          )}
          <div className="jr-who-acts">
            {before && <button onClick={then(onBack)}>{say("bar.back", { name: ofName(before[lang]) })}</button>}
            <button onClick={then(onChange)}>{say("bar.change")}</button>
            {mark && <button onClick={then(onPicture)} disabled={busy}>{say("bar.picture")}</button>}
            <a href={`/${lang}/rijal?n=${encodeURIComponent(journey.id)}`}>{say("bar.record")}</a>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
