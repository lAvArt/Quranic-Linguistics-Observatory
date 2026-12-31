"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import sources from "@/lib/corrections/sources.json";
import { describeValue, isPlaceRelation, sourceOfEntry } from "@/lib/corrections/describe";
import { FIELDS, PLACE_RELATIONS, type CorrectionTarget, type FactValue, type Field, type PlaceRelation, type UserAction } from "@/lib/corrections/types";
import { actionsFor, LIMITS, parseProposal, type FieldErrors } from "@/lib/corrections/validate";
import "./corrections.css";

const OTHER = "__other";

interface CorrectionFormProps {
    /** Without a field the user chooses one (from a case of the queue). */
    target: Omit<CorrectionTarget, "field"> & { field?: Field };
    onSent: () => void;
}

export function CorrectionForm({ target, onSent }: CorrectionFormProps) {
    const t = useTranslations("Corrections");
    const locale = useLocale();
    const ids = useId();

    const [field, setField] = useState<Field>(target.field ?? "died");
    const current = target.field ? target.value : undefined;
    const allEntries = field === "person" && current && "entries" in current
        // the record is named after this one: it stays, the others can go
        ? current.entries.filter((entry) => entry !== target.recordId) : [];
    const actions = actionsFor(field, field !== "person" && current !== undefined);
    const [chosenAction, setAction] = useState<UserAction>(actions[0]);
    const action = actions.includes(chosenAction) ? chosenAction : actions[0];

    const [text, setText] = useState("");
    const [before, setBefore] = useState(false);
    const [relation, setRelation] = useState<PlaceRelation>(current && "rel" in current ? current.rel : "lived");
    const [entries, setEntries] = useState<string[]>([]);
    const [source, setSource] = useState(sourceOfEntry(target.source) ?? "");
    const [sourceTitle, setSourceTitle] = useState("");
    const [volume, setVolume] = useState("");
    const [page, setPage] = useState("");
    const [quote, setQuote] = useState("");
    const [reason, setReason] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [failure, setFailure] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const books = useMemo(() => {
        const name = (s: (typeof sources)[number]) => (locale === "ar" || !s.titleLat ? s.title : s.titleLat);
        return sources.map((s) => ({ key: s.key, label: name(s) })).sort((a, b) => a.label.localeCompare(b.label, locale === "ar" ? "ar" : "en"));
    }, [locale]);

    function proposedValue(): unknown {
        if (action === "remove") return null;
        switch (field) {
            case "born": case "died": {
                const digits = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
                return /^\d{1,4}$/.test(digits) ? { year: before ? -Number(digits) : Number(digits) } : null;
            }
            case "place": return { place: text, rel: relation };
            case "teacher": case "student": return { name: text };
            case "person": return { name: text, entries: allEntries.length ? entries : text2entries(entries[0] ?? "") };
            default: return { text };
        }
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        const body = {
            record_id: target.recordId,
            record_label: target.recordLabel,
            field,
            fact_source: target.source,
            action,
            current_value: field === "person" ? null : (current as FactValue | undefined) ?? null,
            proposed_value: proposedValue(),
            source_key: source && source !== OTHER ? source : null,
            source_title: source === OTHER ? sourceTitle : "",
            volume, page, quote, reason,
        };
        const parsed = parseProposal(body);
        setFailure(null);
        setErrors(parsed.ok ? {} : parsed.errors);
        if (!parsed.ok) {
            if (parsed.errors.body || parsed.errors.record || parsed.errors.field || parsed.errors.action || parsed.errors.current) setFailure("invalid");
            return;
        }
        setSending(true);
        try {
            const response = await fetch("/api/corrections", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            if (response.ok) return onSent();
            const answer = (await response.json().catch(() => ({}))) as { error?: string; fields?: FieldErrors };
            setErrors(answer.fields ?? {});
            setFailure(answer.error ?? "unavailable");
        } catch {
            setFailure("unavailable");
        } finally {
            setSending(false);
        }
    }

    const error = (key: keyof FieldErrors) =>
        errors[key] ? <span className="corr-error" id={`${ids}-${key}-error`} role="alert">{t(`errors.${key}.${errors[key]}`)}</span> : null;
    const described = (key: keyof FieldErrors) => ({ "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${ids}-${key}-error` : undefined });
    const isYear = field === "born" || field === "died";

    return (
        <form className="corr-form" onSubmit={submit} noValidate>
            <dl className="corr-facts">
                <div><dt>{t("person")}</dt><dd dir="auto">{target.recordLabel || target.recordId}</dd></div>
                {target.field ? <div><dt>{t("field")}</dt><dd>{t(`fields.${field}`)}</dd></div> : null}
                {current && field !== "person" ? <div><dt>{t("shown")}</dt><dd dir="auto">{describeValue(field, current, t)}</dd></div> : null}
            </dl>

            {!target.field ? (
                <label className="ui-field">
                    {t("field")}
                    <select value={field} onChange={(e) => setField(e.target.value as Field)}>
                        {FIELDS.map((f) => <option key={f} value={f}>{t(`fields.${f}`)}</option>)}
                    </select>
                </label>
            ) : null}

            {actions.length > 1 ? (
                <div className="corr-choice" role="group" aria-label={t("what")}>
                    {actions.map((a) => (
                        <button key={a} type="button" className={`ui-tab ${a === action ? "active" : ""}`} aria-pressed={a === action} onClick={() => setAction(a)}>
                            {t(`actions.${a}`)}
                        </button>
                    ))}
                </div>
            ) : null}

            {action !== "remove" ? (
                <>
                    {field === "person" ? (
                        <fieldset className="corr-entries">
                            <legend>{t("splitEntries")}</legend>
                            {allEntries.length ? allEntries.map((entry) => (
                                <label key={entry} className="corr-check">
                                    <input
                                        type="checkbox"
                                        checked={entries.includes(entry)}
                                        onChange={(e) => setEntries((have) => (e.target.checked ? [...have, entry] : have.filter((x) => x !== entry)))}
                                    />
                                    <bdi>{entry}</bdi>
                                </label>
                            )) : (
                                <textarea
                                    className="ui-input" rows={2} dir="ltr" aria-label={t("splitEntries")} placeholder="mizan-v06-7054"
                                    value={entries[0] ?? ""} onChange={(e) => setEntries([e.target.value])}
                                />
                            )}
                        </fieldset>
                    ) : null}
                    <label className="ui-field">
                        {t(field === "person" ? "splitName" : isYear ? "yearLabel" : field === "place" ? "placeLabel" : "correct")}
                        <input
                            className="ui-input" dir={isYear ? "ltr" : "auto"} inputMode={isYear ? "numeric" : undefined}
                            maxLength={isYear ? 4 : LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} {...described("value")}
                        />
                    </label>
                    {error("value")}
                    {isYear ? (
                        <label className="corr-check">
                            <input type="checkbox" checked={before} onChange={(e) => setBefore(e.target.checked)} />
                            {t("beforeHijra")}
                        </label>
                    ) : null}
                    {field === "place" ? (
                        <label className="ui-field">
                            {t("relation")}
                            <select value={relation} onChange={(e) => isPlaceRelation(e.target.value) && setRelation(e.target.value)}>
                                {PLACE_RELATIONS.map((r) => <option key={r} value={r}>{t(`relations.${r}`)}</option>)}
                            </select>
                        </label>
                    ) : null}
                </>
            ) : null}

            <label className="ui-field">
                {t("source")}
                <select value={source} onChange={(e) => setSource(e.target.value)} {...described("source")}>
                    <option value="">{t("chooseSource")}</option>
                    <option value={OTHER}>{t("otherSource")}</option>
                    {books.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
                </select>
            </label>
            {source === OTHER ? (
                <label className="ui-field">
                    {t("sourceTitle")}
                    <input className="ui-input" dir="auto" maxLength={LIMITS.title} value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} />
                </label>
            ) : null}
            {error("source")}

            <div className="corr-pair">
                <label className="ui-field">
                    {t("volume")}
                    <input className="ui-input" dir="ltr" maxLength={LIMITS.number} value={volume} onChange={(e) => setVolume(e.target.value)} />
                </label>
                <label className="ui-field">
                    {t("page")}
                    <input className="ui-input" dir="ltr" maxLength={LIMITS.number} value={page} onChange={(e) => setPage(e.target.value)} {...described("page")} />
                </label>
            </div>
            {error("page")}

            <label className="ui-field">
                {t("quote")}
                <textarea className="ui-input corr-quote-input" dir="auto" rows={3} maxLength={LIMITS.quote} value={quote} onChange={(e) => setQuote(e.target.value)} {...described("quote")} />
                <span className="corr-hint">{t("quoteHint")}</span>
            </label>
            {error("quote")}

            <label className="ui-field">
                {t("reason")}
                <textarea className="ui-input" dir="auto" rows={2} maxLength={LIMITS.reason} value={reason} onChange={(e) => setReason(e.target.value)} {...described("reason")} />
            </label>
            {error("reason")}

            {failure ? <p className="ui-message ui-message-error" role="alert">{t(`failure.${failure}`)}</p> : null}
            <button type="submit" className="ui-btn ui-btn-primary" disabled={sending}>{t(sending ? "sending" : "send")}</button>
            <p className="corr-hint">{t("promise")}</p>
        </form>
    );
}

function text2entries(text: string): string[] {
    return text.split(/[\s,،]+/).filter(Boolean);
}
