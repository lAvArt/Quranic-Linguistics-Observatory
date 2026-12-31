"use client";

import { ofName } from "@/lib/rijal/names";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useTranslations } from "next-intl";
import { answerOf, choicesFor, nextRound, remembers, type Progress, type Question } from "@/lib/rijal/game";
import type { How, Journey } from "@/lib/rijal/journey";
import Emblem from "./Emblem";
import { Cast } from "./Reward";
import "./game.css";

type Lang = "ar" | "en";

/** The question as it is put, here and in the passport. It never holds its answer. */
export function useQuestionText(lang: Lang, journey: Journey, placeName: (id: string) => string) {
  const t = useTranslations("Game"), g = journey.female ? "f" : "m";
  return (q: Question): string => {
    switch (q.kind) {
      case "who": return t(`ask.${q.person.relation}`, { g, name: ofName(q.person[lang] || q.person.ar) });
      case "deed": return t(`ask.deed.${q.deed}`, { g, traveller: journey[lang] || journey.ar });
      case "when": case "how": return t(`ask.${q.kind}`, { g, place: placeName(q.place) });
      default: return t(`ask.${q.kind}`, { g });
    }
  };
}

export interface ChallengeHandle { /** A place touched on the map. Anything that is not one of the answers is let pass. */ touch: (place: string) => void }

/** A few questions about what was seen on the way. A wrong answer is a chance to read the source again. */
export default function Challenge({ lang, journey, progress, placeName, colorOf, arabicName, sourceOf, onMark, onRight, onGo, onClose, ref }: {
  lang: Lang; journey: Journey; progress: Progress;
  placeName: (id: string) => string;
  colorOf: (place: string) => string;
  /** The Arabic name of a place, whatever the page's language. Without it no words are asked about. */
  arabicName?: (id: string) => string;
  /** Book and volume of an entry. */
  sourceOf?: (entry: string) => string | null;
  /** After an answer, the true place; null when the next question comes. */
  onMark: (place: string | null, right?: boolean) => void;
  /** Keep it with `save((old) => remember(old, key))`. */
  onRight: (key: string) => void;
  onGo?: (stop: number) => void;
  onClose: () => void;
  ref?: Ref<ChallengeHandle>;
}) {
  const t = useTranslations("Game");
  const ask = useQuestionText(lang, journey, placeName);
  // A round is settled when it begins: a right answer must not change what comes next.
  const [round, setRound] = useState(() => nextRound(journey, progress, arabicName));
  const [given, setGiven] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  const head = useRef<HTMLHeadingElement>(null), onward = useRef<HTMLButtonElement>(null), first = useRef(true);

  const q = round.at(at), picked = given.at(at), answered = q !== undefined && picked !== undefined;
  const choices = q ? choicesFor(journey, progress, q) : [];

  const answer = (choice: string) => {
    if (!q || answered || !choices.includes(choice)) return;
    const right = choice === answerOf(q);
    setGiven([...given, choice]);
    onMark(q.place, right);
    if (right) onRight(q.key);
  };
  const byPlace = q !== undefined && q.kind !== "when" && q.kind !== "how";
  useImperativeHandle(ref, () => ({ touch: (place) => { if (byPlace) answer(place); } }));

  // What was pressed is gone, so the focus moves on to what came in its place.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    (answered ? onward.current : head.current)?.focus({ preventScroll: true });
  }, [at, answered, round]);

  const next = () => { onMark(null); setAt(at + 1); };

  const choiceText = (item: Question, choice: string) => (item.kind === "when" ? t("year", { year: choice }) : item.kind === "how" ? t(`way.${choice as How}`) : placeName(choice));
  const truth = (item: Question) => {
    switch (item.kind) {
      case "when": return t("round.year", { year: item.year });
      case "how": return t(`way.${item.how}`);
      case "order": return t("round.first", { first: placeName(item.places[0]), second: placeName(item.places[1]), from: item.years[0], to: item.years[1] });
      default: return t("round.place", { place: placeName(item.place) });
    }
  };

  const said = (item: Question) => item.quotes.map((quote, i) => {
    const from = sourceOf?.(quote.entry);
    return <figure key={i} className="jr-said"><blockquote lang="ar" dir="rtl">{quote.ar}</blockquote>{from && <figcaption>{from}</figcaption>}</figure>;
  });

  if (!round.length) return (
    <div className="jg-ask">
      <p className="jr-text">{t("round.none")}</p>
      <div className="jr-row"><button className="jr-main" onClick={onClose}>{t("round.close")}</button></div>
    </div>
  );

  if (!q) {
    const right = round.filter((item, i) => given[i] === answerOf(item)), wrong = round.filter((item) => !right.includes(item));
    const more = nextRound(journey, progress, arabicName).filter((item) => !remembers(progress, item.key) && !wrong.includes(item));
    return (
      <div className="jg-ask">
        <h1 className="jr-title" ref={head} tabIndex={-1}>{wrong.length ? t("round.some", { right: right.length, all: round.length }) : t("round.all")}</h1>
        {right.length > 0 && <section><h2 className="jg-sub">{t("round.kept")}</h2><ul className="jg-kept">{right.map((item) => <li key={item.key}><Cast kind="memory" size={40} /><p><small>{ask(item)}</small>{truth(item)}</p></li>)}</ul></section>}
        {wrong.length > 0 && (
          <section>
            <h2 className="jg-sub">{t("round.again")}</h2>
            <ul className="jg-kept">{wrong.map((item) => <li key={item.key}><p><small>{ask(item)}</small>{truth(item)}{onGo && <button className="jg-back" onClick={() => onGo(item.stop)}>{t("round.go", { place: placeName(journey.stops[item.stop].place) })}</button>}</p></li>)}</ul>
          </section>
        )}
        <div className="jr-row">
          <button className="jr-main" onClick={onClose}>{t("round.close")}</button>
          {more.length > 0 && <button className="jr-side" onClick={() => { setRound(more); setGiven([]); setAt(0); }}>{t("round.more")}</button>}
        </div>
      </div>
    );
  }

  const right = picked === answerOf(q);
  return (
    <div className="jg-ask" key={`${q.key}${at}`}>
      <div className="jr-asked">
        <span className={answered && right ? "jg-token jg-lit" : "jg-token"}>{q.kind === "who" ? <Emblem id={q.person.id} color={answered ? colorOf(q.place) : "#8fb0b8"} size={64} /> : <Cast kind="memory" size={64} />}</span>
        <div>
          <p className="jr-kicker">{t("round.at", { at: at + 1, of: round.length })}</p>
          <h1 className="jr-title" ref={head} tabIndex={-1}>{ask(q)}</h1>
        </div>
      </div>
      {q.kind === "words" && !answered && said(q)}
      <div role="status">{answered && <p className={right ? "jg-verdict jr-green" : "jg-verdict"}>{t(right ? "round.right" : "round.wrong", { answer: truth(q) })}</p>}</div>
      {answered ? (
        <>
          {said(q)}
          <div className="jr-row"><button className="jr-main" ref={onward} onClick={next}>{t(at + 1 < round.length ? "round.next" : "round.last")}</button></div>
        </>
      ) : (
        <>
          <p className="jr-quiet">{t(byPlace ? "round.touch" : "round.choose")}</p>
          <ul className={choices.length > 3 ? "jg-choices jg-many" : "jg-choices"}>
            {choices.map((c) => <li key={c}><button onClick={() => answer(c)}>{byPlace && <i className="jr-dot" style={{ background: colorOf(c) }} aria-hidden />}{choiceText(q, c)}</button></li>)}
          </ul>
        </>
      )}
    </div>
  );
}
