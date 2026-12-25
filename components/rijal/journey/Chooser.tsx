"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { Traveller, World } from "@/lib/rijal/journey";
import { provinceOf } from "@/lib/rijal/provinces";
import Emblem from "./Emblem";
import { journeyFile } from "./files";
import { CLOSE, SEARCH } from "./icons";
import Slip from "./Slip";
import { finder, keyOf } from "./search";
import type { Words } from "./words";

const FIRST = 40, MORE = 80;

export default function Chooser({ lang, words, world, present, begun, note, onTravel, onClose }: {
  lang: "ar" | "en";
  words: Words;
  world: World;
  /** The life that is open now. */
  present: string;
  /** The furthest stop of every journey begun, by person. */
  begun: Map<string, number>;
  note?: string;
  /** On the threshold, before anyone has set out. */
  onTravel: (id: string) => void;
  onClose: () => void;
}) {
  const { say, life } = words;
  const [people, setPeople] = useState<Traveller[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [century, setCentury] = useState("");
  const [town, setTown] = useState("");
  const [shown, setShown] = useState(FIRST);
  const asked = useDeferredValue(query);

  useEffect(() => {
    let gone = false;
    journeyFile<Traveller[]>("people").then((all) => { if (!gone) setPeople(all); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);

  const keys = useMemo(() => new Map(people?.map((p) => [p[0], keyOf(p)])), [people]);
  const centuryOf = (p: Traveller) => Math.ceil(p[4] / 100);
  const centuries = useMemo(() => [...new Set(people?.map(centuryOf))].sort((a, b) => a - b), [people]);
  const towns = useMemo(() => {
    const count = new Map<number, number>();
    for (const p of people ?? []) count.set(p[8], (count.get(p[8]) ?? 0) + 1);
    return [...count].filter(([at]) => world.places[at]).sort((a, b) => b[1] - a[1]);
  }, [people, world]);

  const found = useMemo(() => {
    const fits = finder(asked);
    return (people ?? []).filter((p) => (!century || centuryOf(p) === Number(century)) && (!town || p[8] === Number(town)) && fits(keys.get(p[0])!));
  }, [people, keys, asked, century, town]);
  const narrowed = Boolean(asked.trim() || century || town);
  const mine = narrowed ? [] : found.filter((p) => begun.has(p[0]));
  const rest = narrowed ? found : found.filter((p) => !begun.has(p[0]));
  const change = (set: (value: string) => void) => (value: string) => { set(value); setShown(FIRST); };
  const clear = () => { setQuery(""); setCentury(""); setTown(""); setShown(FIRST); };

  const row = (p: Traveller) => {
    const [id, ar, en, born, died, stops, km, , from] = p, place = world.places[from], at = begun.get(id);
    return (
      <li key={id}>
        <button className="jr-pick" aria-current={id === present || undefined} onClick={() => onTravel(id)}>
          <Emblem id={id} color={provinceOf(place?.province).color} size={44} />
          <span><b>{lang === "ar" ? ar : en || ar}</b><small>{life(born || null, died)}{place && <> · {say("chooser.from", { place: place[lang] })}</>}</small></span>
          <small className="jr-far">{at !== undefined && <em>{say("chooser.begunAt", { at: at + 1 })}</em>}<span>{say("chooser.stops", { stops })}</span><span>{say("km", { km: km.toLocaleString("en") })}</span></small>
        </button>
      </li>
    );
  };

  return (
    <Slip label={say("chooser.title")} onClose={onClose}>
      <div className="jr-choose">
        <header>
          <div className="jr-choose-top"><h1 className="jr-title">{say("chooser.title")}</h1><button className="jr-icon" onClick={onClose} aria-label={say("chooser.close")}>{CLOSE}</button></div>
          {note && <p className="jr-text" role="status">{note}</p>}
          <label className="jr-search">{SEARCH}<input type="search" value={query} onChange={(e) => change(setQuery)(e.target.value)} placeholder={say("chooser.search")} aria-label={say("chooser.search")} autoComplete="off" spellCheck={false} enterKeyHint="search" /></label>
          <div className="jr-filters">
            <label><span>{say("chooser.century")}</span><select value={century} onChange={(e) => change(setCentury)(e.target.value)}><option value="">{say("chooser.any")}</option>{centuries.map((n) => <option key={n} value={n}>{say("chooser.nth", { n })}</option>)}</select></label>
            <label><span>{say("chooser.town")}</span><select value={town} onChange={(e) => change(setTown)(e.target.value)}><option value="">{say("chooser.any")}</option>{towns.map(([at, count]) => <option key={at} value={at}>{world.places[at][lang]} ({count})</option>)}</select></label>
          </div>
        </header>
        <div className="jr-choices">
          {!people && <p className="jr-quiet" role="status">{say(failed ? "chooser.failed" : "loading")}</p>}
          {mine.length > 0 && <><h2 className="jr-sub">{say("chooser.begun")}</h2><ul>{mine.map(row)}</ul></>}
          {people && (
            <>
              <h2 className="jr-sub" role="status">{narrowed ? say("chooser.found", { count: found.length }) : say("chooser.everyone")}</h2>
              {rest.length > 0 && <ul>{rest.slice(0, shown).map(row)}</ul>}
              {narrowed && !found.length && <p className="jr-text">{say("chooser.none")}</p>}
              <div className="jr-row-plain">
                {rest.length > shown && <button className="jr-side" onClick={() => setShown((n) => n + MORE)}>{say("chooser.more")}</button>}
                {narrowed && <button className="jr-side" onClick={clear}>{say("chooser.clear")}</button>}
              </div>
            </>
          )}
        </div>
      </div>
    </Slip>
  );
}
