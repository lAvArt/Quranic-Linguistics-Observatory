"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import type { Mark } from "@/lib/rijal/history";
import { dateOf, type Journey } from "@/lib/rijal/journey";
import { drawDial, PLATE, RIM, type Face } from "./dial";
import "./dive.css";

interface Props {
  lang: "ar" | "en";
  journey: Journey;
  stop: number;
  reached: number;
  /** The year the scene shows. Read only while `busy`, so the rule moves with the traveller. */
  year: number | null;
  placeName: (id: string) => string;
  title: (i: number) => string;
  busy: boolean;
  /** Nothing dates the road he is on, so no year is given for it. */
  vague: boolean;
  onStop: (i: number) => void;
  onDive: () => void;
  /** What is done next: it stands on the plate, on the side the road goes. */
  children?: ReactNode;
  /** What else happened in those years: above the rule, where the stops hang below it. */
  marks?: Mark[];
  onMark?: (mark: Mark) => void;
}

/** Pixels between two stops at least: a finger has to find each one. */
const APART = 48;
/** So many years without a stop are named as a silence. */
const SILENCE = 10;
/** Away from the middle the rim falls, and what hangs from it hangs lower. */
const SAG = 44;
/** Above the line: the ticks and the decades, and then one or two rows of events. */
const ABOVE = 34, ROW = 20;
/** A low telephone on its side has room for one row only, and under a browser's bars for the signs alone; dive.css draws the plate together on the same screens. */
const LOWEST = "(max-height: 385px) and (min-width: 560px)", BARE = "(max-height: 300px) and (min-width: 560px)";
const WIDEST = 5, NARROWEST = 0.6;
const NONE: Mark[] = [];

interface Rule {
  from: number;
  to: number;
  scale: number;
  /** Where each stop hangs. */
  spots: number[];
  /** Where on the line it hangs from: its year, or no claim at all. */
  ties: number[];
  silences: { at: number; years: number }[];
}

/** Moves the wanted places as little as it can until none is closer than APART. Dated stops give way least. */
function spread(wanted: number[], weights: number[]): number[] {
  const groups: { sum: number; weight: number; size: number }[] = [];
  wanted.forEach((x, i) => {
    let last = { sum: (x - i * APART) * weights[i], weight: weights[i], size: 1 };
    while (groups.length && groups[groups.length - 1].sum / groups[groups.length - 1].weight > last.sum / last.weight) {
      const before = groups.pop()!;
      last = { sum: before.sum + last.sum, weight: before.weight + last.weight, size: before.size + last.size };
    }
    groups.push(last);
  });
  return groups.flatMap((g) => Array<number>(g.size).fill(g.sum / g.weight)).map((x, i) => x + i * APART);
}

function ruleOf({ stops, born, died }: Journey, wide: number): Rule {
  const years = stops.map((s) => s.year), known = years.filter((y) => y !== null);
  const first = Math.min(...known, died), leading = years.findIndex((y) => y !== null);
  // With no birth recorded the rule still has to begin somewhere: it is drawn faint up to the first known year.
  const from = Math.min(born ?? first - Math.max(12, (leading < 0 ? stops.length : leading) * 5), first), to = Math.max(died, ...known);
  const by = stops.map((s) => { const d = dateOf(s, died); return d.kind === "by" ? d.year : Infinity; });

  let need = 8, before = -1;
  const wanted: number[] = [];
  const silences: { from: number; to: number }[] = [];
  for (let i = 0; i <= stops.length; i++) {
    if (i < stops.length && years[i] === null) continue;
    const a = before < 0 ? from : years[before]!, b = i < stops.length ? years[i]! : to;
    const loose = i - before - 1;
    if (b > a && loose) need = Math.max(need, (APART * (loose + 1)) / (b - a));
    if (!loose && b - a >= SILENCE) silences.push({ from: a, to: b });
    for (let k = before + 1; k < i; k++) wanted[k] = Math.min(a + ((b - a) * (k - before)) / (loose + 1), ...by.slice(k, i));
    if (i < stops.length) wanted[i] = b;
    before = i;
  }
  const scale = Math.min(need, 14) * wide;
  const spots = spread(wanted.map((y) => (y - from) * scale), years.map((y) => (y === null ? 1 : 12)));
  return {
    from, to, scale, spots,
    ties: years.map((y, i) => (y === null ? spots[i] : (y - from) * scale)),
    // Named only where the words have the empty rule to themselves.
    silences: silences.filter((s) => !known.some((y) => y > s.from && y < s.to))
      .map((s) => ({ at: ((s.from + s.to) / 2 - from) * scale, years: s.to - s.from }))
      .filter((s) => s.years * scale > 130 && spots.every((x) => Math.abs(x - s.at) > 100)),
  };
}

interface Placed { mark: Mark; at: number; size: number; row: number | null }

/** Which events are drawn, and which have room for their words. The weighty ones choose first. */
function setOut(marks: Mark[], rule: Rule, wide: number, rows: number, lang: "ar" | "en"): Placed[] {
  const least = wide >= 1.5 ? 1 : 2;
  const all = marks.filter((m) => (m.met || m.weight >= least) && (m.to ?? m.year) >= rule.from && m.year <= rule.to)
    .map((mark): Placed => ({ mark, at: Math.round((mark.year - rule.from) * rule.scale), size: Math.min(188, mark.label[lang].length * (lang === "ar" ? 6.6 : 6.7) + 24), row: null }));
  const worded = all.filter(({ mark }) => mark.weight === 3 || wide >= (mark.met || mark.weight === 2 ? 0.95 : 2));
  for (const one of worded.sort((a, b) => b.mark.weight - a.mark.weight || Number(b.mark.met ?? false) - Number(a.mark.met ?? false) || a.at - b.at)) {
    for (let row = rows - 1; row >= 0 && one.row === null; row--) {
      const free = all.every((o) => o === one || o.row === null || (o.row === row
        ? one.at + one.size < o.at || o.at + o.size < one.at
        // A stem may not run through the words below it.
        : row < o.row ? one.at < o.at - 4 || one.at > o.at + o.size : o.at < one.at - 4 || o.at > one.at + one.size));
      if (free) one.row = row;
    }
  }
  return all.sort((a, b) => a.at - b.at);
}

const turnOf = (round: number, at: number) => `${((at / round) * 180) / Math.PI}deg`;

/** The world above the rule, for keys and for those who are read to: what is seen of it is drawn on the dial. */
const Above = memo(function Above({ node, lang, events, round, line, band, shut, onLook, onLeave, onMark }: { node: RefObject<HTMLDivElement | null>; lang: "ar" | "en"; events: Placed[]; round: number; line: number; band: number; shut: boolean; onLook: (at: number) => void; onLeave: () => void; onMark: (mark: Mark) => void }) {
  const t = useTranslations("Dive.rule");
  const way = lang === "ar" ? -1 : 1, x = (at: number) => way * at;
  const [held, setHeld] = useState(0);
  /** The events are one stop for the Tab key; the arrows go from one to the next, and the rule comes along. */
  const turn = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const by = { ArrowRight: way, ArrowLeft: -way, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const to = Math.max(0, Math.min(events.length - 1, i + by));
    (e.currentTarget.parentElement?.querySelectorAll<HTMLElement>(".tl-mark")[to])?.focus();
  };
  const holds = Math.min(held, events.length - 1);

  return (
    <div className="tl-above" ref={node} style={{ transformOrigin: `0 ${line + round}px` }} role="group" aria-label={t("events")} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onLeave(); }}>
      {events.map(({ mark, at, size, row }, i) => (
        <button
          key={mark.id} type="button" className={`tl-mark${mark.met ? " met" : ""}${row === null ? " bare" : ""}`} tabIndex={i === holds && !shut ? 0 : -1}
          style={{
            [way > 0 ? "left" : "right"]: row === null ? -6 : 0, top: row === null ? band - 8 : row * ROW, inlineSize: row === null ? 12 : size,
            transformOrigin: `${row === null ? "50%" : way > 0 ? "0" : "100%"} ${line + round - (row === null ? band - 8 : row * ROW)}px`, rotate: turnOf(round, x(at)),
          }}
          aria-label={`${mark.label[lang]}, ${t("year", { year: mark.year })}`} onKeyDown={(e) => turn(e, i)}
          onFocus={(e) => { setHeld(i); if (e.currentTarget.matches(":focus-visible")) onLook(at); }}
          onClick={(e) => { if (e.detail === 0) onMark(mark); }}
        />
      ))}
    </div>
  );
});

export default function Timeline({ lang, journey, stop, reached, year, placeName, title, busy, vague, onStop, onDive, marks = NONE, onMark, children }: Props) {
  const t = useTranslations("Dive.rule");
  const { stops, died } = journey;
  const way = lang === "ar" ? -1 : 1;
  const [wide, setWide] = useState(1);
  const [rows, setRows] = useState(1);
  const rule = useMemo(() => ruleOf(journey, wide), [journey, wide]);
  const [across, setAcross] = useState(1200);
  // The rim flattens as the years are spread, so that a long life never winds round it twice.
  const round = Math.max(430, across * 0.86, ((rule.to - rule.from) * rule.scale) / 4);
  const band = marks.length ? rows * ROW + 4 : 0, line = ABOVE + band;
  const events = useMemo(() => setOut(marks, rule, wide, rows, lang), [marks, rule, wide, rows, lang]);
  const last = Math.max(reached, stop);

  /** What the centre reads while the rule moves; at rest it reads the stop. */
  const [moving, setMoving] = useState<{ near: number; year: number } | null>(null);
  const [aim, setAim] = useState(stop);

  const strip = useRef<HTMLDivElement>(null);
  const dial = useRef<HTMLCanvasElement>(null);
  const face = useRef<Face | null>(null);
  const above = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, number>());
  const pinch = useRef<{ apart: number; wide: number } | null>(null);
  const state = useRef({ at: rule.spots[stop], speed: 0, frame: 0, aim: stop, wait: 0 });
  const drag = useRef<{ id: number; x: number; from: number; moved: boolean; trail: [number, number][] } | null>(null);

  const nearest = useCallback((at: number, open: number) => {
    let best = 0;
    for (let i = 1; i <= open; i++) if (Math.abs(rule.spots[i] - at) < Math.abs(rule.spots[best] - at)) best = i;
    return best;
  }, [rule]);

  const put = useCallback((at: number, speed = 0) => {
    state.current.at = at;
    if (above.current) above.current.style.transform = `rotate(${((-way * at) / round).toFixed(5)}rad)`;
    // What hangs from the line trails a little behind it.
    if (dial.current && face.current) drawDial(dial.current, face.current, at, Math.max(-16, Math.min(16, (way * speed) / 60)));
  }, [way, round]);

  const read = useCallback((at: number) => {
    const near = nearest(at, stops.length - 1), now = Math.max(rule.from, Math.min(rule.to, Math.round(rule.from + at / rule.scale)));
    setMoving((old) => (old && old.near === near && old.year === now ? old : { near, year: now }));
  }, [nearest, rule, stops.length]);

  /** Glides to a place and stops there, keeping the speed it had. */
  const glide = useCallback((to: number, done?: () => void, look = false) => {
    const s = state.current;
    cancelAnimationFrame(s.frame);
    const end = () => { s.speed = 0; put(Math.round(to)); if (look) read(to); else setMoving(null); done?.(); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(to - s.at) < 0.5) return end();
    let before = performance.now();
    const step = (time: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (time - before) / 1000)), stiff = 11;
      before = time;
      s.speed += (stiff * stiff * (to - s.at) - 2 * stiff * s.speed) * dt;
      const at = s.at + s.speed * dt;
      if (Math.abs(to - at) < 0.4 && Math.abs(s.speed) < 6) return end();
      put(at, s.speed);
      read(at);
      s.frame = requestAnimationFrame(step);
    };
    s.frame = requestAnimationFrame(step);
  }, [put, read]);

  // The page hands over new functions each time it draws; what the rule keeps must not change with them.
  const told = useRef({ onStop, onMark });
  useEffect(() => { told.current = { onStop, onMark }; });

  const choose = useCallback((to: number) => {
    state.current.aim = to;
    setAim(to);
    glide(rule.spots[to], () => { if (to !== stop) told.current.onStop(to); });
  }, [glide, rule, stop]);
  const mark = useCallback((m: Mark) => told.current.onMark?.(m), []);
  const look = useCallback((at: number) => glide(at, undefined, true), [glide]);
  const back = useCallback(() => choose(state.current.aim), [choose]);

  /** Where a movement that ends here comes to rest. A clear push always counts for one stop. */
  const rest = useCallback((at: number, pushed: number) => {
    const was = state.current.aim;
    let to = nearest(at, last);
    if (to === was && Math.abs(pushed) > 24) to = Math.max(0, Math.min(last, was + Math.sign(pushed)));
    choose(to);
  }, [choose, last, nearest]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 900px) and (min-height: 940px)"), low = window.matchMedia(LOWEST), bare = window.matchMedia(BARE), tell = () => setRows(query.matches ? 3 : bare.matches ? 0 : low.matches ? 1 : 2), wideness = new ResizeObserver(([e]) => setAcross(e.contentRect.width));
    tell();
    if (strip.current) wideness.observe(strip.current);
    for (const q of [query, low, bare]) q.addEventListener("change", tell);
    return () => { for (const q of [query, low, bare]) q.removeEventListener("change", tell); wideness.disconnect(); };
  }, []);
  const widen = useCallback((by: number) => setWide((old) => Math.max(NARROWEST, Math.min(WIDEST, by * old))), []);
  // The present stop stays where it is while the years around it spread or close up.
  useLayoutEffect(() => {
    const s = state.current;
    cancelAnimationFrame(s.frame);
    s.speed = 0;
    put(Math.round(rule.spots[s.aim] ?? 0));
  }, [rule, put]);

  // The events come later than the rule, and have to stand over the same years from the first moment.
  const eventful = events.length > 0;
  useLayoutEffect(() => { if (eventful) put(state.current.at); }, [eventful, put]);

  // The page may move the traveller by itself: the rule follows, unless it is the one who asked.
  useEffect(() => {
    const s = state.current;
    if (busy && s.aim !== stop) return;
    s.aim = stop;
    setAim(stop);
    if (!drag.current && !busy) glide(rule.spots[stop]);
  }, [stop, busy, rule, glide]);
  useEffect(() => {
    if (busy && year !== null && state.current.aim === stop) glide(Math.max(0, (year - rule.from) * rule.scale));
  }, [busy, year, stop, rule, glide]);
  useEffect(() => {
    const s = state.current;
    put(s.at);
    return () => { cancelAnimationFrame(s.frame); clearTimeout(s.wait); };
  }, [put]);

  const shut = busy;
  /** Past the ends the rule goes on, but heavily. */
  const pull = (at: number) => {
    const low = rule.spots[0], high = rule.spots[stops.length - 1];
    return at < low ? low + (at - low) * 0.3 : at > high ? high + (at - high) * 0.3 : at;
  };

  const down = (e: PointerEvent) => {
    if (shut || e.button !== 0) return;
    const s = state.current;
    fingers.current.set(e.pointerId, e.clientX);
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      drag.current = null;
      pinch.current = { apart: Math.max(24, Math.abs(a - b)), wide };
      setMoving(null);
    }
    if (pinch.current) return;
    cancelAnimationFrame(s.frame);
    clearTimeout(s.wait);
    drag.current = { id: e.pointerId, x: e.clientX, from: s.at, moved: false, trail: [[e.timeStamp, s.at]] };
  };
  const move = (e: PointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, e.clientX);
    if (pinch.current && fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      setWide(Math.max(NARROWEST, Math.min(WIDEST, (pinch.current.wide * Math.max(24, Math.abs(a - b))) / pinch.current.apart)));
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 6) return;
    if (!d.moved) strip.current?.setPointerCapture(e.pointerId);
    d.moved = true;
    const at = pull(d.from - way * (e.clientX - d.x));
    d.trail.push([e.timeStamp, at]);
    while (d.trail.length > 2 && e.timeStamp - d.trail[0][0] > 90) d.trail.shift();
    const [t0, x0] = d.trail[0];
    state.current.speed = (at - x0) / Math.max(0.008, (e.timeStamp - t0) / 1000);
    put(at, state.current.speed);
    read(at);
  };
  const up = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (pinch.current) {
      if (fingers.current.size === 0) { pinch.current = null; choose(state.current.aim); }
      return;
    }
    const d = drag.current, s = state.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (e.type === "pointercancel" || e.type === "pointerleave") { s.speed = 0; return choose(s.aim); }
    if (d.moved) {
      if (e.timeStamp - d.trail[d.trail.length - 1][0] > 80) s.speed = 0;
      return rest(s.at + s.speed * 0.28, s.at - d.from + s.speed * 0.28);
    }
    // A touch without a movement: the event or the stop under the finger, if there is one.
    const box = strip.current!.getBoundingClientRect();
    const aside = e.clientX - box.left - box.width / 2, up = line + round - (e.clientY - box.top);
    const at = s.at + way * Math.atan2(aside, up) * round, high = line + round - Math.hypot(aside, up);
    if (high < line - 13) {
      const far = (o: Placed) => (o.row !== null && at >= o.at - 4 && at <= o.at + o.size ? Math.abs(high - (o.row + 0.5) * ROW) / ROW : 1 + Math.abs(at - o.at) / 8);
      const hit = [...events].sort((a, b) => far(a) - far(b))[0];
      if (hit && far(hit) <= 4) { mark(hit.mark); if (Math.abs(s.at - rule.spots[s.aim]) < 1) return; }
      return choose(s.aim);
    }
    const to = nearest(at, stops.length - 1);
    choose(Math.abs(rule.spots[to] - at) <= APART / 2 + 4 && to <= last ? to : s.aim);
  };

  useEffect(() => {
    const node = strip.current;
    if (!node || shut) return;
    let pushed = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey) return widen(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.1 : 0.006)));
      const s = state.current, unit = e.deltaMode === 1 ? 32 : 1;
      const by = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? way * e.deltaX : e.deltaY) * unit * 0.6;
      cancelAnimationFrame(s.frame);
      clearTimeout(s.wait);
      s.speed = 0;
      pushed += by;
      const at = Math.max(rule.spots[0], Math.min(rule.spots[rule.spots.length - 1], s.at + by));
      put(at);
      read(at);
      s.wait = window.setTimeout(() => { const all = pushed; pushed = 0; rest(state.current.at, all); }, 170);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [put, read, rest, rule, shut, way, widen]);

  /** Keys move the rule at once and the traveller a moment later, so several presses make one journey. */
  const press = (e: KeyboardEvent) => {
    if (shut || e.ctrlKey || e.metaKey) return;
    if (e.key === "+" || e.key === "=" || e.key === "-") { e.preventDefault(); return widen(e.key === "-" ? 1 / 1.5 : 1.5); }
    const s = state.current;
    const steps: Record<string, number> = { ArrowRight: way, ArrowLeft: -way, ArrowUp: 1, ArrowDown: -1, PageUp: 3, PageDown: -3, Home: -99, End: 99 };
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); clearTimeout(s.wait); return choose(s.aim); }
    if (!(e.key in steps)) return;
    e.preventDefault();
    clearTimeout(s.wait);
    const to = Math.max(0, Math.min(last, s.aim + steps[e.key]));
    s.aim = to;
    setAim(to);
    glide(rule.spots[to]);
    s.wait = window.setTimeout(() => choose(to), 650);
  };

  const dateText = (i: number) => {
    const d = dateOf(stops[i], died);
    return d.kind === "none" ? t("noYear") : t(d.kind === "year" ? "year" : "by", { year: d.year });
  };
  const shown = moving?.near ?? aim, closed = shown > last;
  const settled = !moving && !busy;

  // The dial is drawn again whenever something on it has changed, and by `put` whenever it turns.
  useLayoutEffect(() => {
    const node = dial.current;
    if (!node) return;
    const own = getComputedStyle(node), draw = () => { if (face.current) drawDial(node, face.current, state.current.at, 0); };
    face.current = {
      way, round, line, band, row: ROW, from: rule.from, to: rule.to, scale: rule.scale, born: journey.born, died,
      beads: stops.map((s, i) => ({ at: rule.spots[i], tie: rule.ties[i], dated: s.year !== null, open: i <= last })),
      signs: events.map(({ mark: m, at, row, size }) => ({ at, row, size, kind: m.kind, met: Boolean(m.met), text: m.label[lang], to: m.to !== undefined && m.to > m.year ? (Math.min(m.to, rule.to) - rule.from) * rule.scale : null })),
      silences: rule.silences.map((s) => ({ at: s.at, text: t("silence", { count: s.years }) })),
      shown, words: `${lang === "ar" ? 16.5 : 14}px ${own.fontFamily}`, figures: own.getPropertyValue("--jr-latin") || "serif",
    };
    draw();
    document.fonts.ready.then(draw);
    const watch = new ResizeObserver(draw);
    watch.observe(node);
    return () => watch.disconnect();
  }, [band, died, events, journey.born, lang, last, line, round, rule, shown, stops, t, way]);
  return (
    <div className="tl" data-busy={busy || undefined} style={{ paddingBlockStart: RIM + 1.5 }}>
      <i className="tl-face" style={{ inlineSize: 2 * (round + line + RIM) + 3 }} aria-hidden />
      <canvas className="tl-dial" ref={dial} aria-hidden />
      <div
        className="tl-strip" ref={strip} style={{ blockSize: line - PLATE + SAG, marginBlockEnd: -SAG }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (!strip.current?.hasPointerCapture(e.pointerId)) up(e); }}
      >
        {events.length > 0 && <Above node={above} lang={lang} events={events} round={round} line={line} band={band} shut={shut} onLook={look} onLeave={back} onMark={mark} />}
        <div
          className="tl-hold" role="slider" tabIndex={0} onKeyDown={press}
          aria-label={t("label")} aria-orientation="horizontal" aria-disabled={shut || undefined}
          aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={aim + 1}
          aria-valuetext={`${dateText(aim)}, ${placeName(stops[aim].place)}. ${title(aim)}`}
        />
      </div>

      <div className="tl-plate">
        <button type="button" className="tl-dive" onClick={onDive} disabled={!settled} aria-label={t("diveInto", { place: placeName(stops[aim].place) })}>
          <svg viewBox="-16 -16 32 32" width="30" height="30" aria-hidden><path d="M0-14L4.1-9.9H9.9V-4.1L14 0L9.9 4.1V9.9H4.1L0 14L-4.1 9.9H-9.9V4.1L-14 0L-9.9-4.1V-9.9H-4.1Z" /><circle r="5.6" /><circle className="eye" r="2.2" /></svg>
          <span>{t("dive")}</span>
        </button>
        <div className="tl-now" aria-hidden>
          <b>
            {/* The year is what is read from afar; the words about it stand smaller beside it. */}
            {(settled ? dateText(shown) : busy && vague ? t("noYear") : t(busy ? "about" : "year", { year: busy ? year ?? moving?.year ?? died : moving!.year })).split(/(\d+)/).map((part, i) => (i % 2 ? part : part && <small key={i}>{part}</small>))}
          </b>
          <span className={closed ? "closed" : ""}>{busy ? "" : closed ? t("closed") : placeName(stops[shown].place)}</span>
        </div>
        <div className="jr-row tl-go">{children}</div>
      </div>
    </div>
  );
}
