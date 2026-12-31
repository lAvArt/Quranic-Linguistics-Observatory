"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { useKnowledge } from "@/lib/context/KnowledgeContext";
import type { CorpusToken } from "@/lib/schema/types";
import { posTagKey } from "@/lib/corpus/posLabel";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import Icon from "@/components/ui/Icon";
import RootDifferences from "@/components/lexicon/RootDifferences";
import { useAyahFacts } from "@/components/reader/useAyahFacts";
import { nameMeaning, pickMeaning, rootMeanings } from "@/lib/corpus/meaning";
import { loadNameStats } from "@/lib/corpus/nameStatsClient";
import { ayahIndex, pickExampleAyahs, type ExampleAyah } from "@/lib/viz/exampleAyahs";

interface MorphologyInspectorProps {
    token: CorpusToken | null;
    mode: "hover" | "focus" | "idle";
    onClearFocus: () => void;
    allTokens: CorpusToken[];
    onRootSelect?: (root: string | null) => void;
    onSelectSurah?: (surahId: number, preferredView?: "root-network" | "radial-sura") => void;
    /** Pick one occurrence (surah + a token in that ayah). Focuses the word so
     *  this panel shows the ayah and the active view lights it — without
     *  changing which visualization is on screen. */
    onSelectAyah?: (surahId: number, tokenId: string) => void;
    /** True while the corpus is still streaming — occurrence numbers are
     *  partial, so the card shows a live "still counting" cue. */
    isCorpusLoading?: boolean;
    /** False while the panel is closed or showing another tab: nothing is
     *  counted or drawn for a word nobody is reading about. */
    active?: boolean;
    /** What the reader can do next with this word, shown after the ayahs. */
    nextSteps?: ReactNode;
}

/** How many surahs the list of occurrences opens with. */
const SURAHS_AT_FIRST = 8;

interface WordGroups {
    byRoot: Map<string, CorpusToken[]>;
    /** Words without a root (names, particles), by lemma. */
    byLemma: Map<string, CorpusToken[]>;
}
const groupsOf = new WeakMap<CorpusToken[], WordGroups>();

/**
 * Every word of the corpus under its root, or under its lemma when it has no
 * root. Made once per corpus, on the first word looked at: before, each word
 * hovered or chosen ran through all 77,000 again.
 */
function wordGroups(tokens: CorpusToken[]): WordGroups {
    let groups = groupsOf.get(tokens);
    if (!groups) {
        groups = { byRoot: new Map(), byLemma: new Map() };
        for (const tk of tokens) {
            const map = tk.root ? groups.byRoot : groups.byLemma;
            const key = tk.root || tk.lemma;
            if (!key) continue;
            const list = map.get(key);
            if (list) list.push(tk);
            else map.set(key, [tk]);
        }
        groupsOf.set(tokens, groups);
    }
    return groups;
}

/**
 * The corpus gives no lemma for the opening letters, nor for any pronoun but
 * إِيَّا; the loader puts the written form there so the word can still be
 * grouped. Showing that as the word's lemma would be wrong.
 */
function hasNoLemma(token: CorpusToken): boolean {
    return token.tag === "INL" || (token.tag === "PRON" && token.lemma !== "إِيَّا");
}

export default function MorphologyInspector({
    token,
    mode,
    onClearFocus,
    allTokens,
    onRootSelect,
    onSelectSurah,
    onSelectAyah,
    isCorpusLoading,
    active = true,
    nextSteps,
}: MorphologyInspectorProps) {
    const t = useTranslations("MorphologyInspector");
    const tAny = useTranslations();
    const locale = useLocale();
    const router = useRouter();
    const { trackRoot, removeRoot, isTracked } = useKnowledge();
    const [sortBy, setSortBy] = useState<"occurrence" | "order">("occurrence");
    // The list of surahs is long (a common root is in all 114, with eight ayah
    // buttons each): it opens on request, and in full on a second one.
    const [surahsOpen, setSurahsOpen] = useState(false);
    const [allSurahs, setAllSurahs] = useState(false);
    // Grammar, tracking, quiz, dictionaries and surahs wait behind one button.
    const [moreOpen, setMoreOpen] = useState(false);

    // ── Meaning ──
    // Quran.com's gloss of the word as written (English), asked for a chosen
    // word only, so that moving the pointer over a view asks for nothing.
    const factsAyah = token && active && mode === "focus" ? token.ayah : null;
    const ayahWordCount =
        token && factsAyah !== null ? ayahIndex(allTokens).get(`${token.sura}:${token.ayah}`)?.length ?? 0 : 0;
    const { glossAt } = useAyahFacts(token?.sura ?? 0, factsAyah, ayahWordCount, locale);

    // A name has no root; its meaning is recorded with the names (English).
    const nameLemma = active && locale !== "ar" && token && !token.root && token.tag === "PN" ? token.lemma : "";
    const [named, setNamed] = useState<{ lemma: string; text: string | null } | null>(null);
    useEffect(() => {
        if (!nameLemma) return;
        let current = true;
        loadNameStats().then(
            (index) => current && setNamed({ lemma: nameLemma, text: nameMeaning(index, nameLemma) }),
            () => undefined,
        );
        return () => { current = false; };
    }, [nameLemma]);

    const rootDistribution = useMemo(() => {
        if (!token || !active) return null;
        // Root-bearing words group by root; root-LESS words (proper nouns like
        // موسى / مريم, and function words) have no root, so they group by lemma
        // instead — same occurrence card, driven by the corpus-wide token set.
        // The per-word token.lemma is reliable here because the loader lets a
        // real-LEM segment win over a leading proclitic (see morphologyLoader).
        const byRoot = Boolean(token.root);
        const groupKey = byRoot ? token.root : token.lemma;
        if (!groupKey) return null;

        const groups = wordGroups(allTokens);
        const matchingTokens = (byRoot ? groups.byRoot : groups.byLemma).get(groupKey) ?? [];
        if (matchingTokens.length === 0) return null;
        const rootStr = groupKey;

        const surahMap = new Map<number, {
            count: number;
            forms: Set<string>;
            ayahs: Map<number, { count: number; tokens: CorpusToken[] }>;
        }>();
        const allForms = new Set<string>();
        const allLemmas = new Set<string>();
        const posBreakdown = new Map<string, number>();

        for (const tk of matchingTokens) {
            allForms.add(tk.text);
            if (tk.lemma) allLemmas.add(tk.lemma);

            posBreakdown.set(tk.pos, (posBreakdown.get(tk.pos) || 0) + 1);

            if (!surahMap.has(tk.sura)) {
                surahMap.set(tk.sura, { count: 0, forms: new Set(), ayahs: new Map() });
            }

            const entry = surahMap.get(tk.sura)!;
            entry.count++;
            entry.forms.add(tk.text);

            if (!entry.ayahs.has(tk.ayah)) {
                entry.ayahs.set(tk.ayah, { count: 0, tokens: [] });
            }

            const ayahEntry = entry.ayahs.get(tk.ayah)!;
            ayahEntry.count++;
            ayahEntry.tokens.push(tk);
        }

        const surahDistribution = Array.from(surahMap.entries())
            .map(([suraId, data]) => ({
                suraId,
                name: surahDisplayName(suraId, locale),
                // The second, Arabic name beside a transliterated one.
                arabic: locale === "ar" ? "" : SURAH_NAMES[suraId]?.arabic ?? "",
                count: data.count,
                ayahCount: data.ayahs.size,
                forms: Array.from(data.forms).slice(0, 5),
                ayahs: Array.from(data.ayahs.entries())
                    .map(([ayahNum, ad]) => ({
                        ayah: ayahNum,
                        count: ad.count,
                        forms: ad.tokens
                            .map((entry) => entry.text)
                            .filter((value, index, array) => array.indexOf(value) === index)
                            .slice(0, 3),
                        // A real token in this ayah, so picking the chip can
                        // focus the actual word rather than re-deriving one.
                        tokenId: ad.tokens[0]?.id ?? null,
                    }))
                    .sort((a, b) => a.ayah - b.ayah),
            }))
            .sort((a, b) => {
                if (sortBy === "order") return a.suraId - b.suraId;
                return b.count - a.count;
            });

        return {
            root: rootStr,
            // What `root` actually holds: a real root, or — for proper nouns
            // like مريم / موسى, which carry none — the lemma we grouped by.
            // The labels below must say which, or they call a name a root.
            byRoot,
            totalOccurrences: matchingTokens.length,
            surahCount: surahMap.size,
            totalAyahs: surahDistribution.reduce((acc, surah) => acc + surah.ayahCount, 0),
            matching: matchingTokens,
            forms: Array.from(allForms).slice(0, 10),
            lemmas: Array.from(allLemmas),
            posBreakdown: Array.from(posBreakdown.entries()).sort((a, b) => b[1] - a[1]),
            surahDistribution,
        };
    }, [token?.root, token?.lemma, allTokens, sortBy, active]);

    // The example ayahs stay put while the reader presses one after another;
    // a word chosen elsewhere brings its own ayah to the top.
    const examplesRef = useRef<{ group: CorpusToken[]; list: ExampleAyah[] } | null>(null);
    let examples: ExampleAyah[] = [];
    if (rootDistribution && token) {
        const kept = examplesRef.current;
        if (
            kept && kept.group === rootDistribution.matching &&
            kept.list.some((e) => e.sura === token.sura && e.ayah === token.ayah)
        ) {
            examples = kept.list;
        } else {
            examples = pickExampleAyahs(rootDistribution.matching, ayahIndex(allTokens), token);
            examplesRef.current = { group: rootDistribution.matching, list: examples };
        }
    }

    const tracked = rootDistribution ? isTracked(rootDistribution.root) : false;
    // Proper nouns are tracked by lemma, so the button must not call them roots.
    const trackKey = rootDistribution?.byRoot ? "actions.trackRoot" : "actions.trackName";
    const stopTrackKey = rootDistribution?.byRoot ? "actions.stopTracking" : "actions.stopTrackingName";

    // One-shot scale pulse when THIS root's tracked state actually flips
    // (not merely when the user hovers/selects a different root that
    // happens to have a different tracked status).
    const [trackPulse, setTrackPulse] = useState(false);
    const prevTrackedRef = useRef<{ root: string; tracked: boolean } | null>(null);
    useEffect(() => {
        const root = rootDistribution?.root ?? null;
        if (!root) {
            prevTrackedRef.current = null;
            return;
        }
        const prev = prevTrackedRef.current;
        prevTrackedRef.current = { root, tracked };
        if (prev && prev.root === root && prev.tracked !== tracked) {
            setTrackPulse(true);
            const timer = setTimeout(() => setTrackPulse(false), 260);
            return () => clearTimeout(timer);
        }
    }, [rootDistribution?.root, tracked]);

    const handleTrackToggle = () => {
        if (!rootDistribution) return;
        // Button state derives straight from context (`tracked` above), so
        // there's nothing to visually roll back on failure — just make sure
        // a rejected promise doesn't surface as an unhandled rejection.
        if (tracked) {
            void removeRoot(rootDistribution.root).catch((error) => {
                console.warn("[MorphologyInspector] removeRoot failed", error);
            });
        } else {
            void trackRoot(rootDistribution.root).catch((error) => {
                console.warn("[MorphologyInspector] trackRoot failed", error);
            });
        }
    };

    const handleQuizRoot = () => {
        if (!rootDistribution) return;
        router.push(`/quiz?root=${encodeURIComponent(rootDistribution.root)}`);
    };

    type SurahDistEntry = {
        suraId: number;
        count: number;
        name: string;
        arabic: string;
        ayahCount: number;
        forms: string[];
        ayahs: { ayah: number; count: number; forms: string[]; tokenId: string | null }[];
    };

    /** Render inline SVG histogram for surah distribution */
    const renderHistogram = (surahDistribution: SurahDistEntry[]) => {
        const capped = surahDistribution.slice(0, 48);
        const maxCount = Math.max(...capped.map((s) => s.count), 1);
        const svgH = 24;
        const barW = 4;
        const gap = 2;
        const totalW = capped.length * (barW + gap) - gap;

        return (
            <svg
                viewBox={`0 0 ${totalW} ${svgH}`}
                width="100%"
                height={svgH}
                preserveAspectRatio="none"
                aria-hidden="true"
                style={{ display: "block" }}
            >
                {capped.map((s, i) => {
                    const v = s.count / maxCount;
                    const barH = Math.max(2, Math.round(v * svgH));
                    const barColor =
                        v > 0.6
                            ? "var(--accent)"
                            : v > 0.3
                              ? "color-mix(in srgb, var(--accent) 55%, transparent)"
                              : "color-mix(in srgb, var(--ink) 22%, transparent)";
                    return (
                        <rect
                            key={s.suraId}
                            x={i * (barW + gap)}
                            y={svgH - barH}
                            width={barW}
                            height={barH}
                            rx={1}
                            fill={barColor}
                        />
                    );
                })}
            </svg>
        );
    };

    /** Render root letters separated by middle dots */
    const formatRootDotted = (root: string): string => {
        return Array.from(root).join(" · ");
    };

    /**
     * Corpus roots write the hamza consonant as plain alif (امن), but external
     * dictionaries index citation orthography (أمن) — plain-alif forms land on
     * empty search pages for hamza-family roots. Inside a corpus root every
     * alif / hamza carrier stands for the hamza consonant (see
     * lib/corpus/rootStatsClient.ts normRootKey), so fold them all to
     * hamza-on-alif for external lookups. Lemmas keep their real orthography.
     */
    const toCitationRoot = (root: string): string => root.replace(/[اأإآٱئؤء]/g, "أ");

    /**
     * Calm external-dictionary lookup badges for a root/lemma value.
     * `word` must be the raw (undotted) corpus string — Almaany takes it
     * as-is in the path, Doha needs it percent-encoded (parity with the
     * legacy CurrentSelectionPanel implementation this restores).
     * Almaany's `c` param preselects the لسان العرب (Lisan al-Arab)
     * classical dictionary, the most relevant source for Quranic roots.
     */
    const renderDictBadges = (word: string) => (
        <span className="mi-dict-badges">
            <a
                href={`https://www.almaany.com/ar/dict/ar-ar/${word}/?c=${encodeURIComponent("لسان العرب")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mi-dict-badge"
                aria-label={t("almaanyAria", { word })}
                title={t("almaanyAria", { word })}
            >
                <span lang="ar" dir="rtl">{"المعاني"}</span>
                <svg className="mi-dict-badge-icon" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
            </a>
            <a
                href={`https://www.dohadictionary.org/dictionary/${encodeURIComponent(word)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mi-dict-badge"
                aria-label={t("dohaAria", { word })}
                title={t("dohaAria", { word })}
            >
                <span lang="ar" dir="rtl">{"معجم الدوحة"}</span>
                <svg className="mi-dict-badge-icon" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
            </a>
        </span>
    );

    if (!active) return null;

    if (!token) {
        return (
            <div className="mi-empty">
                <div className="mi-empty-icon">{"↑"}</div>
                <p className="mi-empty-primary">{t("emptyState.hover")}</p>
                <p className="mi-empty-secondary">{t("emptyState.click")}</p>
                <style jsx>{`
                    .mi-empty {
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        padding: 40px 16px;
                        gap: 8px;
                        text-align: center;
                    }
                    .mi-empty-icon {
                        font-size: 28px;
                        opacity: 0.3;
                        color: var(--ink);
                        margin-bottom: 8px;
                    }
                    .mi-empty-primary {
                        font-family: var(--font-sans), sans-serif;
                        font-size: 14px;
                        color: var(--ink-muted);
                        margin: 0;
                    }
                    .mi-empty-secondary {
                        font-family: var(--font-sans), sans-serif;
                        font-size: 12px;
                        color: color-mix(in srgb, var(--ink) 45%, transparent);
                        margin: 0;
                    }
                `}</style>
            </div>
        );
    }

    const posLabel = tAny(posTagKey(token));
    const lemma = hasNoLemma(token) ? "" : token.lemma;
    const meaning = pickMeaning(locale, {
        form: token.morphology.gloss || (mode === "focus" ? glossAt(token.position) : undefined),
        word: named && named.lemma === nameLemma ? named.text : null,
        ...rootMeanings(token.root),
    });

    // Hero line = the base word (root, else lemma), with the word as written
    // in the small subtitle (per user: "reverse them for better legibility").
    const heroWord = token.root || lemma || token.text;
    const showSurfaceInSub = Boolean(token.text) && token.text !== heroWord;

    const timesKey = rootDistribution?.byRoot
        ? "rootDistribution.timesRoot"
        : token.tag === "PN"
            ? "rootDistribution.timesName"
            : "rootDistribution.timesWord";

    return (
        <div className="mi-root">

            {mode !== "focus" && (
                <div className="mi-status-row">
                    <span className="mi-badge">{t("status.preview")}</span>
                </div>
            )}

            {/* ── 1. The word, 2. its meaning ── */}
            <div className="mi-word-card" aria-live="polite" aria-atomic="true">
                {mode === "focus" && (
                    <button
                        type="button"
                        onClick={onClearFocus}
                        className="ui-icon-btn mi-close"
                        aria-label={t("clearSelection")}
                        title={t("clearSelection")}
                        data-testid="inspector-clear-focus"
                    >
                        <Icon name="close" size={18} />
                    </button>
                )}
                <div className="mi-arabic-word" lang="ar" dir="rtl">{heroWord}</div>
                {showSurfaceInSub && <div className="mi-word-sub" lang="ar" dir="rtl">{token.text}</div>}
                {meaning && (
                    <p className="mi-meaning" data-testid="inspector-meaning" data-level={meaning.level}>
                        <span className="mi-meaning-level" data-testid="inspector-meaning-level">
                            {t(`meaning.${meaning.level}`)}
                            {meaning.lang !== locale && ` (${t("meaning.inEnglish")})`}
                        </span>
                        <span className="mi-meaning-text" lang={meaning.lang} dir={meaning.lang === "ar" ? "rtl" : "ltr"}>
                            {meaning.text}
                        </span>
                    </p>
                )}
            </div>

            {/* ── 3. How often ── */}
            {rootDistribution && (
                <div className="mi-occurrence" data-testid="inspector-count">
                    <p className="mi-occ-line">
                        {t.rich(timesKey, {
                            count: rootDistribution.totalOccurrences,
                            surahs: rootDistribution.surahCount,
                            n: (chunks) => <span className="mi-big-count">{chunks}</span>,
                        })}
                    </p>
                    {isCorpusLoading && (
                        <span className="mi-occ-counting" role="status">
                            <span className="mi-occ-counting-dot" aria-hidden="true" />
                            {t("rootDistribution.stillCounting")}
                        </span>
                    )}
                    <div className="mi-histogram">
                        {renderHistogram(rootDistribution.surahDistribution)}
                    </div>
                </div>
            )}

            {/* ── 4. Ayahs ── */}
            {examples.length > 0 && rootDistribution && (
                <section className="mi-examples" aria-labelledby="mi-examples-title">
                    <h3 id="mi-examples-title" className="mi-examples-title">{t("examples.title")}</h3>
                    <ul className="mi-example-list">
                        {examples.map((example, index) => {
                            const isActive = token.sura === example.sura && token.ayah === example.ayah;
                            return (
                                <li key={`${example.sura}:${example.ayah}`}>
                                    <button
                                        type="button"
                                        className={`mi-example${isActive ? " is-active" : ""}`}
                                        data-testid={`inspector-example-${index + 1}`}
                                        aria-current={isActive ? "true" : undefined}
                                        onClick={() => onSelectAyah?.(example.sura, example.tokenId)}
                                    >
                                        <span className="mi-example-text" lang="ar" dir="rtl">
                                            {example.words.map((word) => {
                                                const sought = rootDistribution.byRoot
                                                    ? word.root === rootDistribution.root
                                                    : !word.root && word.lemma === rootDistribution.root;
                                                return (
                                                    <span key={word.id}>
                                                        {sought ? <mark className="mi-mark">{word.text}</mark> : word.text}{" "}
                                                    </span>
                                                );
                                            })}
                                        </span>
                                        <span className="mi-example-ref">
                                            {surahDisplayName(example.sura, locale)} <bdi dir="ltr">{example.sura}:{example.ayah}</bdi>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            {/* ── 5. Next steps ── */}
            {nextSteps}

            {/* ── 6. Everything else ── */}
            <div className="mi-more">
                <button
                    type="button"
                    className="mi-surah-toggle mi-more-toggle"
                    data-testid="inspector-more-toggle"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((open) => !open)}
                >
                    <Icon name="chevron" size={16} />
                    {t("more")}
                </button>
                {moreOpen && (
                    <div className="mi-more-body">
                        <div className="mi-data-grid">
                            <span className="mi-grid-label">{t("labels.root")}</span>
                            <span className="mi-grid-value">
                                {token.root ? (
                                    <>
                                        <span className="mi-root-text" lang="ar" dir="rtl">
                                            {formatRootDotted(token.root)}
                                        </span>
                                        {renderDictBadges(toCitationRoot(token.root))}
                                    </>
                                ) : (
                                    <span className="mi-faint">{"—"}</span>
                                )}
                            </span>

                            <span className="mi-grid-label">{t("labels.lemma")}</span>
                            <span className="mi-grid-value">
                                {lemma ? (
                                    <>
                                        <span className="mi-lemma-text" lang="ar" dir="rtl">{lemma}</span>
                                        {renderDictBadges(lemma)}
                                    </>
                                ) : (
                                    <span className="mi-faint">{"—"}</span>
                                )}
                            </span>

                            <span className="mi-grid-label">{t("labels.pos")}</span>
                            <span className="mi-grid-value">
                                <span className="mi-pos-pill">{posLabel}</span>
                            </span>
                        </div>

                        {/* Track toggles to a success-tinted outline; a one-shot
                            pulse marks the flip. Quiz is for roots only: a name
                            has no root frequency to make questions from. */}
                        {rootDistribution && (
                            <div className="mi-actions">
                                <button
                                    type="button"
                                    className={`mi-btn-track ${tracked ? "mi-btn-track-tracked" : ""} ${trackPulse ? "mi-btn-track-pulse" : ""}`}
                                    onClick={handleTrackToggle}
                                    title={tracked ? t(stopTrackKey) : undefined}
                                    aria-label={tracked ? t(stopTrackKey) : undefined}
                                >
                                    <span className="mi-btn-icon" aria-hidden="true">{tracked ? "✓" : "+"}</span>
                                    {tracked ? t("actions.tracking") : t(trackKey)}
                                </button>
                                <p className="mi-hint">{t("actions.trackHint")}</p>
                                {rootDistribution.byRoot && (
                                    <button
                                        type="button"
                                        className="mi-btn-quiz"
                                        onClick={handleQuizRoot}
                                        aria-label={t("actions.quizRootAria", { root: rootDistribution.root })}
                                    >
                                        {t("actions.quizRoot")}
                                    </button>
                                )}
                            </div>
                        )}

                        {/* How it differs from near-synonyms (local only, lib/lexicon) */}
                        {mode === "focus" && token.root ? <RootDifferences root={token.root} onRootSelect={onRootSelect} /> : null}

                    {/* ── SURAH DISTRIBUTION LIST ── */}
                    {rootDistribution ? (
                        <div className="mi-surah-dist">
                            <div className="mi-surah-dist-header">
                                <button
                                    type="button"
                                    className="mi-surah-toggle"
                                    data-testid="inspector-surahs-toggle"
                                    aria-expanded={surahsOpen}
                                    onClick={() => setSurahsOpen((open) => !open)}
                                >
                                    <Icon name="chevron" size={16} />
                                    {t("rootDistribution.surahDistribution")}
                                    <span className="mi-surah-toggle-count">{rootDistribution.surahCount}</span>
                                </button>
                                {surahsOpen && <select
                                    className="mi-sort-select"
                                    data-testid="inspector-root-sort"
                                    value={sortBy}
                                    onChange={(event) => setSortBy(event.target.value as "occurrence" | "order")}
                                    aria-label={t("rootDistribution.sortAria")}
                                >
                                    <option value="occurrence">{t("rootDistribution.sortByOccurrence")}</option>
                                    <option value="order">{t("rootDistribution.sortByOrder")}</option>
                                </select>}
                            </div>

                            {surahsOpen && <div className="mi-surah-list">
                                {(allSurahs ? rootDistribution.surahDistribution : rootDistribution.surahDistribution.slice(0, SURAHS_AT_FIRST)).map((surah) => {
                                    const maxCount = rootDistribution.surahDistribution[0]?.count || 1;
                                    const barWidth = Math.max(6, (surah.count / maxCount) * 100);
                                    return (
                                        <div key={surah.suraId} className="mi-surah-item">
                                            <button
                                                type="button"
                                                className="mi-surah-btn"
                                                data-testid={`inspector-root-surah-${surah.suraId}`}
                                                onClick={() => {
                                                    // Scope to the surah in whatever view is on
                                                    // screen. Forcing "radial-sura" here yanked the
                                                    // user out of the structure map every time they
                                                    // picked a surah from this list — the view is the
                                                    // user's choice, made in the visualization
                                                    // switcher, not a side effect of a list click.
                                                    onSelectSurah?.(surah.suraId);
                                                    onRootSelect?.(rootDistribution.root);
                                                }}
                                            >
                                                <span className="mi-surah-name">{surah.suraId}. {surah.name}</span>
                                                {surah.arabic && <span className="mi-surah-arabic" lang="ar" dir="rtl">{surah.arabic}</span>}
                                                <div className="mi-bar-track">
                                                    <div className="mi-bar-fill" style={{ width: `${barWidth}%` }} />
                                                </div>
                                                <span className="mi-surah-count">{surah.count}</span>
                                            </button>
                                            <div className="mi-ayah-chips">
                                                {surah.ayahs.slice(0, 8).map((ayah) => {
                                                    const isActiveAyah =
                                                        token?.sura === surah.suraId && token?.ayah === ayah.ayah;
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={ayah.ayah}
                                                            className={`mi-ayah-chip${isActiveAyah ? " is-active" : ""}`}
                                                            data-testid={`inspector-ayah-${surah.suraId}-${ayah.ayah}`}
                                                            aria-pressed={isActiveAyah}
                                                            disabled={!ayah.tokenId}
                                                            title={`${surah.suraId}:${ayah.ayah} — ${ayah.forms.join(", ")}`}
                                                            onClick={() => {
                                                                if (ayah.tokenId) onSelectAyah?.(surah.suraId, ayah.tokenId);
                                                            }}
                                                        >
                                                            {surah.suraId}:{ayah.ayah}
                                                            {ayah.count > 1 ? (
                                                                <span className="mi-ayah-x">x{ayah.count}</span>
                                                            ) : null}
                                                        </button>
                                                    );
                                                })}
                                                {surah.ayahs.length > 8 ? (
                                                    <span className="mi-ayah-chip mi-ayah-more">
                                                        +{surah.ayahs.length - 8}
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>
                                    );
                                })}
                                {!allSurahs && rootDistribution.surahCount > SURAHS_AT_FIRST && (
                                    <button type="button" className="mi-btn-quiz" data-testid="inspector-surahs-all" onClick={() => setAllSurahs(true)}>
                                        {t("rootDistribution.showAllSurahs", { count: rootDistribution.surahCount })}
                                    </button>
                                )}
                            </div>}
                        </div>
                    ) : null}
                    </div>
                )}
            </div>

            <style jsx>{`
                /* ── Root container ──
                     Component-scoped custom properties for the couple of
                     accent hues with no direct token equivalent (lavender
                     root/lemma tint, the reddish POS pill) — dark-theme
                     values match the original hardcoded palette; light
                     overrides live in the :global([data-theme="light"])
                     block below. */
                .mi-root {
                    --mi-lemma: #c4bce8;
                    --mi-pos-bg: rgba(221,106,71,0.1);
                    --mi-pos-border: rgba(221,106,71,0.3);
                    --mi-pos-fg: #ec9a80;
                    display: flex;
                    flex-direction: column;
                    gap: 0;
                    color: var(--ink);
                    font-family: var(--font-sans), sans-serif;
                }

                :global([data-theme="light"]) .mi-root {
                    --mi-lemma: #6d5fa8;
                    --mi-pos-bg: rgba(180, 60, 30, 0.12);
                    --mi-pos-border: rgba(180, 60, 30, 0.4);
                    --mi-pos-fg: #a8391c;
                }

                /* ── Status row ── */
                .mi-status-row {
                    display: flex;
                    justify-content: center;
                    padding-bottom: 4px;
                }
                .mi-badge {
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    font-weight: 600;
                    padding: 3px 8px;
                    border-radius: 999px;
                    border: 1px solid var(--panel-border);
                    color: var(--ink-muted);
                }
                .mi-close {
                    position: absolute;
                    top: 0;
                    inset-inline-end: 4px;
                }

                /* ── 1. Selected-word card ── */
                .mi-word-card {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 4px;
                    position: relative;
                    padding: 0 16px 10px;
                    text-align: center;
                }
                .mi-arabic-word {
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 40px;
                    line-height: 1.15;
                    padding-inline: 32px;
                    color: var(--ink);
                    direction: rtl;
                }
                .mi-word-sub {
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 18px;
                    color: var(--ink-muted);
                }
                .mi-meaning {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    margin: 4px 0 0;
                }
                .mi-meaning-level {
                    font-size: 12px;
                    color: var(--ink-muted);
                }
                .mi-meaning-text {
                    font-size: 17px;
                    line-height: 1.5;
                    color: var(--ink);
                }

                /* ── 2. Data grid ── */
                .mi-data-grid {
                    display: grid;
                    grid-template-columns: auto 1fr;
                    gap: 10px 16px;
                    padding: 14px 16px;
                    border-top: 1px solid var(--panel-border);
                    align-items: center;
                }
                .mi-grid-label {
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    font-weight: 600;
                    color: color-mix(in srgb, var(--ink) 45%, transparent);
                    white-space: nowrap;
                }
                .mi-grid-value {
                    display: flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 6px 8px;
                }
                .mi-root-text {
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 20px;
                    color: var(--mi-lemma);
                    direction: rtl;
                }
                .mi-lemma-text {
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 20px;
                    color: var(--ink);
                    direction: rtl;
                }

                /* ── Dictionary lookup badges (root/lemma rows) ──
                     Quiet by default so they don't compete with the
                     Arabic value; brighten to accent only on hover/focus.
                     :global() is required here — these elements are built
                     by the renderDictBadges() helper above rather than
                     written inline in this component's JSX return, and
                     styled-jsx only auto-scopes JSX literally inside the
                     return tree; unscoped rules would otherwise silently
                     no-op and fall back to the browser's default link style. */
                :global(.mi-dict-badges) {
                    display: inline-flex;
                    align-items: center;
                    flex-wrap: wrap;
                    gap: 4px;
                }
                :global(.mi-dict-badge) {
                    display: inline-flex;
                    align-items: center;
                    gap: 3px;
                    padding: 2px 7px;
                    border-radius: 999px;
                    border: 1px solid var(--line);
                    color: var(--ink-muted);
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 12px;
                    line-height: 1.4;
                    text-decoration: none;
                    white-space: nowrap;
                    transition: color 0.2s ease, border-color 0.2s ease;
                }
                :global(.mi-dict-badge:hover),
                :global(.mi-dict-badge:focus-visible) {
                    color: var(--accent);
                    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
                }
                :global(.mi-dict-badge:focus-visible) {
                    outline: 2px solid var(--accent);
                    outline-offset: 1px;
                }
                :global(.mi-dict-badge-icon) {
                    opacity: 0.55;
                    flex-shrink: 0;
                    transition: opacity 0.2s ease;
                }
                :global(.mi-dict-badge:hover .mi-dict-badge-icon),
                :global(.mi-dict-badge:focus-visible .mi-dict-badge-icon) {
                    opacity: 0.9;
                }

                .mi-pos-pill {
                    display: inline-flex;
                    align-items: center;
                    border-radius: 999px;
                    padding: 4px 11px;
                    background: var(--mi-pos-bg);
                    border: 1px solid var(--mi-pos-border);
                    color: var(--mi-pos-fg);
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    font-weight: 500;
                    white-space: nowrap;
                }
                .mi-faint {
                    color: color-mix(in srgb, var(--ink) 35%, transparent);
                }

                /* ── 3. How often ── */
                .mi-occurrence {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                    padding: 10px 16px;
                    border-top: 1px solid var(--panel-border);
                }
                .mi-occ-line {
                    margin: 0;
                    font-size: 14px;
                    color: var(--ink-muted);
                    text-align: center;
                }
                :global(.mi-root .mi-big-count) {
                    font-size: 20px;
                    font-weight: 600;
                    color: var(--ink);
                }
                .mi-occ-counting {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    margin-top: 2px;
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    color: var(--accent);
                }
                .mi-occ-counting-dot {
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                    background: var(--accent);
                    animation: miCountPulse 1.2s ease-in-out infinite;
                }
                @keyframes miCountPulse {
                    0%, 100% { opacity: 0.35; }
                    50% { opacity: 1; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .mi-occ-counting-dot { animation: none; }
                }
                .mi-histogram {
                    width: 100%;
                }

                /* ── 4. Ayahs ── */
                .mi-examples {
                    padding: 8px 12px;
                    border-top: 1px solid var(--panel-border);
                }
                .mi-examples-title {
                    margin: 0 0 6px;
                    font-size: 13px;
                    font-weight: 600;
                    color: var(--ink);
                }
                .mi-example-list {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    margin: 0;
                    padding: 0;
                    list-style: none;
                }
                .mi-example {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    width: 100%;
                    min-height: 44px;
                    padding: 8px 12px;
                    border: 1px solid var(--line);
                    border-radius: 10px;
                    background: color-mix(in srgb, var(--ink) 3%, transparent);
                    color: var(--ink);
                    cursor: pointer;
                    text-align: start;
                }
                .mi-example:hover {
                    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
                }
                .mi-example:focus-visible {
                    outline: 2px solid var(--accent);
                    outline-offset: 1px;
                }
                .mi-example.is-active {
                    border-color: var(--accent);
                }
                .mi-example-text {
                    width: 100%;
                    font-family: var(--font-arabic), 'Amiri', serif;
                    font-size: 19px;
                    line-height: 1.9;
                    text-align: start;
                    overflow-wrap: anywhere;
                }
                .mi-mark {
                    background: color-mix(in srgb, var(--accent) 28%, transparent);
                    color: inherit;
                    border-radius: 4px;
                }
                .mi-example-ref {
                    font-size: 12px;
                    color: var(--ink-muted);
                }

                /* ── 6. More about this word ── */
                .mi-more {
                    padding: 8px 0 4px;
                    border-top: 1px solid var(--panel-border);
                }
                .mi-more-toggle {
                    width: 100%;
                    min-height: 44px;
                }
                .mi-hint {
                    margin: -4px 0 0;
                    font-size: 12px;
                    color: var(--ink-muted);
                    text-align: center;
                }

                /* ── 4. Action buttons ── */
                .mi-actions {
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                    padding: 12px 12px 4px;
                }
                .mi-btn-track {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    height: 44px;
                    border-radius: 10px;
                    background: transparent;
                    color: var(--ink);
                    border: 1px solid var(--line);
                    cursor: pointer;
                    font-family: var(--font-sans), sans-serif;
                    font-size: 14px;
                    font-weight: 600;
                    transition: opacity 0.15s, transform 0.1s;
                }
                .mi-btn-track:hover {
                    border-color: color-mix(in srgb, var(--ink) 30%, transparent);
                    background: color-mix(in srgb, var(--ink) 4%, transparent);
                }
                .mi-btn-icon {
                    font-size: 20px;
                    line-height: 1;
                    font-weight: 400;
                }
                /* Tracked state — calmer success-tinted outline, replacing
                   the primary orange fill. Uses the app's theme tokens
                   (not the hardcoded dark palette above) so it stays
                   correct if this panel is ever made theme-aware. */
                .mi-btn-track-tracked {
                    background: var(--ui-success-bg);
                    color: var(--ui-success-fg);
                    border: 1px solid color-mix(in srgb, var(--ui-success-fg) 35%, transparent);
                }
                @keyframes mi-track-pulse {
                    0% { transform: scale(1); }
                    45% { transform: scale(1.05); }
                    100% { transform: scale(1); }
                }
                .mi-btn-track-pulse {
                    animation: mi-track-pulse 0.24s ease-out;
                }
                .mi-btn-quiz {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    height: 44px;
                    border-radius: 10px;
                    background: transparent;
                    border: 1px solid var(--line);
                    color: var(--ink);
                    cursor: pointer;
                    font-family: var(--font-sans), sans-serif;
                    font-size: 14px;
                    font-weight: 500;
                    transition: border-color 0.15s, background 0.15s;
                }
                .mi-btn-quiz:hover {
                    border-color: color-mix(in srgb, var(--ink) 30%, transparent);
                    background: color-mix(in srgb, var(--ink) 4%, transparent);
                }

                /* ── Surah distribution ── */
                .mi-surah-dist {
                    padding: 12px 12px 4px;
                }
                .mi-surah-dist-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 10px;
                }
                .mi-surah-toggle {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    min-height: 36px;
                    padding: 0 8px;
                    border: none;
                    border-radius: 10px;
                    background: transparent;
                    color: var(--ink);
                    font: 500 14px/1.2 var(--font-sans), sans-serif;
                    cursor: pointer;
                }
                .mi-surah-toggle:hover {
                    background: color-mix(in srgb, var(--ink) 6%, transparent);
                }
                .mi-surah-toggle:focus-visible {
                    outline: 2px solid var(--accent);
                    outline-offset: 1px;
                }
                .mi-surah-toggle[aria-expanded="false"] :global(.icon) {
                    transform: rotate(-90deg);
                }
                :global([dir="rtl"]) .mi-surah-toggle[aria-expanded="false"] :global(.icon) {
                    transform: rotate(90deg);
                }
                .mi-surah-toggle-count {
                    color: var(--ink-muted);
                    font-variant-numeric: tabular-nums;
                }
                .mi-sort-select {
                    background: var(--panel);
                    border: 1px solid var(--panel-border);
                    color: var(--ink-secondary);
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    border-radius: 6px;
                    padding: 3px 6px;
                    cursor: pointer;
                    outline: none;
                }
                .mi-sort-select:focus {
                    border-color: var(--accent-glow);
                }
                .mi-surah-list {
                    display: flex;
                    flex-direction: column;
                    gap: 6px;
                }
                .mi-surah-item {
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }
                .mi-surah-btn {
                    display: grid;
                    grid-template-columns: 1fr auto auto auto;
                    align-items: center;
                    gap: 8px;
                    width: 100%;
                    background: color-mix(in srgb, var(--ink) 3%, transparent);
                    border: 1px solid var(--line);
                    border-radius: 8px;
                    padding: 7px 10px;
                    cursor: pointer;
                    text-align: start;
                    transition: background 0.15s, border-color 0.15s;
                }
                .mi-surah-btn:hover {
                    background: color-mix(in srgb, var(--accent) 8%, transparent);
                    border-color: color-mix(in srgb, var(--accent) 20%, transparent);
                }
                .mi-surah-name {
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    color: var(--ink-secondary);
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .mi-surah-arabic {
                    font-family: 'Amiri', 'Traditional Arabic', serif;
                    font-size: 14px;
                    color: color-mix(in srgb, var(--mi-lemma) 80%, transparent);
                    direction: rtl;
                    flex-shrink: 0;
                }
                .mi-bar-track {
                    width: 48px;
                    height: 4px;
                    background: var(--line);
                    border-radius: 2px;
                    overflow: hidden;
                    flex-shrink: 0;
                }
                .mi-bar-fill {
                    height: 100%;
                    background: var(--accent);
                    border-radius: 2px;
                    transition: width 0.3s ease;
                }
                .mi-surah-count {
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    font-weight: 600;
                    color: color-mix(in srgb, var(--accent) 90%, transparent);
                    min-width: 20px;
                    text-align: end;
                    flex-shrink: 0;
                }
                .mi-ayah-chips {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 4px;
                    padding: 0 2px;
                }
                /* A chip is a real button now (it picks that occurrence), so
                   it has to shed the UA button styling and gain focus/hover/
                   active states. The "more" chip stays a span and inherits the
                   base rule unchanged. NOTE: no backticks in this block — it
                   lives inside a styled-jsx template literal. */
                .mi-ayah-chip {
                    font-family: var(--font-sans), sans-serif;
                    font-size: 12px;
                    color: var(--ink-muted);
                    background: color-mix(in srgb, var(--line) 60%, transparent);
                    border: 1px solid transparent;
                    border-radius: 4px;
                    padding: 2px 5px;
                    white-space: nowrap;
                }
                button.mi-ayah-chip {
                    cursor: pointer;
                    transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
                }
                button.mi-ayah-chip:hover:not(:disabled) {
                    color: var(--ink);
                    background: color-mix(in srgb, var(--accent) 18%, transparent);
                }
                button.mi-ayah-chip:focus-visible {
                    outline: 2px solid var(--accent);
                    outline-offset: 1px;
                }
                button.mi-ayah-chip:disabled {
                    cursor: default;
                }
                button.mi-ayah-chip.is-active {
                    color: var(--ink);
                    background: color-mix(in srgb, var(--accent) 28%, transparent);
                    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
                }
                .mi-ayah-x {
                    color: color-mix(in srgb, var(--accent) 70%, transparent);
                    margin-inline-start: 2px;
                }
                .mi-ayah-more {
                    color: color-mix(in srgb, var(--ink) 35%, transparent);
                    font-style: italic;
                }

            `}</style>
        </div>
    );
}
