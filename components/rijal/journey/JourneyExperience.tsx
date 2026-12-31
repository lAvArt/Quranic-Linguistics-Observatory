"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ofName } from "@/lib/rijal/names";
import { nextRound, picture, remember, remembers, yearOf, type Hint } from "@/lib/rijal/game";
import { loadCities, noteOf, type CityFile } from "@/lib/rijal/cities";
import { loadEvents, loadRealms, marksFor, type HistoryEvent, type Mark, type Realm } from "@/lib/rijal/history";
import { ASSUMED_LIFE, datedAbout, dateOf, lastYear, sceneYears, type Both, type Journey, type Met, type Remembered, type StopDate, type Traveller, type World } from "@/lib/rijal/journey";
import { standing } from "@/lib/rijal/founded";
import { provinceOf } from "@/lib/rijal/provinces";
import Challenge, { type ChallengeHandle } from "./Challenge";
import Chooser from "./Chooser";
import Dive from "./Dive";
import { journeyFile, MissingFile, readTrail, saveTrail, type Before } from "./files";
import { BACK, INFO, MINUS, PLUS, REALMS, RISE, STAND, WHOLE } from "./icons";
import { AboutPanel, MarkPanel, PersonPanel, RoadPanel, StopPanel, type Person, type Telling } from "./Panels";
import Passport from "./Passport";
import PersonBar from "./PersonBar";
import Rim from "./Rim";
import PictureMark from "./PictureMark";
import { moveProgress, useProgress } from "./progress";
import Reward from "./Reward";
import type { JourneyScene } from "./scene";
import Slip from "./Slip";
import Ring from "./Ring";
import Route from "./Route";
import Timeline from "./Timeline";
import { useScene, type Heard } from "./useScene";
import { useWords, type Books } from "./words";
import "./journey.css";

type Panel =
  | { kind: "intro" }
  | { kind: "stop" }
  | { kind: "person"; person: Person; fresh: boolean }
  | { kind: "mark"; mark: Mark }
  | { kind: "about"; from: "intro" | "stop" }
  | { kind: "challenge" };

interface Props {
  /** Carries the letters of the page. */
  className: string;
  lang: "ar" | "en";
  person: string;
  /** The address asked for someone who has no journey. */
  missing: boolean;
  invented: boolean;
  books: Books;
  /** The stop to open at: the way back to a journey that was left. */
  at: number | null;
  choosing: boolean;
}

/** After these many stops the page offers to test the memory. */
const OFFER_EVERY = 4;
/** Names over the land besides those of the journey. */
const TOWNS = 70;
/** Map pixels: about the size of a town as it is drawn. */
const NEAR = 22;

const REALMS_NAMED = 5;

/** The names of the realms of a year, by how far their nearest edge is from a place. */
function nearestRealms(lands: Realm[], year: number, [x, y]: [number, number]): Both[] {
  const far = new Map<string, { name: Both; away: number }>();
  for (const { name, from, to, rings } of lands) {
    if (year < from || year > to) continue;
    let inside = false, away = Infinity;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      away = Math.min(away, Math.hypot(ax - x, ay - y));
    }
    far.set(name.en, { name, away: Math.min(inside ? 0 : away, far.get(name.en)?.away ?? Infinity) });
  }
  return [...far.values()].sort((a, b) => a.away - b.away).map((r) => r.name);
}

interface Name { key: string; place: string; rank: number; text: string; look: string; far?: boolean; rise?: number; turn?: number; person?: Person; row?: string }

/** About a hundred names, apart from the page so that a passing year does not build them again. */
const Names = memo(function Names({ labels, onPick }: { labels: Name[]; onPick: (label: Name) => void }) {
  return labels.map((l) => l.person || l.row
    ? <button key={l.key} data-key={l.key} className={`jr-label ${l.look}`} tabIndex={-1} onClick={() => onPick(l)}>{l.text}</button>
    : <span key={l.key} data-key={l.key} className={`jr-label ${l.look}`} aria-hidden>{l.text}</span>);
});

/** Another person is another journey: nothing of the last one stays but the way back. */
export default function JourneyExperience(props: Props) {
  return <Life key={props.person} {...props} />;
}

function Life({ className, lang, person: who, missing, invented, books, at: opened, choosing: asked }: Props) {
  const t = useTranslations("Journey");
  const router = useRouter();
  const [data, setData] = useState<{ journey: Journey; world: World } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { progress, save, reset, all, lives, reward, done } = useProgress(who, data?.journey);
  const [panel, setPanel] = useState<Panel>({ kind: "intro" });
  const [choosing, setChoosing] = useState(asked);
  const [looking, setLooking] = useState(false);
  const [events, setEvents] = useState<HistoryEvent[] | null>(null);
  const [cities, setCities] = useState<CityFile | null>(null);
  const [lands, setLands] = useState<Realm[] | null>(null);
  /** The colour of each realm on the land, by its English name. */
  const [tints, setTints] = useState<Map<string, string> | null>(null);
  const [rich, setRich] = useState(false);
  const [realms, setRealms] = useState(false);
  const [people, setPeople] = useState<Traveller[]>([]);
  const [stop, setStop] = useState(0);
  const [road, setRoad] = useState<{ to: number } | null>(null);
  const [passing, setPassing] = useState<string | null>(null);
  const [erasing, setErasing] = useState(false);
  const [offered, setOffered] = useState<number[]>([]);
  const [year, setYear] = useState<number | null>(null);
  const [trail, setTrail] = useState<Before[]>([]);
  const [diving, setDiving] = useState<{ place: string; year: number; people: Remembered[] | null; shown: string[]; open: string | null } | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const lead = useRef<SVGSVGElement>(null);
  const asking = useRef<ChallengeHandle>(null);
  const kmText = useRef<HTMLSpanElement>(null);
  /** The town is seen as a real place, from the air or from the ground. */
  const [real, setReal] = useState<"air" | "ground" | null>(null);
  const heard = useRef<Heard>({ year: setYear, passing: setPassing, real: setReal, travel: (km) => { if (kmText.current) kmText.current.textContent = km.toLocaleString("en"); }, town: () => {} });
  const onReady = useRef<(scene: JourneyScene) => void>(() => {});
  const picked = useRef<(label: Name) => void>(() => {});
  const onPick = useCallback((label: Name) => picked.current(label), []);
  const { scene, drawn, fit } = useScene({ data, lang, canvas, names, lead, sheet, first: panel.kind === "intro", heard, onReady });

  useEffect(() => {
    let gone = false;
    Promise.all([journeyFile<Journey>(who), journeyFile<World>("world")]).then(
      ([file, world]) => {
        if (gone) return;
        // An old address: the same person under a new id.
        if (file.id !== who) {
          moveProgress(who, file.id);
          return router.replace(`/${lang}/rijal/journey?who=${encodeURIComponent(file.id)}${opened === null ? "" : `&at=${opened}`}`);
        }
        // A birth and a death have the years of the life, whichever line of the record gives them.
        const journey = { ...file, stops: file.stops.map((s) => ({ ...s, year: yearOf(file, s) })) };
        setTrail(readTrail().filter((b) => b.id !== who));
        if (opened !== null && opened < journey.stops.length) { setStop(opened); setPanel({ kind: "stop" }); }
        setYear(sceneYears(journey.stops, journey.born, journey.died)[opened ?? 0] ?? journey.died);
        setData({ journey, world });
      },
      () => { if (!gone) setFailed(true); },
    );
    return () => { gone = true; };
  }, [who, opened, attempt, router, lang]);

  // The age around the life comes after the life itself.
  const settled = Boolean(data) && drawn !== "waiting";
  useEffect(() => {
    if (!settled) return;
    let gone = false;
    journeyFile<Traveller[]>("people").then((all) => { if (!gone) setPeople(all); }, () => {});
    loadCities().then((file) => { if (!gone) setCities(file); }, (error) => console.warn("[journey]", error));
    loadEvents().then((all) => { if (!gone) setEvents(all); }, (error) => console.warn("[journey]", error));
    return () => { gone = true; };
  }, [settled]);
  // The pictures of plaster and paper come last of all, and not over a slow line.
  useEffect(() => {
    if (drawn !== "yes" || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData || navigator.hardwareConcurrency < 4) return;
    const timer = setTimeout(() => setRich(true), 1200);
    return () => clearTimeout(timer);
  }, [drawn]);
  // The lands are a large file and their colours come with the 3D library, so both wait until they are asked for.
  useEffect(() => {
    scene.current?.showRealms(realms);
    if (!realms || lands) return;
    let gone = false;
    Promise.all([loadRealms(), import("./atmosphere")]).then(([all, { realmColors }]) => {
      if (gone) return;
      scene.current?.setRealms(all);
      setTints(realmColors(all));
      setLands(all);
    }, (error) => { console.warn("[journey]", error); if (!gone) setRealms(false); });
    return () => { gone = true; };
  }, [realms, lands, scene]);
  const marks = useMemo(() => (data && events ? marksFor(data.journey, events, people, data.world.places) : []), [data, events, people]);

  const everyone = useMemo<Person[]>(() => data?.journey.stops.flatMap((s, i) => s.people.map((p) => ({ ...p, stop: i }))) ?? [], [data]);
  const places = useMemo(() => new Map(data?.world.places.map((p) => [p.id, p])), [data]);
  const colorOf = useCallback((id: string) => provinceOf(places.get(id)?.province).color, [places]);
  const townName = useCallback((id: string) => places.get(id)?.[lang] ?? id, [places, lang]);
  const arabicName = useCallback((id: string) => places.get(id)?.ar ?? id, [places]);
  const words = useWords(lang, Boolean(data?.journey.female), townName, books);
  const { say } = words;
  const years = useMemo(() => (data ? sceneYears(data.journey.stops, data.journey.born, data.journey.died) : []), [data]);
  /** Whether "about" may be said of the year at each stop. */
  const sure = useMemo(() => data?.journey.stops.map((_, i, all) => datedAbout(all, data.journey.born, i)) ?? [], [data]);
  const whole = useMemo(() => (data ? picture(data.journey, progress) : null), [data, progress]);
  /** The first and the last year in which someone is recorded in a town: before and after, its name is left out. */
  const inhabited = useMemo(() => {
    const out = new Map<number, [number, number]>(), lights = data?.world.lights ?? [];
    for (let i = 0; i < lights.length; i += 3) {
      const old = out.get(lights[i]), from = lights[i + 1] || lights[i + 2] - ASSUMED_LIFE, to = lights[i + 2];
      if (!old) out.set(lights[i], [from, to]); else { old[0] = Math.min(old[0], from); old[1] = Math.max(old[1], to); }
    }
    return out;
  }, [data]);
  const decade = Math.round((year ?? 0) / 10) * 10;
  const metHere = useMemo(() => new Set(progress.met), [progress.met]);
  const meets = useMemo(() => new Set(everyone.map((p) => p.id)), [everyone]);

  const labels = useMemo(() => {
    if (!data) return [];
    const { stops } = data.journey;
    const own = new Set(stops.map((s) => s.place));
    const here = stops[stop].place;
    const list: Name[] = [];
    if (diving) {
      const rows = new Map(diving.people?.map((p) => [p[0], p]));
      for (const id of diving.shown) { const row = rows.get(id); if (row) list.push({ key: `d:${id}`, place: diving.place, rank: 0, text: (lang === "en" && row[2]) || row[1], look: metHere.has(id) ? "person met" : "person", row: id }); }
    }
    if (panel.kind === "person") for (const id of panel.person.towns) if (id !== here) list.push({ key: `t:${id}`, place: id, rank: 0, text: townName(id), look: "thread" });
    if (panel.kind !== "intro" && panel.kind !== "challenge" && !road && !diving) {
      stops[stop].people.forEach((p, i, all) => list.push({ key: `p:${p.id}`, place: here, rank: 0, text: p[lang], look: metHere.has(p.id) ? "person met" : "person", rise: 0.3 + i * 0.36, turn: 0.7 + (i / all.length) * Math.PI * 2, person: { ...p, stop } }));
    }
    // The known towns on this road stand on the land itself, and light up as he comes through.
    if (road?.to === stop + 1) for (const [, id] of stops[road.to].leg?.via ?? []) list.push({ key: `v:${id}`, place: id, rank: 1, text: townName(id), look: id === passing ? "via now" : "via" });
    // While the memory is tested nothing on the land may point at an answer.
    const asked = panel.kind === "challenge";
    if (!asked) list.push({ key: `h:${here}`, place: here, rank: 2, text: townName(here), look: "here", far: true });
    for (const id of own) if (id !== here || asked) list.push({ key: `s:${id}`, place: id, rank: 2, text: townName(id), look: "stop" });
    const spot = data.world.places.find((p) => p.id === here)?.at;
    // A small town's name would lie on the houses of the one he is in.
    const under = (at: [number, number]) => spot !== undefined && Math.hypot(at[0] - spot[0], at[1] - spot[1]) < NEAR;
    const lived = (i: number) => { const span = inhabited.get(i); return !span || (span[0] <= decade + 5 && span[1] >= decade - 5); };
    for (const p of data.world.places.filter((x, i) => !x.region && !own.has(x.id) && !under(x.at) && lived(i) && standing(x.id, decade + 5)).sort((a, b) => b.people - a.people).slice(0, TOWNS)) list.push({ key: `c:${p.id}`, place: p.id, rank: 3, text: p[lang], look: "town" });
    const seen = new Set<string>(), of = (l: (typeof list)[number]) => l.place + (l.person?.id ?? l.row ?? "");
    return list.filter((l) => !seen.has(of(l)) && seen.add(of(l)));
  }, [data, lang, panel, metHere, road, passing, stop, townName, diving, inhabited, decade]);
  useEffect(() => { scene.current?.setLabels(labels); }, [labels, drawn, scene]);

  useEffect(() => { if (panel.kind !== "challenge") scene.current?.recall(false); }, [panel.kind, scene]);

  // The words that held the focus are gone after each step; the keyboard goes on from the new ones.
  useEffect(() => { if (document.activeElement === document.body && !choosing) body.current?.focus({ preventScroll: true }); }, [panel, stop, road, diving?.place, choosing]);

  const onShown = useCallback((ids: string[]) => setDiving((d) => {
    if (!d) return d;
    scene.current?.pins(ids.map((id) => ({ id, seed: id })));
    return { ...d, shown: ids };
  }), [scene]);

  const journey = data?.journey, stops = journey?.stops ?? [];
  const underWay = panel.kind !== "intro" && !(panel.kind === "about" && panel.from === "intro");
  const openAbout = () => { setDiving(null); setPanel({ kind: "about", from: underWay ? "stop" : "intro" }); };

  const land = (to: number) => {
    setRoad(null); setPassing(null); setStop(to); setPanel({ kind: "stop" });
    if (!scene.current) setYear(years[to]);
    // Where only the source speaks, its words are open already.
    save((old) => ({ ...old, reached: Math.max(old.reached, to), read: words.text(stops[to]) || old.read.includes(to) ? old.read : [...old.read, to] }));
  };
  const travel = (to: number) => {
    const byRoad = to === stop + 1 && underWay;
    setDiving(null);
    if (!scene.current) return land(to);
    scene.current.mark(null);
    scene.current.showEvent(null);
    setPanel({ kind: "stop" });
    setPassing(null);
    setRoad({ to });
    scene.current.goTo(to, byRoad, () => land(to));
  };
  const home = () => {
    scene.current?.mark(null);
    scene.current?.showEvent(null);
    setPanel({ kind: "stop" });
    scene.current?.goTo(stop, false, () => {});
  };

  const meet = (person: Person) => {
    const fresh = !metHere.has(person.id), show = () => scene.current?.link({ from: stops[person.stop].place, to: person.towns });
    setDiving(null);
    setPanel({ kind: "person", person, fresh });
    if (fresh) save((old) => ({ ...old, met: [...old.met, person.id] }));
    if (person.stop === stop) return show();
    setStop(person.stop);
    scene.current?.goTo(person.stop, false, show);
  };

  const dive = (place: string) => {
    const at = data!.world.places.findIndex((p) => p.id === place), from = year ?? journey!.died;
    setPanel({ kind: "stop" });
    setDiving({ place, year: from, people: null, shown: [], open: null });
    scene.current?.link(null);
    scene.current?.showEvent(null);
    scene.current?.dive(place, []);
    if (stops.some((s, i) => s.place === place && i <= progress.reached)) save((old) => (old.dived.includes(place) ? old : { ...old, dived: [...old.dived, place] }));
    const fill = (people: Remembered[]) => setDiving((d) => (d?.place === place ? { ...d, people } : d));
    journeyFile<Remembered[]>(`at-${at}`).then(fill, (error) => { if (!(error instanceof MissingFile)) console.warn("[journey]", error); fill([]); });
  };
  const surface = () => {
    const away = diving?.place !== stops[stop].place;
    setDiving(null);
    scene.current?.surface(() => { if (away) scene.current?.goTo(stop, false, () => {}); });
    setYear(years[stop]);
  };

  const leaveTown = useRef(surface);
  useEffect(() => { leaveTown.current = surface; });
  const inTown = Boolean(diving);
  useEffect(() => {
    if (!inTown) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) leaveTown.current(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [inTown]);

  /** Opens another life, and keeps the way back to this one. */
  const openLife = (id: string) => {
    if (id === who) { setChoosing(false); return; }
    const rest = trail.filter((b) => b.id !== id);
    if (underWay && journey) {
      rest.push({ id: who, stop, ar: journey.ar, en: journey.en });
      window.history.replaceState(null, "", `?who=${encodeURIComponent(who)}&at=${stop}`);
    }
    saveTrail(rest);
    setChoosing(false);
    router.push(`/${lang}/rijal/journey?who=${encodeURIComponent(id)}`);
  };
  const before = trail.at(-1) ?? null;
  const goBack = () => {
    if (!before) return;
    saveTrail(trail.slice(0, -1));
    router.push(`/${lang}/rijal/journey?who=${encodeURIComponent(before.id)}&at=${before.stop}`);
  };

  const openMark = (mark: Mark) => {
    const person = mark.met && everyone.find((p) => p.id === mark.person && metHere.has(p.id));
    if (person) return meet(person);
    setDiving(null);
    setPanel({ kind: "mark", mark });
    scene.current?.showEvent(mark.at ?? null);
  };

  const test = () => {
    setOffered((old) => [...old, stop]);
    setDiving(null);
    setPanel({ kind: "challenge" });
    scene.current?.recall(true);
    scene.current?.link(null);
    scene.current?.mark(null);
    scene.current?.showWorld();
  };

  const follow = (hint: Hint) => {
    if (hint.kind === "memory") return test();
    if (hint.kind === "time" && hint.place === stops[stop].place && underWay) return dive(hint.place);
    if (hint.stop !== stop || !underWay) return travel(hint.stop);
    home();
  };

  // What stands at the side and below changes with what is shown.
  useLayoutEffect(fit, [fit, drawn, panel.kind, diving, road, stop]);

  useLayoutEffect(() => {
    picked.current = (l) => { if (l.person) meet(l.person); else setDiving((d) => d && { ...d, open: l.row! }); };
    heard.current.town = (id) => {
      if (panel.kind === "challenge") asking.current?.touch(id);
      else if (!road && underWay && diving?.place !== id) dive(id);
    };
    // Someone may have set out, or come back to a stop, before the land was drawn.
    onReady.current = (ready) => {
      if (lands) ready.setRealms(lands);
      ready.showRealms(realms);
      if (underWay) ready.goTo(stop, false, () => {});
    };
  });

  if (failed) return (
    <main className={`jr jr-plain ${className}`}><p>{t("failed")}</p><button className="jr-main" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{t("retry")}</button></main>
  );
  if (!data || !journey || !whole) return <main className={`jr jr-plain ${className}`} aria-busy><p role="status">{t("loading")}</p></main>;

  const now = stops[stop], recorded = yearOf(journey, now);
  const date: StopDate = recorded !== null ? { kind: "year", year: recorded } : dateOf(now, journey.died);
  const total = stops.reduce((sum, s) => sum + (s.leg?.km ?? 0), 0);
  const telling: Telling = { lang, words, townName, colorOf };
  const color = colorOf(stops[0].place);
  const next = stops[stop + 1];
  const offer = (stop + 1) % OFFER_EVERY === 0 && !offered.includes(stop) && nextRound(journey, progress, arabicName).some((q) => !remembers(progress, q.key));

  // An age is only given where both years are recorded; a latest year gives a highest age.
  const age = road || diving || journey.born === null || date.kind === "none" || date.year <= journey.born ? null : say(date.kind === "year" ? "age.at" : "age.by", { age: date.year - journey.born });
  // Where nothing dates a stop, the years of the whole life stand here instead.
  const yearText = !underWay || year === null || (!road && !diving && date.kind === "none") ? null : diving || (!road && date.kind === "year") ? say("year", { year: diving ? year : recorded! }) : !road && date.kind === "by" ? say("by", { year: date.year }) : !road || (sure[stop] && sure[road.to]) ? say("about_year", { year }) : null;
  const doing = !underWay ? words.title(stops[0]) : road ? say("bar.road", { place: townName(stops[road.to].place) }) : words.title(now);

  // What everyone should know of the years that go by on this road.
  const meanwhile = road && year !== null && sure[stop] && sure[road.to] ? marks.filter((m) => m.weight === 3 && m.kind !== "born" && m.kind !== "died" && m.year > years[stop] && m.year <= year).at(-1) ?? null : null;
  // The realm he stands in first, then the nearest: the far ends of the world would only fill the key.
  const spot = places.get(now.place)?.at ?? [0, 0];
  const realmsNow = realms && lands && year !== null ? nearestRealms(lands, year, spot).slice(0, REALMS_NAMED) : [];

  /** What is done next stands on the plate of the dial, always in the same place. */
  const onward = road || panel.kind !== "stop" ? null : next ? (
    <button className="jr-main" onClick={() => travel(stop + 1)}>
      {next.place === now.place ? <span>{say("nextSame", { place: townName(next.place) })}</span> : <><span>{say("next", { place: townName(next.place) })}</span><small>{say("km", { km: (next.leg?.km ?? 0).toLocaleString("en") })}</small></>}
    </button>
  ) : (
    <>
      {drawn === "yes" && <button className="jr-main" onClick={() => scene.current?.showWorld()}>{say("seeAll")}</button>}
      <button className={drawn === "yes" ? "jr-side" : "jr-main"} onClick={() => setChoosing(true)}>{say("intro.change")}</button>
    </>
  );

  const face = () => {
    if (road) return <RoadPanel a={telling} leg={road.to === stop + 1 ? stops[road.to].leg : null} to={stops[road.to]} km={kmText} passing={passing} straight={road.to !== stop + 1} meanwhile={meanwhile} onHurry={() => scene.current?.hurry()} />;
    switch (panel.kind) {
      case "intro": return (
        <>
          <p className="jr-kicker">{say("intro.kicker")}</p>
          <h1 className={journey[lang].length > 24 ? "jr-name jr-name-long" : "jr-name"}>{journey[lang].split(" ").map((part, i) => <Fragment key={i}>{i > 0 && " "}<span>{part}</span></Fragment>)}</h1>
          {journey.about[lang] && <><p className="jr-text">{journey.about[lang]}</p><p className="jr-quiet">{say("person.unreviewed")}</p></>}
          <p className="jr-quiet">{say("intro.facts", { stops: stops.length, km: total.toLocaleString("en"), life: words.life(journey.born, journey.died) })}</p>
          {drawn === "waiting" ? <p className="jr-quiet" role="status">{say("intro.drawing")}</p> : drawn === "yes" && <p className="jr-quiet jr-lit">{say("intro.lights")}</p>}
          <div className="jr-row">
            <button className="jr-main" onClick={() => travel(Math.min(stops.length - 1, Math.max(0, progress.reached)))}>
              {progress.reached > 0 ? say("intro.resume", { place: townName(stops[Math.min(stops.length - 1, progress.reached)].place) }) : say("intro.start")}
            </button>
            {progress.reached > 0 && <button className="jr-side" onBlur={() => setErasing(false)} onClick={() => { if (!erasing) return setErasing(true); setErasing(false); reset(); travel(0); }}>{say(erasing ? "intro.sure" : "intro.again")}</button>}
          </div>
          <div className="jr-links">
            <button onClick={() => setChoosing(true)}>{say("intro.change")}</button>
            <a href={`/${lang}/rijal/chapter`}>{say("intro.chapter")}</a>
            {before && <button onClick={goBack}>{say("bar.back", { name: ofName(before[lang]) })}</button>}
          </div>
        </>
      );
      case "stop": return (
        <StopPanel
          key={stop} a={telling} now={now} date={date} limit={date.kind === "by" ? now.people.find((p) => p.placeStated && lastYear(p) === date.year) : undefined} region={Boolean(places.get(now.place)?.region)} model={cities && noteOf(cities, now.place, years[stop])}
          met={(id) => metHere.has(id)} onMeet={(p: Met) => meet({ ...p, stop })} onRead={() => save((old) => (old.read.includes(stop) ? old : { ...old, read: [...old.read, stop] }))}
        >
          {offer && <div className="jr-offer"><span>{say("challenge.offer")}</span><button className="jr-side" onClick={test}>{say("challenge.start")}</button></div>}
          {!next && <p className="jr-text">{say("end")}</p>}
        </StopPanel>
      );
      case "person": {
        const { person } = panel, place = stops[person.stop].place;
        return (
          <PersonPanel a={telling} person={person} place={place} fresh={panel.fresh} count={say("person.new", { count: progress.met.length, all: everyone.length })} threads={drawn === "yes" && person.towns.some((id) => id !== place)}>
            <div className="jr-row">
              <button className="jr-main" onClick={home}>{say("person.close", { place: townName(now.place) })}</button>
              <a className="jr-side" href={`/${lang}/rijal?n=${encodeURIComponent(person.id)}`}>{say("person.more")}</a>
            </div>
          </PersonPanel>
        );
      }
      case "mark": {
        const { mark } = panel, then = stops.find((s) => yearOf(journey, s) === mark.year), inLife = journey.born !== null && mark.year > journey.born && mark.year <= journey.died;
        return (
          <MarkPanel a={telling} mark={mark} event={events?.find((e) => e.id === mark.id)} age={inLife ? mark.year - journey.born! : null} there={then ? words.title(then) : null}>
            <div className="jr-row">
              <button className="jr-main" onClick={home}>{say("mark.close", { place: townName(now.place) })}</button>
              {mark.person && mark.person !== who && people.some((p) => p[0] === mark.person) && <button className="jr-side" onClick={() => openLife(mark.person!)}>{say("mark.travel")}</button>}
            </div>
          </MarkPanel>
        );
      }
      case "about": return (
        <AboutPanel words={words} invented={invented}>
          <div className="jr-row"><button className="jr-main" onClick={() => setPanel({ kind: panel.from })}>{say("about.close")}</button></div>
        </AboutPanel>
      );
      case "challenge": return (
        <Challenge
          ref={asking} lang={lang} journey={journey} progress={progress} placeName={townName} colorOf={colorOf} arabicName={arabicName} sourceOf={words.from}
          onMark={(place, right) => scene.current?.mark(place, right)} onRight={(key) => save((old) => remember(old, key))} onGo={(to) => (to === stop ? home() : travel(to))} onClose={home}
        />
      );
    }
  };

  const other = lang === "ar" ? "en" : "ar";
  const switchTo = `/${other}/rijal/journey?who=${encodeURIComponent(who)}${underWay ? `&at=${stop}` : ""}`;

  return (
    <main className={`jr ${className}${underWay ? "" : " jr-before"}${rich ? " jr-rich" : ""}`} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="jr-stage" data-real={diving && real ? real : undefined} aria-hidden={drawn !== "yes"}>
        <canvas ref={canvas} tabIndex={-1} />
        <div className="jr-names" ref={names}>
          {drawn === "yes" && <Names labels={labels} onPick={onPick} />}
        </div>
        {drawn === "yes" && panel.kind === "stop" && !road && !diving && <svg className="jr-lead" ref={lead} aria-hidden><path /><circle r="3.5" /></svg>}
      </div>

      <div className={underWay ? "jr-gate jr-gate-open" : "jr-gate"} aria-hidden>
        <Ring />
        {journey.born !== null && <Rim key={who} from={journey.born} to={journey.died} lives={[{ from: journey.born, to: journey.died, color }]} marks={[journey.born, journey.died]} dots={stops.flatMap((s) => { const y = yearOf(journey, s); return y !== null && y >= journey.born! && y <= journey.died ? [y] : []; })} rtl={lang === "ar"} />}
      </div>

      <header className="jr-top">
        <a className="jr-icon jr-back" href={`/${lang}/rijal`} aria-label={say("back")}>{BACK}</a>
        {underWay && (
          <PersonBar
            lang={lang} journey={journey} words={words} color={color} year={yearText} age={age} doing={doing} stop={say("bar.stop", { at: (road?.to ?? stop) + 1, of: stops.length })}
            people={say("bar.people", { met: progress.met.length, all: everyone.length })} next={whole.next} nextPlace={whole.next ? townName(whole.next.place) : ""}
            mark={<PictureMark share={whole.share} parts={whole.parts} size={40} />} before={before} busy={Boolean(road)} onGo={follow} onPicture={() => setLooking(true)} onChange={() => setChoosing(true)} onBack={goBack}
          >
            <button className="jr-narrow" disabled={Boolean(road)} onClick={openAbout}>{say("bar.about")}</button>
            <a className="jr-narrow" href={switchTo} hrefLang={other} lang={other}>{say("switch")}</a>
          </PersonBar>
        )}
        <nav className={underWay ? "jr-wide" : undefined}>
          <a className="jr-icon jr-lang" href={switchTo} hrefLang={other} lang={other} aria-label={say("switch")} title={say("switch")}>{other === "ar" ? "ع" : "En"}</a>
          <button className="jr-icon" onClick={openAbout} disabled={Boolean(road)} aria-label={say("about.open")}>{INFO}</button>
        </nav>
      </header>

      {drawn === "yes" && underWay && !road && (
        <div className="jr-zoom">
          <button className="jr-icon" onClick={() => scene.current?.zoom(0.6)} aria-label={say("zoomIn")}>{PLUS}</button>
          <button className="jr-icon" onClick={() => scene.current?.zoom(1.65)} aria-label={say("zoomOut")}>{MINUS}</button>
          {!diving && <button className="jr-icon" onClick={() => scene.current?.showWorld()} aria-label={say("whole")}>{WHOLE}</button>}
          {!diving && <button className="jr-icon" aria-pressed={realms} onClick={() => setRealms((on) => !on)} aria-label={say("realms.show")}>{REALMS}</button>}
        </div>
      )}

      {diving && real && drawn === "yes" && (
        <button className="jr-side jr-stand" onClick={() => scene.current?.look(real === "air" ? "ground" : "air")}>{real === "air" ? STAND : RISE}{say(real === "air" ? "real.down" : "real.up")}</button>
      )}

      {realms && lands && !diving && underWay && panel.kind !== "challenge" && year !== null && (
        <div className="jr-realms">
          <b>{say("realms.title", { year })}</b>
          {realmsNow.length ? <ul>{realmsNow.map((name) => <li key={name.en}><i className="jr-dot" style={{ background: tints?.get(name.en) }} aria-hidden />{name[lang]}</li>)}</ul> : <p>{say("realms.none")}</p>}
          <p>{say("realms.note")}</p>
        </div>
      )}

      <section className={`jr-sheet${underWay ? "" : " jr-sheet-first"}${(panel.kind === "stop" || panel.kind === "mark" || road) && !diving ? " jr-ruled" : ""}${road ? " jr-moving" : ""}${drawn === "no" ? " jr-flat" : ""}`} ref={sheet}>
        {(panel.kind === "stop" || panel.kind === "mark" || road) && !diving && (
          <Timeline
            lang={lang} journey={journey} stop={stop} reached={Math.max(progress.reached, stop)} year={year} placeName={townName} title={(i) => words.title(stops[i])}
            busy={Boolean(road)} vague={road !== null && !(sure[stop] && sure[road.to])} onStop={travel} onDive={() => dive(now.place)} marks={marks} onMark={openMark}
          >{onward}</Timeline>
        )}
        {diving ? (
          <Dive
            key={diving.place} lang={lang} place={diving.place} placeName={townName(diving.place)} people={diving.people} year={diving.year} born={journey.born} died={journey.died} travellerId={who} met={metHere} meets={meets} open={diving.open} unsure={!sure[stop] && diving.place === now.place}
            onYear={(y) => { setYear(y); scene.current?.setYear(y); }} onShown={onShown} onTravel={openLife} onClose={surface} marks={marks} onMark={openMark}
          />
        ) : (
          <div className={`jr-body ${road ? "jr-open" : panel.kind === "stop" ? "jr-open jr-at" : panel.kind === "intro" ? "jr-first" : "jr-leaf"}`} key={road ? "road" : panel.kind + stop} ref={body} tabIndex={-1}>
            {drawn === "no" && !road && <p className="jr-quiet">{say("noScene")}</p>}
            {face()}
            {(panel.kind === "stop" || road) && (
              <Route journey={journey} places={places} stop={stop} reached={Math.max(progress.reached, stop)} label={say("route")} note={say("bar.stop", { at: stop + 1, of: stops.length })} name={(i) => townName(stops[i].place)} onStop={travel} />
            )}
            {panel.kind === "stop" && !road && (
              <dl className="jr-facts">
              {age && <div><dd>{date.kind !== "none" && journey.born !== null ? date.year - journey.born : ""}</dd><dt>{say(date.kind === "by" ? "facts.ageBy" : "facts.age")}</dt></div>}
              {now.leg !== null && now.leg.km > 0 && <div><dd>{now.leg.km.toLocaleString("en")}</dd><dt>{say(now.leg.guess ? "facts.kmStraight" : "facts.km", { place: townName(stops[stop - 1].place) })}</dt></div>}
              {everyone.length > 0 && <div><dd>{progress.met.length}</dd><dt>{say("facts.met", { all: everyone.length })}</dt></div>}
            </dl>
            )}
          </div>
        )}
      </section>

      <Reward reward={road || looking || choosing || panel.kind === "challenge" ? null : reward} lang={lang} placeName={townName} onDone={done} />

      {looking && (
        <Slip label={say("bar.picture")} className="jr-slip-picture" onClose={() => setLooking(false)}>
          <Passport
            lang={lang} journey={journey} progress={progress} placeName={townName} colorOf={colorOf} all={all()} lives={lives()} people={people}
            onGo={(to) => { setLooking(false); if (to !== stop) travel(to); else home(); }} onPerson={(p) => { setLooking(false); meet(p); }} onChallenge={() => { setLooking(false); test(); }}
            onTravel={(id) => { setLooking(false); openLife(id); }} onClose={() => setLooking(false)}
          />
        </Slip>
      )}
      {choosing && (
        <Chooser
          lang={lang} words={words} world={data.world} present={who} begun={new Map(Object.entries(all()).map(([id, p]) => [id, p.reached]))}
          note={missing ? say("unknown") : undefined} onTravel={openLife} onClose={() => setChoosing(false)}
        />
      )}
    </main>
  );
}
