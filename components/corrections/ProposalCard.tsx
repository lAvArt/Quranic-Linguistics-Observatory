"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { describeValue, sourceName } from "@/lib/corrections/describe";
import type { Proposal } from "@/lib/corrections/types";

const TONE: Record<string, string> = { accepted: "corr-pill-good", found: "corr-pill-good", rejected: "corr-pill-bad", not_found: "corr-pill-bad", no_record: "corr-pill-bad" };

export function Pill({ kind, value }: { kind: "status" | "check"; value: string }) {
    const t = useTranslations("Corrections");
    return <span className={`ui-state-pill corr-pill ${TONE[value] ?? ""}`}>{t(`${kind}.${value}`)}</span>;
}

/** What the check wrote: read with care, it is free-form in the table. */
function readDetail(detail: unknown) {
    const d = (typeof detail === "object" && detail !== null ? detail : {}) as Record<string, unknown>;
    const word = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
    return { volume: word(d.volume), page: word(d.page), stale: d.stale === true, elsewhere: d.elsewhere === true, inEntry: d.in_entry === true };
}

/** One proposal: shown value, proposed value, quote and check side by side. */
export function ProposalCard({ proposal: p, children }: { proposal: Proposal; children?: ReactNode }) {
    const t = useTranslations("Corrections");
    const locale = useLocale();
    const check = readDetail(p.check_detail);
    const place = (volume: string, page: string) => [volume && t("vol", { volume }), page && t("pg", { page })].filter(Boolean).join(locale === "ar" ? "، " : ", ");
    const where = place(p.volume, p.page);
    const book = sourceName(p.source_key, p.source_title, locale);

    return (
        <article className="ui-card corr-card" data-status={p.status}>
            <header className="corr-card-head">
                <div>
                    <h3 dir="auto">{p.record_label || p.record_id}</h3>
                    <p className="corr-meta">
                        {t(`fields.${p.field}`)} · {t(`actions.${p.action}`)} · <time dateTime={p.created_at}>{new Date(p.created_at).toLocaleDateString(locale === "ar" ? "ar" : "en", { dateStyle: "medium" })}</time> · <bdi className="corr-id">{p.record_id}</bdi>
                    </p>
                </div>
                <Pill kind="status" value={p.status} />
            </header>

            {p.action !== "flag" ? (
                <div className="corr-compare">
                    <div>
                        <span className="corr-label">{t("shown")}</span>
                        <p dir="auto" className={p.action === "remove" || p.action === "change" ? "corr-old" : ""}>{describeValue(p.field, p.current_value, t) || t("nothing")}</p>
                    </div>
                    <div>
                        <span className="corr-label">{t("proposed")}</span>
                        <p dir="auto" className="corr-new">{p.action === "remove" ? t("removed") : describeValue(p.field, p.proposed_value, t)}</p>
                    </div>
                </div>
            ) : null}

            {p.quote ? (
                <figure className="corr-quote">
                    <blockquote dir="auto">{p.quote}</blockquote>
                    <figcaption><bdi>{book}</bdi>{where ? <> · {where}</> : null}</figcaption>
                </figure>
            ) : null}
            {p.reason ? <p className="corr-reason" dir="auto">{p.reason}</p> : null}

            {p.action !== "flag" ? (
                <p className="corr-meta corr-checkline">
                    <Pill kind="check" value={p.check_result} />
                    {p.check_result === "found" && (check.volume || check.page) ? <span>{t(check.elsewhere ? "foundElsewhere" : "foundAt", { where: place(check.volume, check.page) })}</span> : null}
                    {p.check_result === "found" ? <span className={check.inEntry ? "" : "corr-warn"}>{t(check.inEntry ? "inEntry" : "notInEntry")}</span> : null}
                    {check.stale ? <span className="corr-warn">{t("stale")}</span> : null}
                    {p.released_in ? <span>{t("releasedIn", { release: p.released_in })}</span> : null}
                </p>
            ) : null}
            {children}
        </article>
    );
}
