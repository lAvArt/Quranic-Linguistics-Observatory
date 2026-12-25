"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { chapter, CHAIN, knownOf, landOf, LINKS, OPENING, toCase, type Case, type Choice, type Known, type Quoted } from "@/lib/rijal/chapter";
import type { Both, World } from "@/lib/rijal/journey";
import { provinceOf } from "@/lib/rijal/provinces";
import Emblem from "../journey/Emblem";
import { journeyFile } from "../journey/files";
import { BACK } from "../journey/icons";
import type { JourneyScene } from "../journey/scene";
import { useScene, type Heard } from "../journey/useScene";
import Lives from "./Lives";
import "../journey/journey.css";
import "../journey/game.css";
import "./chapter.css";

type Lang = "ar" | "en";
const SAVE = "rijal-chapter:bukhari";
const { people, stops, links, last } = chapter;
/** A name as it stands in a line of large letters: "al-" is not parted from what follows. */
const joined = (name: string) => name.replaceAll("-", "-\u2060");

function Said({ lang, quotes }: { lang: Lang; quotes: Quoted[] }) {
  return quotes.map((q) => (
    <figure key={q.ar} className="jr-said">
      <blockquote lang="ar" dir="rtl">{q.ar}</blockquote>
      {lang === "en" && <p className="ch-gloss">{q.en}</p>}
      <figcaption>{q.from[lang]}</figcaption>
    </figure>
  ));
}

/** What is known of a meeting. What the books leave out stays an empty line. */
function Facts({ lang, known }: { lang: Lang; known: Known[] }) {
  const t = useTranslations("Chapter");
  return <dl className="ch-known">{known.map(({ what, text }) => <div key={what} className={text ? undefined : "ch-silent"}><dt>{t(what)}</dt><dd>{text?.[lang] ?? t("silent")}</dd></div>)}</dl>;
}

export default function ChapterExperience({ className, lang }: { className: string; lang: Lang }) {
  const t = useTranslations("Chapter");
  const [now, setNow] = useState<Case>(OPENING);
  /** Where the case was left, until it is taken up again. */
  const [saved, setSaved] = useState<Case | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [asked, setAsked] = useState<string[]>([]);
  const [erasing, setErasing] = useState(false);
  const [dared, setDared] = useState<"no" | "copied" | "manual">("no");
  const [land, setLand] = useState<ReturnType<typeof landOf>>(null);
  const [flat, setFlat] = useState(false);

  const canvas = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null), lead = useRef<SVGSVGElement>(null), sheet = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null);
  const heard = useRef<Heard>({ year: () => {}, travel: () => {}, town: () => {} });
  const onReady = useRef<(scene: JourneyScene) => void>(() => {});
  const { at, phase } = now, before = at < 0;
  const { scene, drawn } = useScene({ data: land, lang, canvas, names, lead, sheet, first: before, heard, onReady });

  useEffect(() => {
    let gone = false;
    try { const old = toCase(JSON.parse(localStorage.getItem(SAVE) ?? "null")); if (old.begun) queueMicrotask(() => { if (!gone) setSaved(old); }); } catch { /* A private window: the case is simply not remembered. */ }
    journeyFile<World>("world").then((world) => { if (gone) return; const found = landOf(world); if (found) setLand(found); else setFlat(true); }, () => { if (!gone) setFlat(true); });
    return () => { gone = true; };
  }, []);

  const places = useMemo(() => new Map(land?.world.places.map((p) => [p.id, p])), [land]);
  const placeOf = [...links.map((l) => l.stop), last.stop, last.sealAt, last.stop];
  const colorOf = (key: string) => { const i = CHAIN.indexOf(key); return i < 0 ? "#6f8f97" : provinceOf(places.get(stops[placeOf[i]].place)?.province).color; };
  const nameOf = (key: string) => people[key][lang];

  const known = knownOf(now), whole = at >= LINKS;
  /** Shows the land for a moment of the case. */
  const show = (to: Case, onto: JourneyScene | null = scene.current) => {
    if (!onto || to.at < 0) return;
    const link = links[to.at] ?? (to.at === LINKS - 1 ? last : null);
    const thread = [...links.slice(0, link ? to.at : undefined).map((l) => stops[l.stop].place), stops[link?.stop ?? last.stop].place];
    if (!link) return onto.chain([...thread, stops[last.sealAt].place], true);
    if (to.phase !== "sealed") return onto.goTo(link.stop, false, () => {});
    // Where the source names the town and the year, one is taken to that very year.
    if ("known" in link && link.known.some((k) => k.what === "where" && k.text)) return onto.goTo(link.sealAt, false, () => {});
    onto.chain([...thread, stops[link.sealAt].place]);
  };
  const go = (to: Case) => {
    setPicked([]); setNow(to); setSaved(null);
    try { localStorage.setItem(SAVE, JSON.stringify(to)); } catch { /* As above. */ }
    // Between the question and its proof one stays where one is.
    if (!(to.at === at && (to.phase === "proof" || to.phase === "passage"))) show(to);
  };
  useLayoutEffect(() => { onReady.current = (ready) => show(now, ready); });

  const spot = before ? null : phase === "sealed" ? (links[at] ?? last).sealAt : (links[at] ?? last).stop;
  useEffect(() => {
    if (!land || drawn !== "yes") return;
    const here = spot === null || whole ? null : stops[spot].place, seen = new Set(stops.map((s) => s.place));
    const big = land.world.places.filter((p) => !p.region && !seen.has(p.id)).sort((a, b) => b.people - a.people).slice(0, 36);
    scene.current?.setLabels([...seen].sort((a, b) => Number(b === here) - Number(a === here)).map((id) => ({ key: id, place: id, rank: 1, far: true })).concat(big.map((p) => ({ key: p.id, place: p.id, rank: 3, far: false }))));
  }, [land, drawn, scene, spot, whole]);
  const labels = useMemo(() => {
    if (!land) return [];
    const seen = new Set(stops.map((s) => s.place));
    return [...land.world.places.filter((p) => seen.has(p.id)), ...land.world.places.filter((p) => !p.region && !seen.has(p.id)).sort((a, b) => b.people - a.people).slice(0, 36)].map((p) => ({ id: p.id, text: p[lang], own: seen.has(p.id) }));
  }, [land, lang]);

  // Each step brings new words: the keyboard and the reader go on from their heading.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    body.current?.scrollTo(0, 0);
    body.current?.focus({ preventScroll: true });
  }, [at, phase]);
  // An answer stands under the question, and on a small screen it would be out of sight.
  const answer = useRef<HTMLDivElement>(null);
  const said = picked.length + asked.length;
  useEffect(() => { if (said) answer.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [said]);

  const pick = (id: string) => setPicked((old) => [...old.filter((x) => x !== id), id]);
  const latest = picked.at(-1);

  const dare = async () => {
    const url = `${location.origin}/${lang}/rijal/chapter`, text = t("dareText");
    if (navigator.share) { try { await navigator.share({ text, url }); } catch { /* Closed without sending. */ } return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setDared("copied"); } catch { setDared("manual"); }
  };

  /** Statements to choose from, each answered in its own place. */
  const choices = (items: (Choice & { text: Both; more?: ReactNode })[], right: string) => {
    const done = items.some((i) => i.right && picked.includes(i.id));
    return (
      <ul className="ch-choices">
        {items.map((item) => {
          // One answer is open at a time, and any of them can be read again.
          const open = latest === item.id;
          return (
            <li key={item.id} className={picked.includes(item.id) ? (item.right ? "ch-right" : "ch-wrong") : done ? "ch-past" : undefined}>
              <button onClick={() => pick(item.id)} aria-expanded={open}>{item.text[lang]}</button>
              {open && (
                <div className="ch-answer" ref={answer} role="status">
                  {item.more}
                  <p className={item.right ? "ch-verdict jr-green" : "ch-verdict"}>{t(item.right ? right : right === "strong" ? "weak" : "notQuite")}</p>
                  <p className="jr-text">{item.why[lang]}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  };
  const row = (label: string, act: () => void) => <div className="jr-row"><button className="jr-main" onClick={act}>{label}</button></div>;
  const kicker = <p className="jr-kicker">{t("link", { at: at + 1, of: LINKS })}</p>;

  const opening = () => (
    <>
      <p className="jr-kicker">{t("kicker")}</p>
      <h1 className="jr-name jr-name-long">{t("title")}</h1>
      <p className="jr-text">{t("intro")}</p>
      <p className="jr-text">{t("task")}</p>
      {!flat && drawn === "waiting" && <p className="jr-quiet" role="status">{t("drawing")}</p>}
      <div className="jr-row">
        <button className="jr-main" onClick={() => go(saved ?? { at: 0, phase: "who", begun: true })}>{t(saved ? "resume" : "start")}</button>
        {saved && <button className="jr-side" onBlur={() => setErasing(false)} onClick={() => { if (!erasing) return setErasing(true); setErasing(false); setAsked([]); go({ at: 0, phase: "who", begun: true }); }}>{t(erasing ? "sure" : "again")}</button>}
      </div>
      <p className="jr-quiet">{t("note")}</p>
    </>
  );

  const linkFace = () => {
    const link = links[at], younger = people[link.younger], older = people[link.older], names = { younger: joined(younger[lang]), older: joined(older[lang]) };
    if (phase === "who") {
      const shown = latest ? people[latest] : null, found = latest === link.older;
      return (
        <>
          {kicker}
          <h1 className="jr-title">{t("who", { name: names.younger })}</h1>
          <p className="jr-text">{link.scene[lang]}</p>
          <p className="jr-quiet">{t("whoHelp")}</p>
          <ul className="ch-people">
            {link.among.map((key) => {
              const p = people[key], gone = picked.includes(key) && key !== link.older;
              return (
                <li key={key}>
                  <button className={gone ? "ch-out" : key === link.older && found ? "ch-in" : undefined} disabled={found || gone} onClick={() => pick(key)}>
                    <Emblem id={p.id} color={colorOf(key)} size={48} />
                    <span><b>{p[lang]}</b><small>{p.born === null ? t("died", { died: p.died }) : t("life", { born: p.born, died: p.died })}</small></span>
                  </button>
                </li>
              );
            })}
          </ul>
          {shown && (
            <div className="ch-answer" ref={answer} role="status" key={latest}>
              <Lives lang={lang} lives={[younger, shown]} pair={[younger, shown]} />
              <p className={found ? "ch-verdict jr-green" : "ch-verdict"}>{found ? t("can", names) : t("cannot", { older: shown[lang], younger: younger[lang], died: shown.died, born: younger.born! })}</p>
            </div>
          )}
          {found && row(t("prove"), () => go({ ...now, phase: "proof" }))}
        </>
      );
    }
    if (phase === "proof") {
      const proven = link.clues.some((c) => c.proof && picked.includes(c.id));
      return (
        <>
          {kicker}
          <h1 className="jr-title">{t("proof", names)}</h1>
          <p className="jr-quiet">{t("proofHelp")}</p>
          {choices(link.clues.map((c) => ({ ...c, right: c.proof, more: c.quotes.length ? <Said lang={lang} quotes={c.quotes} /> : <Lives lang={lang} lives={[younger, older]} pair={[younger, older]} /> })), "strong")}
          {proven && row(t("sealed"), () => go({ ...now, phase: "sealed" }))}
        </>
      );
    }
    const proof = link.clues.find((c) => c.proof)!;
    return (
      <>
        {kicker}
        <div className="ch-pair"><Emblem id={younger.id} color={colorOf(link.younger)} size={64} /><i aria-hidden /><Emblem id={older.id} color={colorOf(link.older)} size={64} /></div>
        <h1 className="jr-title">{t("heardFrom", names)}</h1>
        <Said lang={lang} quotes={proof.quotes} />
        <Facts lang={lang} known={link.known} />
        {row(at + 1 < links.length ? t("next", { name: nameOf(links[at + 1].older) }) : t("toLast"), () => go({ at: at + 1, phase: at + 1 < links.length ? "who" : "voices", begun: true }))}
      </>
    );
  };

  const lastFace = () => {
    const { passage } = last;
    if (phase === "voices") {
      const left = last.voices.length - asked.length, judged = last.verdicts.some((v) => v.right && picked.includes(v.id));
      return (
        <>
          {kicker}
          <h1 className="jr-title">{t("voices")}</h1>
          <p className="jr-text">{last.scene[lang]}</p>
          <p className="jr-quiet">{t("voicesHelp")}</p>
          <ul className="ch-voices">
            {last.voices.map((v) => (
              <li key={v.id} className={asked.includes(v.id) ? `ch-heard ch-${v.side}` : undefined}>
                {asked.includes(v.id)
                  ? <div role="status" ref={asked.at(-1) === v.id && left > 0 ? answer : undefined}><small>{v.who[lang]}</small><b>{v.text[lang]}</b><blockquote lang="ar" dir="rtl">{v.quote.ar}</blockquote><small>{v.quote.from[lang]}</small></div>
                  : <button onClick={() => setAsked([...asked, v.id])}><b>{v.who[lang]}</b><small>{t("ask")}</small></button>}
              </li>
            ))}
          </ul>
          {left > 0 ? <p className="jr-quiet">{t("left", { count: left })}</p> : (
            <>
              <div ref={picked.length ? undefined : answer}><h2 className="ch-ask">{t("heardAll")}</h2></div>
              {choices(last.verdicts, "indeed")}
              {judged && row(t("passage"), () => go({ ...now, phase: "passage" }))}
            </>
          )}
        </>
      );
    }
    if (phase === "passage") {
      const found = passage.among.some((p) => p.right && picked.includes(p.id));
      return (
        <>
          {kicker}
          <h1 className="jr-title">{t("third")}</h1>
          <p className="jr-text">{passage.text[lang]}</p>
          <Said lang={lang} quotes={[passage.quote]} />
          {choices(passage.among.map((p) => ({ ...p, text: { ar: p.ar, en: p.en } })), "indeed")}
          {found && row(t("closeChain"), () => go({ ...now, phase: "sealed" }))}
        </>
      );
    }
    return (
      <>
        {kicker}
        <div className="ch-pair">{[last.younger, last.through, last.older].map((key, i) => <span key={key} className="ch-of">{i > 0 && <i aria-hidden />}<Emblem id={people[key].id} color={colorOf(key)} size={56} /></span>)}</div>
        <h1 className="jr-title">{t("throughSon")}</h1>
        <Said lang={lang} quotes={[passage.seal]} />
        <p className="jr-text">{passage.sealText[lang]}</p>
        {row(t("chain"), () => go({ at: LINKS, phase: "sealed", begun: true }))}
      </>
    );
  };

  const ending = () => (
    <>
      <p className="jr-kicker">{t("endKicker")}</p>
      <h1 className="jr-title">{t("endTitle")}</h1>
      <p className="jr-text">{t("endText")}</p>
      <Lives lang={lang} lives={CHAIN.map((key) => people[key])} />
      <p className="jr-quiet">{t("silentNote")}</p>
      <h2 className="ch-ask">{t("learned")}</h2>
      <ol className="ch-learned">{["l1", "l2", "l3"].map((key) => <li key={key}>{t(key)}</li>)}</ol>
      <p className="jr-quiet">{t("note")}</p>
      <div role="status">{dared !== "no" && <p className="jr-text">{t(dared === "copied" ? "dared" : "dareManual")}{dared === "manual" && <> <bdi className="ch-copy">{t("dareText")} {location.origin}/{lang}/rijal/chapter</bdi></>}</p>}</div>
      <div className="jr-row">
        <button className="jr-main" onClick={dare}>{t("dare")}</button>
        <a className="jr-side" href={`/${lang}/rijal/journey?who=${encodeURIComponent(people.zuhri.id)}`}>{t("walk")}</a>
      </div>
    </>
  );

  const other = lang === "ar" ? "en" : "ar", noLand = flat || drawn === "no";
  const strip = (i: number) => i < known;
  return (
    <main className={`jr ch ${className}${before ? " jr-before" : ""}`} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="jr-stage" aria-hidden>
        {!flat && <canvas ref={canvas} tabIndex={-1} />}
        <div className="jr-names" ref={names}>
          {drawn === "yes" && labels.map((l) => <span key={l.id} data-key={l.id} className={`jr-label ${spot !== null && !whole && stops[spot].place === l.id ? "here" : l.own ? "stop" : "town"}`}>{l.text}</span>)}
        </div>
      </div>
      <div className={before ? "jr-gate" : "jr-gate jr-gate-open"} aria-hidden />

      <header className="jr-top">
        <a className="jr-icon jr-back" href={`/${lang}/rijal`} aria-label={t("back")}>{BACK}</a>
        {!before && (
          <ol className="ch-chain" aria-label={t("chain")}>
            {CHAIN.map((key, i) => (
              <li key={key} className={strip(i) ? (i === known - 1 && !whole ? "ch-lit ch-now" : "ch-lit") : undefined}>
                {strip(i) ? <Emblem id={people[key].id} color={colorOf(key)} size={36} /> : <i aria-hidden />}
                <small>{strip(i) ? nameOf(key) : lang === "ar" ? "؟" : "?"}</small>
              </li>
            ))}
          </ol>
        )}
        <nav><a className="jr-lang" href={`/${other}/rijal/chapter`} hrefLang={other} lang={other}>{t("switch")}</a></nav>
      </header>

      <section className={`jr-sheet${before ? " jr-sheet-first" : ""}${noLand ? " jr-flat" : ""}`} ref={sheet}>
        <div className={`jr-body ${before ? "jr-first" : "jr-leaf"}`} key={`${at}${phase}`} ref={body} tabIndex={-1}>
          {before ? opening() : whole ? ending() : at < links.length ? linkFace() : lastFace()}
        </div>
      </section>
    </main>
  );
}

