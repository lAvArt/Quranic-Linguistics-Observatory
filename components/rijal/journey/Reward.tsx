"use client";

import { ofName } from "@/lib/rijal/names";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Name, Reward as Won } from "@/lib/rijal/game";
import "./game.css";

type Lang = "ar" | "en";

/** How many names a sentence can carry. */
const NAMES = 4;

/** The sentence of a reward, for the quiet moment and for the passport. */
export function useRewardText(lang: Lang, placeName: (id: string) => string) {
  const t = useTranslations("Game");
  const list = (people: Name[]) => {
    const names = people.slice(0, people.length === NAMES + 1 ? NAMES + 1 : NAMES).map((p) => p[lang] || p.ar);
    if (people.length > names.length) names.push(t("reward.more", { count: people.length - names.length }));
    return new Intl.ListFormat(lang, { type: "conjunction" }).format(names);
  };
  const text = (r: Won): string => {
    const names = list(r.people);
    switch (r.kind) {
      case "road": return t("reward.road", { names: ofName(names), stops: r.stops, km: r.km.toLocaleString("en"), from: placeName(r.from), to: placeName(r.to) });
      case "teachers": return t("reward.teachers", { names, count: r.people.length });
      case "meeting": {
        const [one, other] = r.people.map((p) => p[lang] || p.ar);
        const of = ofName(one);
        return r.place ? t(`reward.${r.relation}At`, { one: of, other, place: placeName(r.place) }) : t(`reward.${r.relation}`, { one: of, other });
      }
      case "shared": return t("reward.shared", { names, count: r.people.length, place: placeName(r.place) });
      case "generation": return t("reward.generation", { names, from: r.from, to: r.to });
      case "company": case "town": return t(`reward.${r.kind}`, { names, place: placeName(r.place) });
      default: return t(`reward.${r.kind}`, { names: ofName(names) });
    }
  };
  return { text, names: list };
}

const around = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${(i * 360) / n} 24 24)`}>{draw(i)}</g>);

/** A small cast for each kind of knowledge, cut in the same plaster as the disc. */
export function Cast({ kind, size = 48 }: { kind: Won["kind"] | "memory"; size?: number }) {
  const inside = () => {
    switch (kind) {
      case "road": return <><circle cx="24" cy="24" r="15" /><path d="M24 9v5M24 34v5M9 24h5M34 24h5" /></>;
      case "life": return <>{around(5, () => <path d="M20 9.5 A15 15 0 0 1 28 9.5 M24 15v5" />)}<circle cx="24" cy="24" r="2.5" /></>;
      case "town": return <><circle cx="24" cy="24" r="15" /><circle cx="24" cy="24" r="9" /><path d="M24 15v-6M24 33v6M15 24H9M33 24h6" /><circle cx="24" cy="24" r="2.5" /></>;
      case "company": case "teachers": return around(kind === "company" ? 2 : 6, () => <circle cx="24" cy="13" r="3.4" />);
      case "memory": case "recall": return <>{around(kind === "memory" ? 1 : 6, () => <path d="M24 19V9" />)}<circle cx="24" cy="24" r="5" /></>;
      case "meeting": return <><circle cx="18.5" cy="24" r="9" /><circle cx="29.5" cy="24" r="9" /></>;
      case "shared": return <><circle cx="24" cy="24" r="15" />{around(4, () => <circle cx="24" cy="17" r="2.4" />)}</>;
      case "generation": return <path d="M10 18h18M15 24h23M12 30h17" />;
    }
  };
  return <svg className="jg-cast" viewBox="0 0 48 48" width={size} height={size} aria-hidden><circle className="jg-face" cx="24" cy="24" r="23" /><g className="jg-cut jg-sign">{inside()}</g></svg>;
}

const STAYS = 7000;

/**
 * One quiet line over the land when something was completed. It never takes the
 * focus and never blocks; what it says stays in the passport. Keep it mounted
 * with `reward={null}`, so that a reader hears it when it comes.
 */
export default function Reward({ reward, lang, placeName, onDone }: { reward: Won | null; lang: Lang; placeName: (id: string) => string; onDone: () => void }) {
  const t = useTranslations("Game");
  const { text } = useRewardText(lang, placeName);
  const [held, setHeld] = useState(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);

  const id = reward?.id;
  useEffect(() => {
    if (!id || held) return;
    const timer = setTimeout(() => done.current(), STAYS);
    return () => clearTimeout(timer);
  }, [id, held]);

  // Closing it takes the pointer's leave with it.
  const close = () => { setHeld(false); onDone(); };

  return (
    <div className="jg-moment">
      <div role="status" aria-live="polite">
        {reward && (
          <div key={reward.id} className="jg-reward" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <Cast kind={reward.kind} size={56} />
            <p><small>{t("reward.now")}</small>{text(reward)}</p>
            <button onClick={close} aria-label={t("reward.close")}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        )}
      </div>
    </div>
  );
}
