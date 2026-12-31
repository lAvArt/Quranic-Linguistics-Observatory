"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { useAuth } from "@/lib/context/AuthContext";
import { useAccessibleDialog } from "@/lib/hooks/useAccessibleDialog";
import type { CorrectionTarget } from "@/lib/corrections/types";
import { CorrectionForm } from "./CorrectionForm";
import "./corrections.css";

/**
 * The button that stands beside one fact on the map. Show it only where the server
 * found `correctionsEnabled()`: the routes behind it answer 404 otherwise.
 */
export function SuggestCorrection({ target, label }: { target: CorrectionTarget; label?: string }) {
    const t = useTranslations("Corrections");
    const [open, setOpen] = useState(false);
    const close = useCallback(() => setOpen(false), []);
    return (
        <>
            <button type="button" className="corr-suggest" onClick={() => setOpen(true)} title={t("suggest")}
                aria-label={`${t("suggest")}: ${t(`fields.${target.field}`)}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                {label ? <span>{label}</span> : null}
            </button>
            {open ? <SuggestDialog target={target} onClose={close} /> : null}
        </>
    );
}

function SuggestDialog({ target, onClose }: { target: CorrectionTarget; onClose: () => void }) {
    const t = useTranslations("Corrections");
    const locale = useLocale();
    const { user, loading } = useAuth();
    const [sent, setSent] = useState(false);
    const { dialogRef } = useAccessibleDialog(true, onClose);

    useEffect(() => {
        if (sent) dialogRef.current?.focus();
    }, [sent, dialogRef]);

    // A click beside the dialog does not close it: that would lose what was typed.
    return createPortal(
        <div className="dialog-overlay ui-theme-scope" dir={locale === "ar" ? "rtl" : "ltr"}>
            <div className="dialog-panel corr-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="corr-dialog-title" tabIndex={-1}>
                <header className="corr-dialog-head">
                    <h2 id="corr-dialog-title">{t("suggest")}</h2>
                    <button type="button" className="corr-close" onClick={onClose} aria-label={t("close")}>×</button>
                </header>
                {sent ? (
                    <div role="status">
                        <p className="ui-message ui-message-success">{t("sent")}</p>
                        <p><Link href="/corrections" className="corr-link">{t("tabs.mine")}</Link></p>
                    </div>
                ) : loading ? <p>{t("loading")}</p> : user ? (
                    <CorrectionForm target={target} onSent={() => setSent(true)} />
                ) : (
                    <SignInFirst />
                )}
            </div>
        </div>,
        document.body
    );
}

export function SignInFirst() {
    const t = useTranslations("Corrections");
    return (
        <div className="corr-empty">
            <p>{t("signInFirst")}</p>
            <Link href="/auth/login" className="ui-btn ui-btn-primary corr-link-button">{t("signIn")}</Link>
        </div>
    );
}
