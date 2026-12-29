"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import AppWorkspaceShell from "@/components/ui/AppWorkspaceShell";
import { useAuth } from "@/lib/context/AuthContext";
import type { Me, OwnProposal } from "@/lib/corrections/types";
import { CorrectionForm } from "./CorrectionForm";
import { ProposalCard } from "./ProposalCard";
import { percent, ReviewQueue, type FormTarget } from "./ReviewQueue";
import { SignInFirst } from "./SuggestCorrection";
import "./corrections.css";

type Tab = "new" | "mine" | "queue";

export function CorrectionsHub({ target: linked }: { target: FormTarget | null }) {
    const t = useTranslations("Corrections");
    const { user, loading } = useAuth();
    const [target, setTarget] = useState<FormTarget | null>(linked);
    const [tab, setTab] = useState<Tab>(linked ? "new" : "mine");
    const [me, setMe] = useState<Me | null>(null);
    const [proposals, setProposals] = useState<OwnProposal[]>([]);
    const [failure, setFailure] = useState<string | null>(null);
    const [notice, setNotice] = useState(false);
    const userId = user?.id;

    const load = useCallback(async () => {
        try {
            const response = await fetch("/api/corrections");
            const body = await response.json().catch(() => ({}));
            if (!response.ok) return setFailure(body.error ?? "unavailable");
            setMe(body.me);
            setProposals(body.proposals);
            setFailure(null);
        } catch {
            setFailure("unavailable");
        }
    }, []);

    useEffect(() => {
        if (userId) void load();
    }, [userId, load]);

    async function withdraw(id: string) {
        const response = await fetch(`/api/corrections/${id}`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "withdraw" }),
        }).catch(() => null);
        if (response?.ok) return load();
        const body = await response?.json().catch(() => ({}));
        setFailure(body?.error ?? "unavailable");
    }

    const tabs: Tab[] = [...(target ? (["new"] as const) : []), "mine", ...(me?.reviewer ? (["queue"] as const) : [])];

    return (
        <AppWorkspaceShell kicker={t("kicker")} title={t("title")} description={t("description")} compact panelWidth="wide" backgroundVariant="study"
            status={me ? <span className="ui-pill">{me.maintainer ? t("maintainer") : t("trust", { trust: percent(me.trust) })}</span> : undefined}>
            {loading ? <p>{t("loading")}</p> : !user ? <SignInFirst /> : (
                <>
                    {tabs.length > 1 ? (
                        <div className="corr-choice corr-tabs" role="group" aria-label={t("title")}>
                            {tabs.map((x) => (
                                <button key={x} type="button" className={`ui-tab ${x === tab ? "active" : ""}`} aria-pressed={x === tab} onClick={() => { setTab(x); setNotice(false); }}>{t(`tabs.${x}`)}</button>
                            ))}
                        </div>
                    ) : null}
                    {notice ? <p className="ui-message ui-message-success" role="status">{t("sent")}</p> : null}
                    {failure ? <p className="ui-message ui-message-error" role="alert">{t(`failure.${failure}`)}</p> : null}
                    {me && !me.may_submit ? <p className="ui-message">{t("failure.closed")}</p> : null}

                    {tab === "new" && target ? (
                        <CorrectionForm key={`${target.recordId}-${target.field ?? ""}`} target={target}
                            onSent={() => { setTarget(null); setTab("mine"); setNotice(true); void load(); }} />
                    ) : null}
                    {tab === "queue" && me?.reviewer ? <ReviewQueue me={me} onWrite={(next) => { setTarget(next); setTab("new"); }} /> : null}
                    {tab === "mine" && me ? (
                        proposals.length ? (
                            <div className="corr-list">
                                {proposals.map((p) => (
                                    <ProposalCard key={p.id} proposal={p}>
                                        {p.decision?.note ? <p className="corr-answer" dir="auto"><strong>{t("answer")}</strong> {p.decision.note}</p> : null}
                                        {p.status === "open" ? (
                                            <div className="ui-card-actions"><button type="button" className="ui-btn ui-btn-ghost" onClick={() => withdraw(p.id)}>{t("withdraw")}</button></div>
                                        ) : null}
                                    </ProposalCard>
                                ))}
                            </div>
                        ) : <p className="corr-empty">{t("mineEmpty")}</p>
                    ) : null}
                </>
            )}
        </AppWorkspaceShell>
    );
}
