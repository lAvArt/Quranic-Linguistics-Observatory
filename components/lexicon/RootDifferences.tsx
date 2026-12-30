"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { Difference } from "@/lib/lexicon/differences";
import styles from "./RootDifferences.module.css";

// The public site has no such data, so it does not ask. The server decides again (lib/lexicon/differences.ts).
const ASK = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_LEXICON_LOCAL === "1";
const FIRST = 3;

const asked = new Map<string, Promise<Difference[]>>();

function differencesOf(root: string): Promise<Difference[]> {
    let answer = asked.get(root);
    if (!answer) {
        answer = fetch(`/api/lexicon/differences/${encodeURIComponent(root)}`).then((response) => {
            if (response.ok) return response.json() as Promise<Difference[]>;
            if (response.status === 404) return [];
            throw new Error(`HTTP ${response.status}`);
        });
        asked.set(root, answer);
        answer.catch(() => asked.delete(root));
    }
    return answer;
}

interface RootDifferencesProps {
    root: string;
    onRootSelect?: (root: string) => void;
}

/** What al-ʿAskarī says sets this root's words apart from their near-synonyms, in his words. */
export default function RootDifferences({ root, onRootSelect }: RootDifferencesProps) {
    const t = useTranslations("RootDifferences");
    const [found, setFound] = useState<{ root: string; items: Difference[] } | null>(null);
    const [allFor, setAllFor] = useState<string | null>(null);

    useEffect(() => {
        if (!ASK) return;
        let current = true;
        // An extra: when it cannot be had, the panel is simply not there.
        differencesOf(root).then((items) => current && setFound({ root, items }), () => undefined);
        return () => { current = false; };
    }, [root]);

    if (found?.root !== root || found.items.length === 0) return null;
    const { items } = found;
    const shown = allFor === root ? items : items.slice(0, FIRST);

    return (
        <section className={styles.panel} aria-labelledby="root-differences-title" aria-live="off">
            <h3 id="root-differences-title" className={styles.title}>{t("title")}</h3>
            <ul className={styles.list}>
                {shown.map((item) => (
                    <li key={item.id} className={styles.item}>
                        <p className={styles.heading} lang="ar" dir="rtl">{item.heading}</p>
                        {item.difference.map((words) => <blockquote key={words} className={styles.quote} lang="ar" dir="rtl">{words}</blockquote>)}
                        {item.terms.some((term) => term.root && term.root !== root) && onRootSelect && (
                            <div className={styles.terms} dir="rtl">
                                {item.terms.filter((term, i, all) => term.root && term.root !== root && all.findIndex((x) => x.root === term.root) === i).map((term) => (
                                    <button key={term.root} type="button" className={styles.term} onClick={() => onRootSelect(term.root!)} aria-label={t("openRoot", { word: term.word })}>
                                        <span lang="ar">{term.word}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <details className={styles.more}>
                            <summary>{t("fullText", { page: item.page })}</summary>
                            {item.text.split("\n").map((paragraph, i) => <p key={i} lang="ar" dir="rtl">{paragraph}</p>)}
                        </details>
                    </li>
                ))}
            </ul>
            {items.length > shown.length && (
                <button type="button" className={styles.all} onClick={() => setAllFor(root)}>{t("showAll", { count: items.length })}</button>
            )}
            <p className={styles.source}>{t("source")}</p>
        </section>
    );
}
