import { Fragment } from "react";
import { getTranslations } from "next-intl/server";
import AppWorkspaceShell from "@/components/ui/AppWorkspaceShell";
import { resolveGloss } from "@/lib/data/rootGloss";
import { ROOT_FREQUENCY, tierOf, type RootFrequencyReport } from "@/lib/data/rootFrequency";
import { BandsChart, RankChart, ReachChart } from "@/components/frequency/FrequencyCharts";
import { Link } from "@/i18n/navigation";

/**
 * The root-frequency page: what the corpus counts say, and nothing about why.
 *
 * Deliberately descriptive. Every heading and caption states an observation —
 * "these roots occur most often", "these land on the same count" — and stops
 * there. No distribution names, no model fits, no causal framing. If a future
 * change wants to explain the shape, that is a different page.
 *
 * A Server Component on purpose: the 138 KB of aggregates stay on the server
 * and only rendered HTML ships. The "Top N" filter is therefore CSS-only —
 * hidden radios plus `:has()` — rather than React state, which would force the
 * whole table into the client bundle. Charts are static inline SVG for the
 * same reason.
 */

/** Charts are numeric; they stay ltr in both locales rather than mirroring. */
const CHART_DIR = "ltr" as const;

export default async function RootFrequencyView({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "Frequency" });
  const d: RootFrequencyReport = ROOT_FREQUENCY;

  const nf = new Intl.NumberFormat(locale);
  const n = (v: number) => nf.format(v);
  const pct = (v: number, digits = 1) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
  const times = (v: number) => t("times", { n: n(v) });

  const peak = d.leaderboard[0].count;

  // Named entities are already sorted by count, so the first is the most
  // frequent; widest reach is a separate question and a different name.
  const topName = d.names.entries[0];
  const widestName = d.names.entries.reduce((a, b) => (b.surahs > a.surahs ? b : a));

  // Controls: cumulative "Top N" up to 100, then fixed pages of 100 beyond it.
  // A 400-row dump past rank 100 is unreadable, and every row is in the HTML
  // either way — paging is what makes the tail usable without client JS.
  const PAGE_SIZE = 100;
  const cuts = d.tiers.filter((tier) => tier.hi <= PAGE_SIZE);
  const pageCount = Math.ceil(d.leaderboard.length / PAGE_SIZE);
  const pages = Array.from({ length: pageCount - 1 }, (_, i) => {
    const page = i + 2;
    return { page, lo: (page - 1) * PAGE_SIZE + 1, hi: Math.min(page * PAGE_SIZE, d.leaderboard.length) };
  });
  const pageOf = (rank: number) => Math.ceil(rank / PAGE_SIZE);

  // Charts are client components for hover; hand them only the columns they
  // plot, with the gloss already resolved for this locale.
  const rankPoints = d.leaderboard.map((r) => ({
    r: r.rank,
    c: r.count,
    b: r.bare,
    g: resolveGloss(locale, r.bare, r.gloss)?.text ?? null,
  }));
  const reachPoints = d.scatter.map((r) => ({
    b: r.bare,
    c: r.count,
    s: r.surahs,
    t: r.topShare,
    u: r.topSura,
    g: resolveGloss(locale, r.bare, r.gloss)?.text ?? null,
  }));

  return (
    <AppWorkspaceShell
      kicker={t("kicker")}
      title={t("title")}
      description={t("subtitle")}
      panelWidth="wide"
    >
      {/* ── Leaderboard ───────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-board" data-testid="frequency-list">
        <h2 className="fq-h2" id="fq-board">{t("boardHeading")}</h2>
        <p className="fq-lede">{t("boardLede")}</p>

        <div className="fq-board">
          <fieldset className="fq-cuts">
            <legend className="fq-sr">{t("cutsLegend")}</legend>
            {cuts.map((tier, i) => (
              <span className="fq-cut-opt" key={tier.hi}>
                <input
                  type="radio"
                  name="fq-cut"
                  id={`fq-cut-${tier.hi}`}
                  className="fq-cut"
                  defaultChecked={i === 0}
                />
                <label htmlFor={`fq-cut-${tier.hi}`}>{t("cut", { n: n(tier.hi) })}</label>
              </span>
            ))}
            <span className="fq-cut-div" aria-hidden="true" />
            {pages.map((pg) => (
              <span className="fq-cut-opt" key={pg.page}>
                <input type="radio" name="fq-cut" id={`fq-page-${pg.page}`} className="fq-cut" />
                <label htmlFor={`fq-page-${pg.page}`} dir={CHART_DIR}>
                  {t("pageRange", { lo: n(pg.lo), hi: n(pg.hi) })}
                </label>
              </span>
            ))}
          </fieldset>

          <div className="fq-card fq-card--table fq-board-table">
            <table className="fq-table fq-table--board">
              <caption className="fq-sr">{t("boardHeading")}</caption>
              <thead>
                <tr>
                  <th scope="col" className="fq-num">{t("colRank")}</th>
                  <th scope="col">{t("colRoot")}</th>
                  <th scope="col" className="fq-hide-sm" />
                  <th scope="col">{t("colGloss")}</th>
                  <th scope="col" className="fq-num">{t("colCount")}</th>
                  <th scope="col" className="fq-num fq-hide-sm">{t("colSurahs")}</th>
                  <th scope="col" className="fq-num fq-hide-sm">{t("colVerses")}</th>
                  <th scope="col" className="fq-hide-sm" />
                  <th scope="col" className="fq-num fq-hide-sm">{t("colCum")}</th>
                </tr>
              </thead>
              <tbody>
                {d.leaderboard.map((row) => {
                  const tierIndex = tierOf(row.rank, d.tiers);
                  const pageClass = `fq-r${tierIndex} fq-p${pageOf(row.rank)}`;
                  const tier = d.tiers.find((x) => x.lo === row.rank);
                  const gloss = resolveGloss(locale, row.bare, row.gloss);
                  return (
                    <Fragment key={row.bare}>
                      {tier ? (
                        <tr className={`fq-sep ${pageClass}`}>
                          <td colSpan={9}>
                            {t(`tier${tierIndex}` as "tier1")}
                            <span>
                              {" · "}
                              {t("tierRange", { lo: n(tier.lo), hi: n(tier.hi) })}
                            </span>
                          </td>
                        </tr>
                      ) : null}
                      <tr className={pageClass}>
                        <td className="fq-num fq-dim">{n(row.rank)}</td>
                        <td className="fq-root" dir="rtl" lang="ar">
                          <Link className="fq-word" href={`/search?q=${encodeURIComponent(`root:${row.bare}`)}`} prefetch={false}>
                            {row.bare}
                          </Link>
                        </td>
                        <td className="fq-translit fq-hide-sm" dir={CHART_DIR}>{row.translit}</td>
                        <td className="fq-gloss">
                          {gloss ? (
                            <span dir={gloss.isAr ? "rtl" : "ltr"} lang={gloss.isAr ? "ar" : "en"}>
                              {gloss.text}
                            </span>
                          ) : (
                            <span className="fq-dim">{t("noGloss")}</span>
                          )}
                        </td>
                        <td className="fq-num">{n(row.count)}</td>
                        <td className="fq-num fq-dim fq-hide-sm">{n(row.surahs)}</td>
                        <td className="fq-num fq-dim fq-hide-sm">{n(row.verses)}</td>
                        <td className="fq-barcell fq-hide-sm">
                          <span className="fq-bar" style={{ width: `${((row.count / peak) * 100).toFixed(2)}%` }} />
                        </td>
                        <td className="fq-num fq-dim fq-hide-sm">{pct(row.cumShare)}</td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Everything that counts the list rather than being it, folded away. A
          native disclosure: no script, and the text stays in the page. */}
      <details className="fq-more" data-testid="frequency-more">
        <summary>{t("moreHeading")}</summary>
      {/* ── Overview ──────────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-overview">
        <h2 className="fq-h2" id="fq-overview">{t("overviewHeading")}</h2>
        <div className="fq-kpis">
          <div className="fq-kpi fq-kpi--accent">
            <b>{n(d.totals.roots)}</b>
            <span>{t("statRoots")}</span>
          </div>
          <div className="fq-kpi">
            <b>{n(d.totals.words)}</b>
            <span>{t("statWords")}</span>
          </div>
          <div className="fq-kpi fq-kpi--alt">
            <b>{times(d.totals.median)}</b>
            <span>{t("statMedian", { mean: n(Math.round(d.totals.mean * 10) / 10) })}</span>
          </div>
          <div className="fq-kpi">
            <b>{n(d.totals.hapax)}</b>
            <span>{t("statOnce")}</span>
          </div>
        </div>

        <div className="fq-card fq-card--table">
          <table className="fq-table">
            <caption className="fq-sr">{t("tiersHeading")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("colTier")}</th>
                <th scope="col" className="fq-num">{t("colRanks")}</th>
                <th scope="col" className="fq-num">{t("colWords")}</th>
                <th scope="col" className="fq-num">{t("colShare")}</th>
                <th scope="col" className="fq-num">{t("colCounts")}</th>
              </tr>
            </thead>
            <tbody>
              {d.tiers.map((tier, i) => (
                <tr key={tier.hi}>
                  <th scope="row" className="fq-tier-name">{t(`tier${i + 1}` as "tier1")}</th>
                  <td className="fq-num fq-dim" dir={CHART_DIR}>{n(tier.lo)}–{n(tier.hi)}</td>
                  <td className="fq-num">{n(tier.words)}</td>
                  <td className="fq-num">{pct(tier.share)}</td>
                  <td className="fq-num fq-dim">{t("floorAndUp", { n: n(tier.floor) })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Coverage ──────────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-coverage">
        <h2 className="fq-h2" id="fq-coverage">{t("coverageHeading")}</h2>
        <p className="fq-lede">{t("coverageLede")}</p>
        <div className="fq-card">
          <ul className="fq-ladder">
            {d.coverage.map((c) => (
              <li key={c.rank}>
                <span className="fq-ladder-rank">{t("cut", { n: n(c.rank) })}</span>
                <span className="fq-ladder-track">
                  <i style={{ width: `${(100 * c.share).toFixed(2)}%` }} />
                </span>
                <span className="fq-ladder-pct">{pct(c.share)}</span>
                <span className="fq-ladder-note">{t("atLeast", { n: n(c.minCount) })}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Ranked counts ─────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-curve">
        <h2 className="fq-h2" id="fq-curve">{t("curveHeading")}</h2>
        <p className="fq-lede">{t("curveLede")}</p>
        <div className="fq-card">
          <RankChart points={rankPoints} label={t("curveAlt")} axis={t("curveAxis")} />
        </div>
      </section>

      {/* ── Frequency bands ───────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-bands">
        <h2 className="fq-h2" id="fq-bands">{t("bandsHeading")}</h2>
        <p className="fq-lede">{t("bandsLede")}</p>
        <div className="fq-card">
          <BandsChart
            buckets={d.buckets}
            totalRoots={d.totals.roots}
            totalWords={d.totals.words}
            label={t("bandsAlt")}
            axis={t("bandsAxis")}
          />
          <ul className="fq-legend">
            <li><i className="fq-swatch fq-swatch--alt" />{t("legendRoots")}</li>
            <li><i className="fq-swatch fq-swatch--accent" />{t("legendWords")}</li>
          </ul>
        </div>
      </section>

      {/* ── Shared counts ─────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-shared">
        <h2 className="fq-h2" id="fq-shared">{t("sharedHeading")}</h2>
        <p className="fq-lede">{t("sharedLede")}</p>
        <div className="fq-bands">
          {d.bands.map((band) => (
            <div className={`fq-card fq-band ${band.focus ? "is-focus" : ""}`} key={`${band.lo}-${band.hi}`}>
              <header>
                <b dir={CHART_DIR}>{n(band.lo)}–{times(band.hi)}</b>
                <span>{t("bandMembers", { n: n(band.members.length) })}</span>
              </header>
              <ul>
                {band.members.map((m) => {
                  const gloss = resolveGloss(locale, m.bare, m.gloss);
                  return (
                    <li key={m.bare}>
                      <span className="fq-root" dir="rtl" lang="ar">{m.bare}</span>
                      <span className="fq-band-n">{times(m.count)}</span>
                      <span className="fq-band-g">
                        {gloss ? (
                          <span dir={gloss.isAr ? "rtl" : "ltr"} lang={gloss.isAr ? "ar" : "en"}>{gloss.text}</span>
                        ) : (
                          t("noGloss")
                        )}
                      </span>
                      <span className="fq-band-s">{t("inSurahs", { n: n(m.surahs) })}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <h3 className="fq-h3">{t("tiesHeading")}</h3>
        <p className="fq-lede">{t("tiesLede")}</p>
        <ul className="fq-ties">
          {d.ties.slice(0, 8).map((tie) => (
            <li className="fq-tie" key={tie.count}>
              <b>{times(tie.count)}</b>
              <span className="fq-tie-n">{t("tieRoots", { n: n(tie.n) })}</span>
              <span className="fq-tie-m" dir="rtl" lang="ar">
                {tie.members.map((m) => (
                  <i key={m.bare} className="fq-root">{m.bare}</i>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Reach ─────────────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-reach">
        <h2 className="fq-h2" id="fq-reach">{t("reachHeading")}</h2>
        <p className="fq-lede">{t("reachLede")}</p>
        <div className="fq-card">
          <ReachChart points={reachPoints} peak={peak} label={t("reachAlt")} axis={t("reachAxis")} />
          <ul className="fq-legend">
            <li><i className="fq-swatch fq-swatch--alt" />{t("legendSpread")}</li>
            <li><i className="fq-swatch fq-swatch--accent" />{t("legendConcentrated")}</li>
          </ul>
        </div>
      </section>

      {/* ── Named entities ────────────────────────────────────────────── */}
      <section className="fq-section" aria-labelledby="fq-names">
        <h2 className="fq-h2" id="fq-names">{t("namesHeading")}</h2>
        <p className="fq-lede">{t("namesLede")}</p>

        <div className="fq-kpis">
          <div className="fq-kpi fq-kpi--accent">
            <b>{n(d.names.total)}</b>
            <span>{t("statNames")}</span>
          </div>
          <div className="fq-kpi">
            <b>{n(d.names.occurrences)}</b>
            <span>{t("statNameOccurrences", { n: n(d.names.singles) })}</span>
          </div>
          <div className="fq-kpi fq-kpi--alt">
            <b className="fq-root" dir="rtl" lang="ar">{topName.bare}</b>
            <span>{t("statTopName", { n: n(topName.count) })}</span>
          </div>
          <div className="fq-kpi">
            <b className="fq-root" dir="rtl" lang="ar">{widestName.bare}</b>
            <span>{t("statWidestName", { n: n(widestName.surahs) })}</span>
          </div>
        </div>

        <div className="fq-card fq-card--table">
          <table className="fq-table fq-table--board">
            <caption className="fq-sr">{t("namesHeading")}</caption>
            <thead>
              <tr>
                <th scope="col" className="fq-num">{t("colRank")}</th>
                <th scope="col">{t("colName")}</th>
                <th scope="col" className="fq-hide-sm" />
                <th scope="col">{t("colMeans")}</th>
                <th scope="col" className="fq-num">{t("colCount")}</th>
                <th scope="col" className="fq-num fq-hide-sm">{t("colSurahs")}</th>
                <th scope="col" className="fq-num fq-hide-sm">{t("colVerses")}</th>
                <th scope="col" className="fq-hide-sm" />
              </tr>
            </thead>
            <tbody>
              {d.names.entries.map((e) => (
                <tr key={e.bare}>
                  <td className="fq-num fq-dim">{n(e.rank)}</td>
                  <td className="fq-root" dir="rtl" lang="ar">
                    {e.bare}
                    {e.phrase ? <span className="fq-phrase" title={t("phraseNote")}>{t("phraseTag")}</span> : null}
                  </td>
                  <td className="fq-translit fq-hide-sm" dir={CHART_DIR}>{e.translit}</td>
                  {/* Name glosses are English-only (lib/data/nameGlosses.ts has
                      `en` + `translit`, no Arabic), so this cell is ltr in both
                      locales and the ar column header says so. */}
                  <td className="fq-gloss" dir="ltr" lang="en">
                    {e.gloss ?? <span className="fq-dim">{t("noGloss")}</span>}
                  </td>
                  <td className="fq-num">{n(e.count)}</td>
                  <td className="fq-num fq-dim fq-hide-sm">{n(e.surahs)}</td>
                  <td className="fq-num fq-dim fq-hide-sm">{n(e.verses)}</td>
                  <td className="fq-barcell fq-hide-sm">
                    <span className="fq-bar fq-bar--name" style={{ width: `${((e.count / topName.count) * 100).toFixed(2)}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fq-note">{t("phraseNote")}</p>
      </section>

      </details>

      {/* Method note only. The Kais Dukes / Quranic Arabic Corpus credit is a
          standing rule on every page, but AppWorkspaceShell already renders
          the site footer that carries it — repeating it here would print the
          same attribution twice within one screen. */}
      <p className="fq-source">{t("source")}</p>
    </AppWorkspaceShell>
  );
}
