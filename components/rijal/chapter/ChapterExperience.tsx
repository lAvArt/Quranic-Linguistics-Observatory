"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { chapter, CHAIN, knownOf, landOf, LINKS, OPENING, toCase, type Case, type Choice, type Known, type Quoted } from "@/lib/rijal/chapter";
import type { Both, World } from "@/lib/rijal/journey";
import { standing } from "@/lib/rijal/founded";
import { provinceOf } from "@/lib/rijal/provinces";
import Emblem from "../journey/Emblem";
import { journeyFile } from "../journey/files";
import { BACK } from "../journey/icons";
import Rim from "../journey/Rim";
import Ring from "../journey/Ring";
import type { JourneyScene } from "../journey/scene";
import { useScene, type Heard } from "../journey/useScene";
import Lives from "./Lives";
import "../journey/journey.css";
import "../journey/game.css";
import "./chapter.css";

type Lang = "ar" | "en";
const SAVE = "rijal-chapter:bukhari";
/** How much of the height the disc takes at the end: twice --r in chapter.css. */
const FINALE = 0.76;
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
  const { at, phase } = now, before = at < 0, whole = at >= LINKS;
  const { scene, drawn, fit } = useScene({ data: land, lang, canvas, names, lead, sheet, first: before || whole, heard, onReady });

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

  const known = knownOf(now);
  /** Shows the land for a moment of the case. */
  const show = (to: Case, onto: JourneyScene | null = scene.current) => {
    if (!onto || to.at < 0) return;
    const link = links[to.at] ?? (to.at === LINKS - 1 ? last : null);
    const thread = [...links.slice(0, link ? to.at : undefined).map((l) => stops[l.stop].place), stops[link?.stop ?? last.stop].place];
    if (!link) return onto.chain([...thread, stops[last.sealAt].place], FINALE);
    if (to.phase !== "sealed") return onto.goTo(link.stop, false, () => {});
    // Where the source names the town and the year, one is taken to that very year.
    if ("known" in link && link.known.some((k) => k.what === "where" && k.text)) return onto.goTo(link.sealAt, false, () => {});
    onto.chain([...thread, stops[link.sealAt].place]);
  };
  const moved = useRef(false);
  const go = (to: Case) => {
    setPicked([]); setNow(to); setSaved(null);
    try { localStorage.setItem(SAVE, JSON.stringify(to)); } catch { /* As above. */ }
    // Between the question and its proof one stays where one is.
    if (!(to.at === at && (to.phase === "proof" || to.phase === "passage"))) moved.current = true;
  };
  useLayoutEffect(() => { onReady.current = (ready) => show(now, ready); });

  const spot = before || whole ? null : phase === "sealed" ? (links[at] ?? last).sealAt : (links[at] ?? last).stop;
  /** Towns named round the chapter's own: only those that stood in the year one is in. */
  const towns = useMemo(() => {
    if (!land) return [];
    const own = new Set(stops.map((s) => s.place)), year = spot === null ? people[CHAIN[0]].died : stops[spot].year;
    return [...land.world.places.filter((p) => own.has(p.id)).map((p) => ({ ...p, own: true })), ...land.world.places.filter((p) => !p.region && !own.has(p.id) && standing(p.id, year)).sort((a, b) => b.people - a.people).slice(0, 36).map((p) => ({ ...p, own: false }))];
  }, [land, spot]);
  useEffect(() => {
    if (drawn !== "yes") return;
    const here = spot === null ? null : stops[spot].place;
    scene.current?.setLabels([...towns].sort((a, b) => Number(b.id === here) - Number(a.id === here)).map((p) => ({ key: p.id, place: p.id, rank: p.own ? 1 : 3, far: p.own })));
  }, [towns, drawn, scene, spot]);

  // Each step brings new words: the keyboard and the reader go on from their heading.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    body.current?.scrollTo(0, 0);
    body.current?.focus({ preventScroll: true });
  }, [at, phase]);
  // An answer stands under the question, and on a small screen it would be out of sight.
  const answer = useRef<HTMLDivElement>(null);
  /** All have been heard: the question is now a new one, at the top. */
  const judge = useRef<HTMLHeadingElement>(null);
  const allHeard = asked.length === last.voices.length;
  useEffect(() => { if (allHeard) { body.current?.scrollTo(0, 0); judge.current?.focus({ preventScroll: true }); } }, [allHeard]);
  const said = picked.length + asked.length;
  useEffect(() => { if (said) answer.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [said]);

  // The land first makes room for what now lies on the disc, and then moves.
  useLayoutEffect(() => {
    fit();
    if (moved.current) { moved.current = false; show(now); }
  });

  const pick = (id: string) => setPicked((old) => [...old.filter((x) => x !== id), id]);
  const latest = picked.at(-1);

  const dare = async () => {
    const url = `${location.origin}/${lang}/rijal/chapter`, text = t("dareText");
    if (navigator.share) { try { await navigator.share({ text, url }); } catch { /* Closed without sending. */ } return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setDared("copied"); } catch { setDared("manual"); }
  };

  /** What is said stands free on the land. What is shown for it lies on the disc that rises from below. */
  const stage = (words: ReactNode, shown: ReactNode, idle = false) => (
    <>
      <div className="ch-words">{words}</div>
      <div className={idle ? "ch-disc ch-idle" : "ch-disc"} data-raised><Ring cap /><div className="ch-face">{shown}</div></div>
    </>
  );
  /** Statements to choose from. Any of them can be read again. */
  const choices = (items: (Choice & { text: Both })[]) => {
    const done = items.some((i) => i.right && picked.includes(i.id));
    return (
      <ul className="ch-choices">
        {items.map((item) => (
          <li key={item.id} className={picked.includes(item.id) ? (item.right ? "ch-right" : "ch-wrong") : done ? "ch-past" : undefined}>
            <button onClick={() => pick(item.id)} aria-pressed={latest === item.id}>{item.text[lang]}</button>
          </li>
        ))}
      </ul>
    );
  };
  const answerTo = (items: (Choice & { more?: ReactNode })[], right: string, wrong: string) => {
    const item = items.find((i) => i.id === latest);
    return item && (
      <div className={item.more ? "ch-answer ch-shown" : "ch-answer"} ref={answer} role="status" key={item.id}>
        {item.more && <div className="ch-more">{item.more}</div>}
        <div className="ch-why">
          <p className={item.right ? "ch-verdict jr-green" : "ch-verdict"}>{t(item.right ? right : wrong)}</p>
          <p className="jr-text">{item.why[lang]}</p>
        </div>
      </div>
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
    const among = [younger, ...link.among.map((key) => people[key])];
    if (phase === "who") {
      const shown = latest ? people[latest] : null, found = latest === link.older;
      return stage(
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
        </>,
        <>
          <div className="ch-answer" ref={answer} role="status" key={latest}>
            <Lives lang={lang} lives={shown ? [younger, shown] : [younger]} pair={shown ? [younger, shown] : undefined} among={among} />
            {shown && <p className={found ? "ch-verdict jr-green" : "ch-verdict"}>{found ? t("can", names) : t("cannot", { older: shown[lang], younger: younger[lang], died: shown.died, born: younger.born! })}</p>}
          </div>
          {found && row(t("prove"), () => go({ ...now, phase: "proof" }))}
        </>, !shown,
      );
    }
    const both = <Lives lang={lang} lives={[younger, older]} pair={[younger, older]} among={among} />;
    if (phase === "proof") {
      const proven = link.clues.some((c) => c.proof && picked.includes(c.id));
      return stage(
        <>
          {kicker}
          <h1 className="jr-title">{t("proof", names)}</h1>
          <p className="jr-quiet">{t("proofHelp")}</p>
          {choices(link.clues.map((c) => ({ ...c, right: c.proof })))}
        </>,
        <>
          {latest ? answerTo(link.clues.map((c) => ({ id: c.id, why: c.why, right: c.proof, more: c.quotes.length ? <Said lang={lang} quotes={c.quotes} /> : both })), "strong", "weak") : both}
          {proven && row(t("sealed"), () => go({ ...now, phase: "sealed" }))}
        </>, !latest,
      );
    }
    const proof = link.clues.find((c) => c.proof)!;
    return stage(
      <>
        {kicker}
        <div className="ch-pair"><Emblem id={younger.id} color={colorOf(link.younger)} size={64} /><i aria-hidden /><Emblem id={older.id} color={colorOf(link.older)} size={64} /></div>
        <h1 className="jr-title">{t("heardFrom", names)}</h1>
        <Facts lang={lang} known={link.known} />
      </>,
      <>
        <Said lang={lang} quotes={proof.quotes} />
        {row(at + 1 < links.length ? t("next", { name: nameOf(links[at + 1].older) }) : t("toLast"), () => go({ at: at + 1, phase: at + 1 < links.length ? "who" : "voices", begun: true }))}
      </>,
    );
  };

  const lastFace = () => {
    const { passage } = last;
    if (phase === "voices") {
      const left = last.voices.length - asked.length, judged = last.verdicts.some((v) => v.right && picked.includes(v.id));
      return stage(
        left > 0 ? (
          <>
            {kicker}
            <h1 className="jr-title">{t("voices")}</h1>
            <p className="jr-text">{last.scene[lang]}</p>
            <p className="jr-quiet">{t("voicesHelp")}</p>
          </>
        ) : (
          <>
            <p className="jr-kicker">{t("voices")}</p>
            <h1 className="jr-title" ref={judge} tabIndex={-1}>{t("heardAll")}</h1>
            {choices(last.verdicts)}
            {answerTo(last.verdicts, "indeed", "notQuite")}
          </>
        ),
        <>
          <ul className="ch-voices">
            {last.voices.map((v) => (
              <li key={v.id} className={asked.includes(v.id) ? `ch-heard ch-${v.side}` : undefined}>
                {asked.includes(v.id)
                  ? <div role="status" ref={asked.at(-1) === v.id && left > 0 ? answer : undefined}><small>{v.who[lang]}</small><b>{v.text[lang]}</b><blockquote lang="ar" dir="rtl">{v.quote.ar}</blockquote><small>{v.quote.from[lang]}</small></div>
                  : <button onClick={() => setAsked([...asked, v.id])}><b>{v.who[lang]}</b><small>{t("ask")}</small></button>}
              </li>
            ))}
          </ul>
          {left > 0 ? <p className="jr-quiet">{t("left", { count: left })}</p> : judged && row(t("passage"), () => go({ ...now, phase: "passage" }))}
        </>,
      );
    }
    if (phase === "passage") {
      const found = passage.among.some((p) => p.right && picked.includes(p.id));
      return stage(
        <>
          {kicker}
          <h1 className="jr-title">{t("third")}</h1>
          <p className="jr-text">{passage.text[lang]}</p>
        </>,
        <>
          <Said lang={lang} quotes={[passage.quote]} />
          <div className="ch-names">{choices(passage.among.map((p) => ({ ...p, text: { ar: p.ar, en: p.en } })))}</div>
          {answerTo(passage.among, "indeed", "notQuite")}
          {found && row(t("closeChain"), () => go({ ...now, phase: "sealed" }))}
        </>,
      );
    }
    return stage(
      <>
        {kicker}
        <div className="ch-pair">{[last.younger, last.through, last.older].map((key, i) => <span key={key} className="ch-of">{i > 0 && <i aria-hidden />}<Emblem id={people[key].id} color={colorOf(key)} size={56} /></span>)}</div>
        <h1 className="jr-title">{t("throughSon")}</h1>
        <p className="jr-text">{passage.sealText[lang]}</p>
      </>,
      <>
        <Said lang={lang} quotes={[passage.seal]} />
        {row(t("chain"), () => go({ at: LINKS, phase: "sealed", begun: true }))}
      </>,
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
  /** The world is seen through the disc: before the case, and once the chain is whole. */
  const round = before || whole;
  const strip = (i: number) => i < known;
  return (
    <main className={`jr ch ${className}${round ? " jr-before" : ""}${whole ? " ch-end" : ""}${drawn === "yes" ? " jr-rich" : ""}`} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="jr-stage" aria-hidden>
        {!flat && <canvas ref={canvas} tabIndex={-1} />}
        <div className="jr-names" ref={names}>
          {drawn === "yes" && towns.map((p) => <span key={p.id} data-key={p.id} className={`jr-label ${spot !== null && stops[spot].place === p.id ? "here" : p.own ? "stop" : "town"}`}>{p[lang]}</span>)}
        </div>
      </div>
      <div className={round ? "jr-gate" : "jr-gate jr-gate-open"} aria-hidden>
        <Ring />
        <Rim key={whole ? "all" : "two"} from={30} to={260} rtl={lang === "ar"} marks={[last.older, CHAIN[0]].map((key, i) => (i ? people[key].born! : people[key].died))} lives={(whole ? [...CHAIN].reverse() : [last.older, CHAIN[0]]).map((key) => ({ from: people[key].born ?? people[key].died - 40, to: people[key].died, color: colorOf(key), open: people[key].born === null }))} />
      </div>

      <header className="jr-top">
        <a className="jr-icon jr-back" href={`/${lang}/rijal`} aria-label={t("back")}>{BACK}</a>
        {!round && (
          <ol className="ch-chain" aria-label={t("chain")}>
            {CHAIN.map((key, i) => (
              <li key={key} className={strip(i) ? (i === known - 1 ? "ch-lit ch-now" : "ch-lit") : undefined}>
                {strip(i) ? <Emblem id={people[key].id} color={colorOf(key)} size={36} /> : <i aria-hidden />}
                <small>{strip(i) ? nameOf(key) : lang === "ar" ? "؟" : "?"}</small>
              </li>
            ))}
          </ol>
        )}
        <nav><a className="jr-icon jr-lang" href={`/${other}/rijal/chapter`} hrefLang={other} lang={other} aria-label={t("switch")} title={t("switch")}>{other === "ar" ? "ع" : "En"}</a></nav>
      </header>

      <section className={`jr-sheet${round ? " jr-sheet-first" : ""}${noLand ? " jr-flat" : ""}`} ref={sheet}>
        <div className={`jr-body ${round ? "jr-first" : "jr-leaf"}`} key={`${at}${phase}`} ref={body} tabIndex={-1}>
          {before ? opening() : whole ? ending() : at < links.length ? linkFace() : lastFace()}
        </div>
      </section>
    </main>
  );
}

