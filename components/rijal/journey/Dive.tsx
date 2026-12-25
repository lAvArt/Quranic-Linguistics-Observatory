"use client";

import { ofName } from "@/lib/rijal/names";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslations } from "next-intl";
import type { Mark } from "@/lib/rijal/history";
import { ASSUMED_LIFE, aliveIn, type Kind, type Remembered } from "@/lib/rijal/journey";
import "./dive.css";

interface Props {
  lang: "ar" | "en";
  place: string;
  placeName: string;
  /** Null while it loads. */
  people: Remembered[] | null;
  year: number;
  born: number | null;
  died: number;
  travellerId: string;
  met: Set<string>;
  /** Everyone the journey has him meet, met by the player or not. */
  /** The source gives no year for the traveller here. */
  unsure?: boolean;
  meets?: Set<string>;
  /** A person opened from outside, by a pin on the town. */
  open?: string | null;
  onYear: (year: number) => void;
  onShown: (ids: string[]) => void;
  /** A row was opened. The words open in the row itself. */
  onTravel: (id: string) => void;
  onClose: () => void;
  /** What else happened in those years, along the same scrubber. */
  marks?: Mark[];
  onMark?: (mark: Mark) => void;
}

const NONE: Mark[] = [];

/** Recorded years this near are listed too, each with its own year. */
const NEAR = 10;
const PAGE = 40;
const PINS = { wide: 12, small: 6 };
const HIGH = 46;
const KINDS: Kind[] = ["born", "grew_up", "studied", "taught", "judged", "ruled", "fought", "imprisoned", "visited", "settled", "lived", "died", "buried"];

const ID = 0, AR = 1, EN = 2, BORN = 3, DIED = 4, KIND = 5, YEAR = 6, WORDS = 7, TRAVELS = 9;

const chevron = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M10 6l6 6-6 6" /></svg>;

/** The town's years, how many of its people lived in each, and the years the sources record. */
function town(people: Remembered[], year: number) {
  let from = year, to = year;
  for (const p of people) {
    from = Math.min(from, p[YEAR] || p[DIED], p[BORN] || p[DIED] - ASSUMED_LIFE);
    to = Math.max(to, p[YEAR], p[DIED]);
  }
  from = Math.max(1, from);
  if (to - from < 20) to = from + 20;
  const alive = new Array<number>(to - from + 2).fill(0);
  for (const p of people) {
    alive[Math.max(0, (p[BORN] || p[DIED] - ASSUMED_LIFE) - from)]++;
    alive[p[DIED] - from + 1]--;
  }
  for (let i = 1; i < alive.length; i++) alive[i] += alive[i - 1];
  alive.pop();
  const most = Math.max(1, ...alive), years = [...new Set(people.map((p) => p[YEAR]).filter(Boolean))].sort((a, b) => a - b);
  const top = alive.map((n, i) => `${i} ${(HIGH - (n / most) * (HIGH - 6)).toFixed(2)}`).join("L");
  return { from, to, years, line: `M${top}`, area: `M0 ${HIGH}L${top}L${to - from} ${HIGH}Z` };
}

/** One steps from shade through a plain arch into the light of the period. Gone in a moment. */
const Gate = () => (
  <svg className="dv-gate" viewBox="-50 -50 100 100" aria-hidden>
    <defs>
      <radialGradient id="dv-shade" gradientUnits="userSpaceOnUse" cx="0" cy="10" r="95"><stop offset=".2" stopColor="#6d4f39" /><stop offset="1" stopColor="#35241a" /></radialGradient>
      <linearGradient id="dv-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f0d49c" /><stop offset="1" stopColor="#fffaf0" /></linearGradient>
      <linearGradient id="dv-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff1d0" stopOpacity=".6" /><stop offset="1" stopColor="#fff1d0" stopOpacity="0" /></linearGradient>
    </defs>
    <path className="shade" fillRule="evenodd" d="M-900 -900H900V900H-900ZM-17 40V-6C-17 -22 -8 -32 0 -40C8 -32 17 -22 17 -6V40Z" />
    <path className="floor" d="M-17 40H17L34 62H-34Z" />
    <path className="reveal" d="M-17 40V-6C-17 -22 -8 -32 0 -40C-6 -30 -12.5 -20 -12.5 -5V40Z" />
    <path className="glow" d="M-17 40V-6C-17 -22 -8 -32 0 -40C8 -32 17 -22 17 -6V40Z" />
  </svg>
);

export default function Dive({ lang, place, placeName, people, year, born, died, travellerId, met, meets, unsure = false, open: asked = null, onYear, onShown, onTravel, onClose, marks = NONE, onMark }: Props) {
  const t = useTranslations("Dive.town");
  const id = useId();
  const [at, setAt] = useState(year);
  const [given, setGiven] = useState(year);
  const [kind, setKind] = useState<Kind | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef("");
  if (given !== year) { setGiven(year); setAt(year); }

  // The scale holds still while the year moves, so it is measured once for each town.
  const [first] = useState(year);
  const span = useMemo(() => town(people ?? [], first), [people, first]);
  const now = Math.max(span.from, Math.min(span.to, at));

  useEffect(() => {
    const query = window.matchMedia("(min-width: 900px) and (min-height: 521px)"), tell = () => setWide(query.matches);
    tell();
    query.addEventListener("change", tell);
    return () => query.removeEventListener("change", tell);
  }, []);

  const groups = useMemo(() => {
    const exact: Remembered[] = [], near: Remembered[] = [], life: Remembered[] = [];
    for (const p of people ?? []) {
      if (p[YEAR]) { if (p[YEAR] === now) exact.push(p); else if (Math.abs(p[YEAR] - now) <= NEAR) near.push(p); }
      else if (aliveIn(now, p[BORN], p[DIED])) life.push(p);
    }
    const dear = (p: Remembered) => (p[ID] === travellerId ? 0 : met.has(p[ID]) ? 1 : meets?.has(p[ID]) ? 2 : p[TRAVELS] ? 3 : 4);
    exact.sort((a, b) => dear(a) - dear(b));
    near.sort((a, b) => Math.abs(a[YEAR] - now) - Math.abs(b[YEAR] - now) || dear(a) - dear(b));
    life.sort((a, b) => dear(a) - dear(b));
    return { exact, near, life };
  }, [people, now, travellerId, met, meets]);

  const kinds = useMemo(() => {
    const count = new Map<Kind, number>();
    for (const p of [...groups.exact, ...groups.near, ...groups.life]) count.set(p[KIND], (count.get(p[KIND]) ?? 0) + 1);
    const inTown = new Set(people?.map((p) => p[KIND]));
    return KINDS.filter((k) => inTown.has(k)).map((k) => ({ k, count: count.get(k) ?? 0 }));
  }, [groups, people]);

  const picked = useMemo(() => {
    const only = (rows: Remembered[]) => (kind ? rows.filter((p) => p[KIND] === kind) : rows);
    return { exact: only(groups.exact), near: only(groups.near), life: only(groups.life) };
  }, [groups, kind]);
  const sure = picked.exact.length + picked.near.length;

  useEffect(() => {
    if (!people) return;
    const his = picked.life.filter((p) => met.has(p[ID]) || meets?.has(p[ID]));
    const ids = [...new Set([...picked.exact, ...his, ...picked.near, ...picked.life].map((p) => p[ID]))].filter((p) => p !== travellerId).slice(0, wide ? PINS.wide : PINS.small);
    const key = `${place}|${ids.join()}`;
    if (shown.current === key) return;
    shown.current = key;
    onShown(ids);
  }, [people, picked, travellerId, met, meets, wide, place, onShown]);

  // A pin was touched on the town: its row opens here.
  const [answered, setAnswered] = useState<string | null>(null);
  if (asked !== answered) {
    setAnswered(asked);
    if (asked) {
      setOpen(asked);
      const place = picked.life.findIndex((p) => p[ID] === asked);
      if (place >= limit) setLimit(place + 1);
    }
  }
  useEffect(() => {
    if (asked) list.current?.querySelector(`[data-id="${CSS.escape(asked)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [asked]);

  const go = (to: number) => {
    const next = Math.max(span.from, Math.min(span.to, Math.round(to)));
    if (next === now) return;
    setAt(next);
    setLimit(PAGE);
    onYear(next);
  };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), part = (e.clientX - box.left) / box.width;
    go(span.from + (lang === "ar" ? 1 - part : part) * (span.to - span.from));
  };
  const press = (e: KeyboardEvent) => {
    const way = lang === "ar" ? -1 : 1;
    const steps: Record<string, number> = { ArrowRight: way, ArrowLeft: -way, ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -9999, End: 9999 };
    if (!(e.key in steps)) return;
    e.preventDefault();
    go(now + steps[e.key]);
  };
  const part = (y: number) => `${(((Math.max(span.from, Math.min(span.to, y)) - span.from) / (span.to - span.from)) * 100).toFixed(2)}%`;
  const before = span.years.filter((y) => y < now).pop(), after = span.years.find((y) => y > now);
  const hundreds = Array.from({ length: Math.floor(span.to / 100) }, (_, i) => (i + 1) * 100).filter((y) => y >= span.from && Math.min(y - span.from, span.to - y) / (span.to - span.from) > 0.03);

  const signs = marks.filter((m) => m.year >= span.from && m.year <= span.to), today = signs.filter((m) => m.year <= now && (m.to ?? m.year) >= now);

  const row = (p: Remembered) => {
    const isOpen = open === p[ID], self = p[ID] === travellerId;
    const mark = self ? "self" : met.has(p[ID]) ? "met" : meets?.has(p[ID]) ? "meets" : null;
    const name = (lang === "en" && p[EN]) || p[AR];
    return (
      <li key={p[ID]} data-id={p[ID]} className={mark ?? undefined}>
        <button type="button" aria-expanded={isOpen} aria-controls={isOpen ? `${id}-${p[ID]}` : undefined} onClick={() => setOpen(isOpen ? null : p[ID])}>
          <i>{p[YEAR] || ""}</i>
          <span><b>{name}</b>{mark && <em>{t(mark)}</em>}</span>
          <small><span>{t(`kind.${p[KIND]}`)}</span><span>{p[BORN] ? t("lived", { born: p[BORN], died: p[DIED] }) : t("died", { year: p[DIED] })}</span></small>
        </button>
        {isOpen && (
          <div className="dv-open" id={`${id}-${p[ID]}`}>
            <blockquote lang="ar" dir="rtl">{p[WORDS]}</blockquote>
            <p>
              {p[TRAVELS] === 1 && !self && <button type="button" className="dv-travel" aria-label={t("travelWith", { name: ofName(name) })} onClick={() => onTravel(p[ID])}>{t("travel")}</button>}
              <a href={`/${lang}/rijal?n=${encodeURIComponent(p[ID])}`}>{t("record")}</a>
            </p>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
    <Gate />
    <section className="dv" aria-labelledby={`${id}-title`} aria-busy={!people}>
      <header>
        <h1 id={`${id}-title`}>{t("kicker", { place: placeName })}</h1>
        <button type="button" className="dv-close" onClick={onClose} aria-label={t("close")}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </header>

      {!people ? <p className="dv-wait" role="status">{t("loading")}</p> : people.length === 0 ? <p className="dv-wait">{t("nobody")}</p> : (
        <>
          <div className="dv-year">
            <button type="button" className="back" disabled={before === undefined} onClick={() => go(before!)} aria-label={before === undefined ? undefined : t("before", { year: before })}>{chevron}<span>{before}</span></button>
            <p>{t("year", { year: now })}</p>
            <button type="button" disabled={after === undefined} onClick={() => go(after!)} aria-label={after === undefined ? undefined : t("after", { year: after })}><span>{after}</span>{chevron}</button>
          </div>

          {unsure && <p className="dv-unsure">{t("unsure")}</p>}

          <div
            className="dv-scrub" role="slider" tabIndex={0} aria-label={t("slider")} aria-orientation="horizontal"
            aria-valuemin={span.from} aria-valuemax={span.to} aria-valuenow={now} aria-valuetext={t("sliderText", { year: now, sure, maybe: picked.life.length })}
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); point(e); }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e); }}
            onKeyDown={press}
          >
            <svg viewBox={`0 0 ${span.to - span.from} ${HIGH + 8}`} preserveAspectRatio="none" aria-hidden>
              <path className="area" d={span.area} />
              <path className="line" d={span.line} />
              <path className="base" d={`M0 ${HIGH}H${span.to - span.from}`} />
              <path className="years" d={span.years.map((y) => `M${y - span.from} ${HIGH}v6`).join("")} />
            </svg>
            {signs.filter((m) => m.weight === 3).map((m) => <s key={m.id} className={m.met ? "sign met" : "sign"} style={{ insetInlineStart: part(m.year) }} aria-hidden />)}
            <s className={born === null ? "own unborn" : "own"} style={{ insetInlineStart: part(born ?? died - ASSUMED_LIFE), insetInlineEnd: `calc(100% - ${part(died)})` }} aria-hidden />
            <s className="hand" style={{ insetInlineStart: part(now) }} aria-hidden />
            {hundreds.map((y) => <i key={y} style={{ insetInlineStart: part(y) }} aria-hidden>{y}</i>)}
          </div>
          <p className="dv-key">{t("span")}</p>

          <ul className="dv-kinds" aria-label={t("filter")}>
            <li><button type="button" aria-pressed={!kind} onClick={() => { setKind(null); setLimit(PAGE); }}>{t("all")}</button></li>
            {kinds.map(({ k, count }) => <li key={k}><button type="button" aria-pressed={kind === k} className={count ? "" : "none"} onClick={() => { setKind(kind === k ? null : k); setLimit(PAGE); }}>{t(`kind.${k}`)} <small>{count}</small></button></li>)}
          </ul>

          <div className="dv-list" ref={list}>
            {today.length > 0 && <ul className="dv-today" aria-label={t("events", { year: now })}>{today.map((m) => <li key={m.id} className={m.met ? "met" : undefined}>{onMark ? <button type="button" onClick={() => onMark(m)}>{m.label[lang]}</button> : m.label[lang]}</li>)}</ul>}
            {picked.exact.length > 0 ? <><h2>{t("exact", { year: now })} <small>{picked.exact.length}</small></h2><ul>{picked.exact.map(row)}</ul></>
              : <p className="dv-none">{t(sure + picked.life.length ? "noExact" : kind ? "noneOfKind" : "noneAtAll", { year: now })}</p>}
            {picked.near.length > 0 && <><h2>{t("near")} <small>{picked.near.length}</small></h2><ul>{picked.near.map(row)}</ul></>}
            {picked.life.length > 0 && (
              <div className="dv-life">
                <h2>{t("life")} <small>{picked.life.length > limit ? t("showing", { shown: limit, all: picked.life.length }) : picked.life.length}</small></h2>
                <p>{t("lifeNote", { year: now })}</p>
                <ul>{picked.life.slice(0, limit).map(row)}</ul>
                {picked.life.length > limit && <button type="button" className="dv-more" onClick={() => setLimit(limit + PAGE)}>{t("more", { count: Math.min(PAGE, picked.life.length - limit) })}</button>}
              </div>
            )}
            <p className="dv-how">{t("how")}</p>
          </div>
        </>
      )}
    </section>
    </>
  );
}
