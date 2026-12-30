"use client";

import { ofName } from "@/lib/rijal/names";
import type { CSSProperties, ReactNode, RefObject } from "react";
import type { CityNote } from "@/lib/rijal/cities";
import type { HistoryEvent, Mark } from "@/lib/rijal/history";
import type { Leg, Met, Quote, Stop, StopDate } from "@/lib/rijal/journey";
import Emblem from "./Emblem";
import type { Words } from "./words";

/** What the sheet of words can hold. Each panel says one thing and shows where it comes from. */

export type Person = Met & { stop: number };
export interface Telling { lang: "ar" | "en"; words: Words; townName: (id: string) => string; colorOf: (place: string) => string }

/** The source's own words, with the book they stand in. */
export function Said({ quotes, words, large }: { quotes: Quote[]; words: Words; large?: boolean }) {
  return quotes.map((q) => {
    const from = words.from(q.entry);
    return <figure key={q.ar} className={large ? "jr-said jr-large" : "jr-said"}><blockquote lang="ar" dir="rtl">{q.ar}</blockquote>{from && <figcaption>{from}</figcaption>}</figure>;
  });
}

/** How the road was travelled, under which sky and with whom: only what the source says of that very road. */
function Way({ leg, words, shown = [] }: { leg: Leg; words: Words; /** Quotes already on the page. */ shown?: Quote[] }) {
  const { say } = words, large = Boolean(leg.how || leg.sky), told = [leg.words, leg.with].filter((q, i, all): q is Quote => Boolean(q) && ![...shown, ...all.slice(0, i)].some((other) => other?.ar === q!.ar));
  return (
    <>
      {large && <p className="jr-how"><small>{say("road.came")}</small> {[leg.how && say(`road.how.${leg.how}`), leg.sky && say(`road.sky.${leg.sky}`)].filter(Boolean).join(say("road.join"))}</p>}
      {told.length > 0 && (large || leg.with || !shown.length) && <Said quotes={told} words={words} large={large && !shown.length} />}
    </>
  );
}

/** Days on the road at 35 to 40 km a day. Ours, and said to be ours. Null where no caravan went that way. */
const daysOf = ({ km, guess, how }: Leg): [number, number] | null => (guess || how === "sea" || km <= 0 ? null : [Math.max(1, Math.round(km / 40)), Math.max(1, Math.round(km / 35))]);

function Days({ leg, words }: { leg: Leg; words: Words }) {
  const days = daysOf(leg);
  if (!days) return null;
  return <p className="jr-quiet">{leg.km < 25 ? words.say("road.short") : words.say("road.days", { from: days[0], to: days[1] })}</p>;
}

export function RoadPanel({ a, leg, to, km, passing, straight, meanwhile, onHurry }: {
  a: Telling; leg: Leg | null; to: Stop; km: RefObject<HTMLSpanElement | null>; passing: string | null;
  /** A jump to another part of the life, and no road of his. */
  straight: boolean; meanwhile: Mark | null; onHurry: () => void;
}) {
  const { say } = a.words;
  const hurry = <div className="jr-links"><button onClick={onHurry}>{say("road.hurry")}</button></div>;
  const aside = meanwhile && <p className="jr-event" key={meanwhile.id}><span>{say("year", { year: meanwhile.year })}</span>{meanwhile.label[a.lang]}</p>;
  if (straight) return <p className="jr-title" role="status">{say("road.jump", { place: a.townName(to.place) })}</p>;
  if (!leg || !leg.line.length) return <><p className="jr-title" role="status">{say("road.staying", { place: a.townName(to.place) })}</p>{aside}{hurry}</>;
  return (
    <>
      <p className="jr-title" role="status">{say("travelling", { place: a.townName(to.place) })}</p>
      <div className="jr-road">
        <p className="jr-big"><span ref={km}>0</span> <small>{leg.guess ? say("road.straight") : say("km", { km: "" }).trim()}</small></p>
        {/* The name stands on the map; here it is only spoken. */}
        <p className="jr-unseen" role="status">{passing && `${say("road.passing")} ${a.townName(passing)}`}</p>
      </div>
      <Way leg={leg} words={a.words} />
      {leg.guess ? <p className="jr-quiet">{say("road.guess")}</p> : <Days leg={leg} words={a.words} />}
      {aside}
      {hurry}
    </>
  );
}

export function StopPanel({ a, now, date, limit, region, model, met, onMeet, onRead, children }: {
  a: Telling; now: Stop; date: StopDate; limit?: Met; region: boolean; /** What is recorded of the town as it is drawn. */ model: CityNote | null; met: (id: string) => boolean; onMeet: (p: Met) => void; onRead: () => void; children: ReactNode;
}) {
  const { say } = a.words, text = a.words.text(now), color = a.colorOf(now.place), { leg } = now;
  return (
    <>
      <h1 className="jr-title">{a.words.title(now)}</h1>
      {text ? <p className="jr-text">{text}</p> : <Said quotes={now.quotes} words={a.words} large />}
      {leg && (leg.how || leg.sky || leg.with) && <Way leg={leg} words={a.words} shown={text ? [] : now.quotes} />}
      {now.people.length > 0 && (
        <section aria-label={say("met")}>
          <h2 className="jr-sub">{say("met")}</h2>
          <ul className="jr-people">
            {now.people.map((p) => (
              <li key={p.id}><button className={met(p.id) ? "jr-person jr-met" : "jr-person"} onClick={() => onMeet(p)}>
                {met(p.id) ? <Emblem id={p.id} color={color} size={40} /> : <i aria-hidden>?</i>}<span>{p[a.lang]}</span><small>{say(met(p.id) ? "metAlready" : "meet")}</small>
              </button></li>
            ))}
          </ul>
        </section>
      )}
      <details className="jr-source" onToggle={(e) => { if (e.currentTarget.open) onRead(); }}>
        <summary>{say(text ? "words" : "notes")}</summary>
        {text && <><Said quotes={now.quotes} words={a.words} />{!now.title && <p>{say("person.unreviewed")}</p>}</>}
        {!text && <p>{say("sourceOnly")}</p>}
        {date.kind !== "year" && <p>{say("inOrder")}</p>}
        {date.kind === "by" && limit && <p>{say(limit.diedBy ? "byWhyRange" : "byWhy", { name: ofName(limit[a.lang]), year: date.year, died: limit.died ?? date.year })}</p>}
        {region && <p>{say("regionNote")}</p>}
        {leg && leg.line.length > 0 && <p>{say(leg.guess ? "road.guess" : "roadNote")}</p>}
        {leg && <Days leg={leg} words={a.words} />}
        {model && (
          <>
            <h3 className="jr-sub">{say("model")}</h3>
            <p>{model[a.lang]}</p>
            {model.sources.length > 0 && <p>{say("modelFrom")} {model.sources.map((s, i) => <span key={s.name}>{i ? (a.lang === "ar" ? "، " : ", ") : ""}<bdi>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{a.lang === "ar" ? s.ar : s.name}</a> : a.lang === "ar" ? s.ar : s.name}</bdi></span>)}</p>}
          </>
        )}
      </details>
      {children}
    </>
  );
}

export function PersonPanel({ a, person, place, fresh, count, threads, children }: { a: Telling; person: Person; place: string; fresh: boolean; count: string; threads: boolean; children: ReactNode }) {
  const { say } = a.words, color = a.colorOf(place), about = person.about[a.lang];
  return (
    <>
      <div className={fresh ? "jr-card jr-fresh" : "jr-card"} style={{ "--jr-area": color } as CSSProperties}>
        <Emblem id={person.id} color={color} size={84} />
        <div>
          {fresh && <p className="jr-new" role="status">{count}</p>}
          <h1 className="jr-title">{person[a.lang]}</h1>
          <p className="jr-kicker">{say(`person.${person.relation}`)}{person.died !== null && <span>{say("person.died", { year: person.died })}</span>}</p>
        </div>
      </div>
      <Said quotes={[person.quote]} words={a.words} />
      {!person.placeStated && <p className="jr-quiet">{say("person.notStated")}</p>}
      {about && <><p className="jr-text">{about}</p><p className="jr-quiet">{say("person.unreviewed")}</p></>}
      {threads && <p className="jr-quiet jr-green">{say("person.threads")}</p>}
      {children}
    </>
  );
}

/** Something of the age: what it was, who says so, and where he stood in his own life. */
export function MarkPanel({ a, mark, event, age, there, children }: { a: Telling; mark: Mark; event?: HistoryEvent; age: number | null; /** What the source records of him in that very year. */ there: string | null; children: ReactNode }) {
  const { say } = a.words, person = mark.kind === "born" || mark.kind === "died";
  const span = mark.to && mark.to !== mark.year ? say("mark.years", { from: mark.year, to: mark.to }) : say("year", { year: mark.year });
  const own = there && age ? say("mark.ageAt", { age, title: there }) : there ? say("mark.at", { title: there }) : age ? say("mark.age", { age }) : null;
  return (
    <>
      <p className="jr-kicker"><span className="jr-year">{span}</span><span>{say("mark.kicker")}</span></p>
      <h1 className="jr-title">{mark.label[a.lang]}</h1>
      {person && mark.person && <div className="jr-card"><Emblem id={mark.person} color="#8a7460" size={64} /><p className="jr-quiet">{say(mark.met ? "mark.met" : "mark.age_of")}</p></div>}
      {event && <p className="jr-text">{event.note[a.lang]}</p>}
      {event?.disputed && <p className="jr-quiet">{event.disputed[a.lang]}</p>}
      {own && <p className="jr-event">{own}</p>}
      {event && <p className="jr-quiet">{say("mark.source")} <bdi>{event.source.url ? <a href={event.source.url} target="_blank" rel="noreferrer">{event.source.name}, {event.source.ref}</a> : `${event.source.name}, ${event.source.ref}`}</bdi></p>}
      {children}
    </>
  );
}

export function AboutPanel({ words: { say }, invented, children }: { words: Words; invented: boolean; children: ReactNode }) {
  return (
    <>
      <h1 className="jr-title">{say("about.open")}</h1>
      <p className="jr-text">{say(invented ? "about.invented" : "about.draft")}</p>
      <p className="jr-text">{say("about.air")}</p>
      <p className="jr-text">{say("about.dates")}</p>
      <p className="jr-text">{say("about.events")}</p>
      <p className="jr-text">{say("about.towns")}</p>
      <p className="jr-text">{say("about.lives")}</p>
      <p className="jr-quiet">{say("about.credits")}</p>
      {children}
    </>
  );
}
