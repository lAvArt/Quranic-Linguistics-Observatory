"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { useTranslations } from "next-intl";
import type { Mark } from "@/lib/rijal/history";
import { dateOf, type Journey } from "@/lib/rijal/journey";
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
  /** What else happened in those years: above the rule, where the stops hang below it. */
  marks?: Mark[];
  onMark?: (mark: Mark) => void;
}

/** Pixels between two stops at least: a finger has to find each one. */
const APART = 48;
/** So many years without a stop are named as a silence. */
const SILENCE = 10;
/** Down from the line: a dated stop, an undated one, and the end of the strip. */
const TAUT = 29, LOOSE = 38, BELOW = 54;
/** Away from the middle the rim falls, and what hangs from it hangs lower. */
const SAG = 44;
/** Above the line: the ticks and the decades, and then one or two rows of events. */
const ABOVE = 34, ROW = 20;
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
    .map((mark): Placed => ({ mark, at: Math.round((mark.year - rule.from) * rule.scale), size: Math.min(168, mark.label[lang].length * (lang === "ar" ? 5.6 : 6.7) + 22), row: null }));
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

/** A point of the great circle: along its rim, and so far outside it. The rim's highest point is 0, 0. */
const onRim = (round: number, at: number, out = 0): [number, number] => [(round + out) * Math.sin(at / round), round - (round + out) * Math.cos(at / round)];
const turnOf = (round: number, at: number) => `${((at / round) * 180) / Math.PI}deg`;
const arc = (round: number, from: number, to: number, out = 0) => {
  const [ax, ay] = onRim(round, Math.min(from, to), out), [bx, by] = onRim(round, Math.max(from, to), out);
  return `M${ax.toFixed(1)} ${ay.toFixed(1)}A${round + out} ${round + out} 0 ${Math.abs(to - from) / round > Math.PI ? 1 : 0} 1 ${bx.toFixed(1)} ${by.toFixed(1)}`;
};

/** The rule itself. Kept apart so that a passing year does not draw it again: it only slides. */
const Strip = memo(function Strip({ node, lang, journey, rule, round, line, last, shown }: { node: RefObject<HTMLDivElement | null>; lang: "ar" | "en"; journey: Journey; rule: Rule; round: number; line: number; last: number; shown: number }) {
  const t = useTranslations("Dive.rule");
  const { stops, born, died } = journey;
  const way = lang === "ar" ? -1 : 1, x = (at: number) => way * at;
  const lines = useMemo(() => {
    const at = (y: number) => way * (y - rule.from) * rule.scale;
    const inside = { from: born ?? stops.find((s) => s.year !== null)?.year ?? died, to: died };
    const draw = { ones: "", fives: "", faint: "" }, tens: number[] = [];
    const wide = Math.ceil(420 / rule.scale);
    for (let y = rule.from - wide; y <= rule.to + wide; y++) {
      if (y < 1) continue;
      const long = y % 10 === 0 ? 13 : y % 5 === 0 ? 8 : 4.5, [ax, ay] = onRim(round, at(y)), [bx, by] = onRim(round, at(y), long), mark = `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`;
      if (y < inside.from || y > inside.to) draw.faint += mark;
      else if (y % 5) draw.ones += mark;
      else draw.fives += mark;
      if (y % 10 === 0) tens.push(y);
    }
    return { ...draw, tens, start: at(inside.from), end: at(inside.to), left: at(rule.from - wide), right: at(rule.to + wide), at, inside };
  }, [born, died, round, rule, stops, way]);

  return (
    <div className="tl-track" ref={node} style={{ transformOrigin: `0 ${line + round}px` }} aria-hidden>
      <svg width="1" height={BELOW} style={{ top: line }}>
        <path className="faint" d={lines.faint + arc(round, lines.left, lines.right)} />
        <path className="ones" d={lines.ones} />
        <path className="fives" d={lines.fives + arc(round, lines.start, lines.end)} />
        {[born, died].map((y, i) => y !== null && <path key={i} className="fives" style={{ transformOrigin: `0 ${round}px`, rotate: turnOf(round, lines.at(y)) }} d="M0 -13v18" />)}
        {stops.map((s, i) => {
          const at = 0, tie = x(rule.ties[i]) - x(rule.spots[i]);
          const look = [s.year === null ? "undated" : "dated", i <= last ? "open" : "shut", i === shown ? "now" : ""].join(" ");
          return (
            <g key={i} style={{ transformOrigin: `0 ${round}px`, rotate: turnOf(round, x(rule.spots[i])) }}><g className={look} style={{ transformOrigin: `${tie}px 0px` }}>
              {s.year === null
                ? <><path d={`M${at - 11} 0q3 ${LOOSE - 14} 11 ${LOOSE - 5}q8 -5 11 ${5 - LOOSE}`} /><circle cx={at} cy={LOOSE} r="4.5" /></>
                : <><path d={`M${tie} -17V0L${at} ${TAUT}`} /><circle cx={at} cy={TAUT} r="4.5" /></>}
            </g></g>
          );
        })}
      </svg>
      {lines.tens.map((y) => <i key={y} className={y < lines.inside.from || y > lines.inside.to ? "faint" : ""} style={{ top: line - 34, transformOrigin: `50% ${round + 34}px`, rotate: turnOf(round, lines.at(y)) }}>{y}</i>)}
      {rule.silences.map((s) => <em key={s.at} style={{ top: line + 10, transformOrigin: `50% ${round - 10}px`, rotate: turnOf(round, x(s.at)) }}>{t("silence", { count: s.years })}</em>)}
    </div>
  );
});

/** The world above the rule. */
const Above = memo(function Above({ node, lang, events, rule, round, line, band, shut, onLook, onLeave, onMark }: { node: RefObject<HTMLDivElement | null>; lang: "ar" | "en"; events: Placed[]; rule: Rule; round: number; line: number; band: number; shut: boolean; onLook: (at: number) => void; onLeave: () => void; onMark: (mark: Mark) => void }) {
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
      <svg width="1" height={line} aria-hidden>
        {events.map(({ mark, at, row }) => (
          <g key={mark.id} className={mark.met ? "met" : ""}>
            {mark.to !== undefined && mark.to > mark.year && <path className="span" transform={`translate(0 ${line})`} d={arc(round, x(at), x((Math.min(mark.to, rule.to) - rule.from) * rule.scale), 15.5)} />}
            <g style={{ transformOrigin: `0 ${line + round}px`, rotate: turnOf(round, x(at)) }}>
            <path d={`M0 ${line}V${row === null ? band : row * ROW + 6}`} />
            {mark.kind === "born" || mark.kind === "died"
              ? <circle className={mark.kind} cx={0} cy={row === null ? band : row * ROW + 10} r="2.8" />
              : <path className="sign" d={`M0 ${(row === null ? band : row * ROW + 10) - 4}l3.4 4l-3.4 4l-3.4 -4z`} />}
            </g>
          </g>
        ))}
      </svg>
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
        >{row !== null && <span dir={lang === "ar" ? "rtl" : "ltr"}>{mark.label[lang]}</span>}</button>
      ))}
    </div>
  );
});

export default function Timeline({ lang, journey, stop, reached, year, placeName, title, busy, vague, onStop, onDive, marks = NONE, onMark }: Props) {
  const t = useTranslations("Dive.rule");
  const { stops, died } = journey;
  const way = lang === "ar" ? -1 : 1;
  const [wide, setWide] = useState(1);
  const [rows, setRows] = useState(1);
  const rule = useMemo(() => ruleOf(journey, wide), [journey, wide]);
  const [across, setAcross] = useState(1200);
  // The rim flattens as the years are spread, so that a long life never winds round it twice.
  const round = Math.max(430, across * 0.95, ((rule.to - rule.from) * rule.scale) / 4);
  const band = marks.length ? rows * ROW + 4 : 0, line = ABOVE + band;
  const events = useMemo(() => setOut(marks, rule, wide, rows, lang), [marks, rule, wide, rows, lang]);
  const last = Math.max(reached, stop);

  /** What the centre reads while the rule moves; at rest it reads the stop. */
  const [moving, setMoving] = useState<{ near: number; year: number } | null>(null);
  const [aim, setAim] = useState(stop);

  const strip = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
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
    if (!track.current) return;
    track.current.style.transform = `rotate(${((-way * at) / round).toFixed(5)}rad)`;
    if (above.current) above.current.style.transform = track.current.style.transform;
    // What hangs from the line trails a little behind it.
    track.current.style.setProperty("--lean", `${Math.max(-16, Math.min(16, (way * speed) / 60)).toFixed(2)}deg`);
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
    const query = window.matchMedia("(min-width: 900px) and (min-height: 521px)"), tell = () => setRows(query.matches ? 3 : 2), wideness = new ResizeObserver(([e]) => setAcross(e.contentRect.width));
    tell();
    if (strip.current) wideness.observe(strip.current);
    query.addEventListener("change", tell);
    return () => { query.removeEventListener("change", tell); wideness.disconnect(); };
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
  return (
    <div className="tl" data-busy={busy || undefined}>
      <i className="tl-face" style={{ inlineSize: 2 * (round + line + 16) }} aria-hidden />
      <div
        className="tl-strip" ref={strip} style={{ blockSize: line + BELOW + SAG, marginBlockEnd: -SAG }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (!strip.current?.hasPointerCapture(e.pointerId)) up(e); }}
      >
        {events.length > 0 && <Above node={above} lang={lang} events={events} rule={rule} round={round} line={line} band={band} shut={shut} onLook={look} onLeave={back} onMark={mark} />}
        <div
          className="tl-hold" role="slider" tabIndex={0} onKeyDown={press}
          aria-label={t("label")} aria-orientation="horizontal" aria-disabled={shut || undefined}
          aria-valuemin={1} aria-valuemax={last + 1} aria-valuenow={aim + 1}
          aria-valuetext={`${dateText(aim)}, ${placeName(stops[aim].place)}. ${title(aim)}`}
        />
        <Strip node={track} lang={lang} journey={journey} rule={rule} round={round} line={line} last={last} shown={shown} />
      </div>

      <div className="tl-now" aria-hidden>
        <b className={!settled || stops[shown].year !== null ? "" : "loose"}>
          {settled ? dateText(shown) : busy && vague ? t("noYear") : t(busy ? "about" : "year", { year: busy ? year ?? moving?.year ?? died : moving!.year })}
        </b>
        {!busy && <span className={closed ? "closed" : ""}>{closed ? t("closed") : placeName(stops[shown].place)}</span>}
      </div>
      <div className="tl-foot">
        <button type="button" className="tl-scale" onClick={() => widen(1 / 1.5)} disabled={wide <= NARROWEST} aria-label={t("narrow")}><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 10h12" /></svg></button>
        <button type="button" className="tl-dive" onClick={onDive} disabled={!settled} aria-label={t("diveInto", { place: placeName(stops[aim].place) })}>
          <svg viewBox="0 0 34 48" width="34" height="48" aria-hidden>
            <defs>
              <linearGradient id="tl-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3d9a4" /><stop offset=".55" stopColor="#fdf0d2" /><stop offset="1" stopColor="#fffaf0" /></linearGradient>
              <linearGradient id="tl-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff6df" /><stop offset="1" stopColor="#fff6df" stopOpacity="0" /></linearGradient>
            </defs>
            <path className="floor" d="M9 41H25L33 48H1Z" />
            <path className="light" d="M9 41V18C9 11 13 6 17 2C21 6 25 11 25 18V41Z" />
            <path className="reveal" d="M9 41V18C9 11 13 6 17 2C14.5 7 12.5 12 12.5 18.5V41Z" />
            <path className="edge" d="M9 41V18C9 11 13 6 17 2C21 6 25 11 25 18V41" />
          </svg>
          <span>{t("dive")}</span>
        </button>
        <button type="button" className="tl-scale" onClick={() => widen(1.5)} disabled={wide >= WIDEST} aria-label={t("widen")}><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 10h12M10 4v12" /></svg></button>
      </div>
    </div>
  );
}
