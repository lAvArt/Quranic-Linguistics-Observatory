"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { CorrectionTarget, Decision, FactValue, Field, Me, QueueItem } from "@/lib/corrections/types";
import { FIELDS } from "@/lib/corrections/types";
import { LIMITS } from "@/lib/corrections/validate";
import { ProposalCard } from "./ProposalCard";

type View = "open" | "cases" | "accepted" | "rejected";
const VIEWS: Record<View, string> = {
    open: "status=open&origin=user", cases: "status=open&origin=review", accepted: "status=accepted&origin=user", rejected: "status=rejected&origin=user",
};

export type FormTarget = Omit<CorrectionTarget, "field"> & { field?: Field };

export function ReviewQueue({ me, onWrite }: { me: Me; onWrite: (target: FormTarget) => void }) {
    const t = useTranslations("Corrections");
    const [view, setView] = useState<View>("open");
    const [offset, setOffset] = useState(0);
    const [round, setRound] = useState(0);
    const [state, setState] = useState<{ items: QueueItem[]; total: number; pageSize: number; failure: string | null; loading: boolean }>(
        { items: [], total: 0, pageSize: 25, failure: null, loading: true });

    useEffect(() => {
        const stop = new AbortController();
        setState((s) => ({ ...s, loading: true }));
        fetch(`/api/corrections/queue?${VIEWS[view]}&offset=${offset}`, { signal: stop.signal })
            .then(async (r) => {
                const body = await r.json().catch(() => ({}));
                if (!r.ok) setState((s) => ({ ...s, items: [], total: 0, loading: false, failure: body.error ?? "unavailable" }));
                // the last of a page was decided: go back to where there is something
                else if (!body.items.length && offset > 0) setOffset(0);
                else setState({ items: body.items, total: body.total, pageSize: body.pageSize, failure: null, loading: false });
            })
            .catch(() => { if (!stop.signal.aborted) setState((s) => ({ ...s, loading: false, failure: "unavailable" })); });
        return () => stop.abort();
    }, [view, offset, round]);

    const reload = useCallback(() => setRound((n) => n + 1), []);
    const show = (v: View) => { setView(v); setOffset(0); };

    return (
        <section aria-busy={state.loading}>
            {me.maintainer ? (
                <div className="corr-choice corr-views" role="group" aria-label={t("tabs.queue")}>
                    {(Object.keys(VIEWS) as View[]).map((v) => (
                        <button key={v} type="button" className={`ui-tab ${v === view ? "active" : ""}`} aria-pressed={v === view} onClick={() => show(v)}>{t(`views.${v}`)}</button>
                    ))}
                </div>
            ) : <p className="corr-hint">{t("reviewerHint")}</p>}

            {state.failure ? <p className="ui-message ui-message-error" role="alert">{t(`failure.${state.failure}`)}</p> : null}
            {!state.loading && !state.failure && !state.items.length ? <p className="corr-empty">{t("queueEmpty")}</p> : null}

            <div className="corr-list">
                {state.items.map((item) => (
                    <ProposalCard key={item.id} proposal={item}>
                        {item.action !== "flag" ? <Voices item={item} maintainer={me.maintainer} /> : null}
                        {item.decision_note || item.decided_by ? (
                            <p className="corr-meta" dir="auto">{item.decided_by ? <strong>{item.decided_by}</strong> : null} {item.decision_note}</p>
                        ) : null}
                        {me.maintainer ? <DecideBar item={item} onDone={reload} onWrite={onWrite} /> : <VoteBar item={item} onDone={reload} />}
                    </ProposalCard>
                ))}
            </div>

            {state.total > state.pageSize ? (
                <nav className="corr-pages" aria-label={t("pages")}>
                    <button type="button" className="ui-btn ui-btn-ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - state.pageSize))}>{t("previous")}</button>
                    <span>{t("range", { from: String(offset + 1), to: String(Math.min(offset + state.pageSize, state.total)), total: String(state.total) })}</span>
                    <button type="button" className="ui-btn ui-btn-ghost" disabled={offset + state.pageSize >= state.total} onClick={() => setOffset(offset + state.pageSize)}>{t("next")}</button>
                </nav>
            ) : null}
        </section>
    );
}

function Voices({ item, maintainer }: { item: QueueItem; maintainer: boolean }) {
    const t = useTranslations("Corrections");
    return (
        <p className="corr-meta">
            {item.own ? t("ownProposal") : item.author_trust !== null ? t("authorTrust", { trust: percent(item.author_trust) }) : t("authorGone")}
            {maintainer ? <> · {t("votes", { yes: String(item.votes_for ?? 0), no: String(item.votes_against ?? 0) })}</> : null}
        </p>
    );
}

export function percent(trust: number | string): string {
    return `${Math.round(Number(trust) * 100)}%`;
}

async function act(id: string, body: unknown): Promise<string | null> {
    try {
        const response = await fetch(`/api/corrections/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (response.ok) return null;
        return ((await response.json().catch(() => ({}))) as { error?: string }).error ?? "unavailable";
    } catch {
        return "unavailable";
    }
}

function useAct(id: string, onDone: () => void) {
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const run = async (body: unknown) => {
        setBusy(true);
        const problem = await act(id, body);
        setBusy(false);
        setFailure(problem);
        if (!problem) onDone();
    };
    return { busy, failure, run };
}

function DecideBar({ item, onDone, onWrite }: { item: QueueItem; onDone: () => void; onWrite: (target: FormTarget) => void }) {
    const t = useTranslations("Corrections");
    const [note, setNote] = useState("");
    const { busy, failure, run } = useAct(item.id, onDone);
    const decide = (decision: Decision) => run({ op: "decide", decision, note });
    const isOpen = item.status === "open";
    const flag = item.action === "flag";

    return (
        <div className="corr-decide">
            <label className="ui-field">
                {t(flag ? "note" : isOpen && item.check_result === "found" ? "noteToRefuse" : "noteNeeded")}
                <textarea className="ui-input" rows={1} dir="auto" maxLength={LIMITS.note} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="ui-card-actions">
                {!isOpen ? <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={() => decide("reopened")}>{t("decide.reopened")}</button>
                    : flag ? (
                        <>
                            <button type="button" className="ui-btn ui-btn-primary" onClick={() => onWrite({
                                recordId: item.record_id, recordLabel: item.record_label,
                                field: FIELDS.includes(item.field as Field) ? (item.field as Field) : undefined,
                                value: (item.current_value as FactValue | null) ?? undefined,
                            })}>{t("writeCorrection")}</button>
                            <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={() => decide("closed")}>{t("decide.closed")}</button>
                        </>
                    ) : (
                        <>
                            <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => decide("accepted")}>{t("decide.accepted")}</button>
                            <button type="button" className="ui-btn ui-btn-danger" disabled={busy} onClick={() => decide("rejected")}>{t("decide.rejected")}</button>
                        </>
                    )}
            </div>
            {failure ? <p className="ui-message ui-message-error" role="alert">{t(`failure.${failure}`)}</p> : null}
        </div>
    );
}

function VoteBar({ item, onDone }: { item: QueueItem; onDone: () => void }) {
    const t = useTranslations("Corrections");
    const { busy, failure, run } = useAct(item.id, onDone);
    return (
        <div className="corr-decide">
            <div className="ui-card-actions">
                {([true, false] as const).map((agree) => (
                    <button key={String(agree)} type="button" className={`ui-btn ${item.my_vote === agree ? "ui-btn-primary" : "ui-btn-ghost"}`} aria-pressed={item.my_vote === agree}
                        disabled={busy} onClick={() => run({ op: "vote", agree })}>{t(agree ? "agree" : "disagree")}</button>
                ))}
            </div>
            {failure ? <p className="ui-message ui-message-error" role="alert">{t(`failure.${failure}`)}</p> : null}
        </div>
    );
}
