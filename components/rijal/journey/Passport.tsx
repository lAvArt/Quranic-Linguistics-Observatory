"use client";

import { ofName, toName } from "@/lib/rijal/names";
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { across, earned, everyoneIn, lifeOf, nextRound, picture, type Life, type Part, type Progress } from "@/lib/rijal/game";
import type { Journey, Met, Traveller } from "@/lib/rijal/journey";
import { useQuestionText } from "./Challenge";
import Emblem from "./Emblem";
import { PictureMark, Plate } from "./PictureMark";
import { Cast, useRewardText } from "./Reward";
import "./game.css";

type Lang = "ar" | "en";

const GO = <svg className="jg-go" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

/** The player's record: what is known of this life, what is missing, and what nobody can know. */
export default function Passport({ lang, journey, progress, placeName, colorOf, all = {}, lives = [], people = [], onGo, onPerson, onChallenge, onTravel, onClose }: {
  lang: Lang; journey: Journey; progress: Progress;
  placeName: (id: string) => string;
  colorOf: (place: string) => string;
  /** From useProgress: every save, and the notes of the lives begun. */
  all?: Record<string, Progress>; lives?: Life[];
  /** people.json, to name lives begun before they left a note. */
  people?: Traveller[];
  onGo: (stop: number) => void;
  onPerson: (person: Met & { stop: number }) => void;
  onChallenge: () => void;
  onTravel?: (id: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Game");
  const { text, names } = useRewardText(lang, placeName);
  const { stops } = journey, name = journey[lang].replace(/-/g, "\u2011"), g = journey.female ? "f" : "m";
  const { parts, share, next, silent } = useMemo(() => picture(journey, progress), [journey, progress]);
  const everyone = useMemo(() => everyoneIn(journey), [journey]);
  const met = new Set(progress.met), placed = new Set(progress.placed);
  const ask = useQuestionText(lang, journey, placeName), ready = nextRound(journey, progress).length > 0;

  const shelf = useMemo(() => {
    const notes = [...lives.filter((l) => l.id !== journey.id), ...(progress.reached >= 0 ? [lifeOf(journey, progress)] : [])];
    const known = new Set(notes.map((l) => l.id));
    // A save from before the notes: only its road can be told.
    const older = people.filter((p) => all[p[0]] && !known.has(p[0])).map(([id, ar, en, born, died, count]): Life => {
      const have = Math.min(all[id].reached + 1, count);
      return { id, ar, en, born: born || null, died, whole: have === count, share: 0, parts: [{ key: "places", have, all: count }], first: "", places: [], met: [] };
    });
    return { notes, shown: [...notes, ...older].sort((a, b) => a.died - b.died) };
  }, [lives, journey, progress, people, all]);
  const kept = [...earned(journey, progress), ...across(shelf.notes)].reverse();

  const level = share === 0 ? "blank" : share < 0.34 ? "begun" : share < 0.7 ? "half" : share < 1 ? "near" : "whole";
  const levelText = t(`level.${level}`, { name: ofName(name) });
  const list = (items: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(items);

  const seen = silent.filter((s) => s.seen);
  const undated = [...new Set(seen.flatMap((s) => (s.kind === "year" ? [placeName(s.place)] : [])))];

  const lines = (part: Part) => {
    const row = (key: string, words: string, act: () => void) => <li key={key}><button onClick={act}><span>{words}</span>{GO}</button></li>;
    return (
      <ul className="jg-open">
        {part.key !== "places" && part.key !== "memory" && part.open.map((o) => row(o.place!, t(`open.${part.key as "people" | "words" | "times"}`, { count: o.count, place: placeName(o.place!) }), () => onGo(o.stop)))}
        {part.key === "memory" && part.open.map((o) => row(o.question!.key, ask(o.question!), onChallenge))}
        {part.key === "places" && part.have < part.all ? row("next", t("open.road", { place: placeName(stops[part.have].place) }), () => onGo(part.have)) : part.ahead > 0 && <li><span className="jg-later">{t("open.ahead", { count: part.ahead })}</span></li>}
      </ul>
    );
  };

  return (
    <div className="jg">
      <header className="jg-head">
        <Plate journey={journey} progress={progress} parts={parts} silent={silent} share={share} next={next?.stop ?? null} color={colorOf(stops[0]?.place ?? "")} rtl={lang === "ar"} label={t("plate", { stops: stops.length, level: levelText })} />
        <h1 className="jr-title">{t("title", { name: ofName(name) })}</h1>
        <p className="jg-level">{levelText}</p>
      </header>

      <section>
        <h2 className="jg-sub">{t("missing.title")}</h2>
        {next
          ? <button className="jg-hint" onClick={() => (next.kind === "memory" ? onChallenge() : onGo(next.stop))}><span>{t(`hint.${next.kind}`, { place: placeName(next.place), count: next.count })}</span>{GO}</button>
          : <p className="jg-hint">{t("missing.none")}</p>}
        <ul className="jg-key" aria-hidden>
          {(["carved", "blank", ...(silent.length ? ["silent" as const] : [])] as const).map((k) => <li key={k} className={`jg-key-${k}`}>{t(`key.${k}`)}</li>)}
        </ul>
        <div className="jg-parts">
          {parts.map((part) => {
            const top = <><i className={`jg-bar jg-${part.key}`} aria-hidden><b style={{ inlineSize: `${(part.have / part.all) * 100}%` }} /></i><span>{t(`part.${part.key}`)}</span><small>{part.have === part.all ? t("complete") : t("of", { have: part.have, all: part.all })}</small></>;
            return part.have === part.all ? <p key={part.key} className="jg-part jg-done">{top}</p> : <details key={part.key}><summary className="jg-part">{top}</summary>{lines(part)}</details>;
          })}
        </div>
        {ready && next?.kind !== "memory" && <button className="jg-hint" onClick={onChallenge}><span>{t("test")}</span>{GO}</button>}
      </section>

      {silent.length > 0 && (
        <section className="jg-silent">
          <h2>{t("silent.title")}</h2>
          <p>{t("silent.text")}</p>
          <ul>
            {seen.some((s) => s.kind === "birth") && <li>{t("silent.birth", { g })}</li>}
            {undated.length > 0 && <li>{t("silent.years", { g, places: list(undated) })}</li>}
            {seen.map((s) => s.kind === "place" && <li key={s.person.id}>{t("silent.place", { g, name: toName(s.person[lang]) })}</li>)}
            {seen.map((s) => s.kind === "gap" && (
              <li key={s.from} className="jg-gap">
                <span className="jg-span" aria-hidden><b>{s.from}</b><i style={{ flexGrow: Math.min(1, (s.to - s.from) / 60) }} /><b>{s.to}</b></span>
                <span>{t("silent.gap", { years: s.to - s.from })}{s.loose > 0 && <> {t("silent.loose", { count: s.loose })}</>}</span>
              </li>
            ))}
            {seen.length === 0 && <li>{t("silent.none")}</li>}
          </ul>
          {seen.length > 0 && seen.length < silent.length && <p>{t("silent.ahead", { count: silent.length - seen.length })}</p>}
        </section>
      )}

      <section>
        <h2 className="jg-sub">{t("kept.title")}</h2>
        {kept.length > 0
          ? <ul className="jg-kept">{kept.map((r) => <li key={r.id}><Cast kind={r.kind} size={44} /><p>{r.kind === "town" ? <>{placeName(r.place)}<small>{t("kept.town", { names: names(r.people) })}</small></> : text(r)}</p></li>)}</ul>
          : <p className="jr-quiet">{t("kept.none")}</p>}
      </section>

      {everyone.length > 0 && (
        <section>
          <h2 className="jg-sub">{t("people.title")}</h2>
          <ul className="jg-album">
            {everyone.map((p) => (
              <li key={p.id}>
                {met.has(p.id)
                  ? <button onClick={() => onPerson(p)}><Emblem id={p.id} color={colorOf(stops[p.stop].place)} size={56} /><b>{p[lang]}</b><small>{p.placeStated ? placeName(stops[p.stop].place) : ""}</small>{placed.has(p.id) && <small className="jg-known">{t("people.remembered")}</small>}</button>
                  : <span><i aria-hidden /><small>{t("people.unknown")}</small></span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shelf.shown.length > 0 && (
        <section>
          <h2 className="jg-sub">{t("shelf.title")}</h2>
          <ul className="jg-shelf">
            {shelf.shown.map((l) => {
              const here = l.id === journey.id, road = l.parts.find((p) => p.key === "places");
              const inside = <><PictureMark share={l.share} parts={l.parts} size={68} id={l.id} color={colorOf(l.first)} /><b>{l[lang] || l.ar}</b><small>{t("shelf.died", { year: l.died })}</small><small className={here ? "jg-here" : ""}>{here ? t("shelf.here") : l.share === 1 ? t("shelf.whole") : road && t("shelf.road", { have: road.have, all: road.all })}</small></>;
              return <li key={l.id}>{here || !onTravel ? <span aria-current={here || undefined}>{inside}</span> : <button onClick={() => onTravel(l.id)}>{inside}</button>}</li>;
            })}
          </ul>
        </section>
      )}

      <div className="jr-row"><button className="jr-side" onClick={onClose}>{t("close")}</button></div>
    </div>
  );
}
