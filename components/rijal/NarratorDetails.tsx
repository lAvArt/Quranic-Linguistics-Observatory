"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import Provenance from "@/components/rijal/Provenance";
import type { Claim, MetaResponse, NarratorResponse, Neighbour, Opinion } from "@/lib/rijal/types";

interface NarratorDetailsProps {
  data: NarratorResponse;
  meta: MetaResponse;
  /** The link that put this narrator on the map. */
  relation?: { name: string; link: Neighbour["link"] };
  actions?: ReactNode;
  /** The page already has the name as its heading. */
  nameless?: boolean;
}

export default function NarratorDetails({ data, meta, relation, actions, nameless }: NarratorDetailsProps) {
  const t = useTranslations("Rijal");
  const { narrator, opinions } = data;
  const { sources } = meta;

  const passages = (texts: string[] | undefined) => texts && texts.length > 0 && (
    <details className="rj-quotes">
      <summary>{t("details.passages", { count: texts.length })}</summary>
      {texts.map((text) => <q key={text} lang="ar" dir="rtl">{text}</q>)}
    </details>
  );

  const claims = (items: (Claim & { label?: string })[], key: string) =>
    items.length === 0 ? (
      <p className="rj-missing">{t("notStated")}</p>
    ) : (
      <ul className="rj-claims">
        {items.map((claim, i) => (
          <li key={`${key}${i}`}>
            {claim.label && <span className="rj-label">{claim.label}</span>}
            <bdi>{claim.raw}</bdi>
            <Provenance prov={claim.prov} sources={sources} />
            {passages(claim.quotes)}
          </li>
        ))}
      </ul>
    );

  const quotes = (items: Opinion[]) => {
    const byCritic = new Map<string | null, Opinion[]>();
    for (const item of items) byCritic.set(item.critic, [...(byCritic.get(item.critic) ?? []), item]);
    return [...byCritic].map(([critic, said]) => (
      <div key={critic ?? ""} className="rj-critic">
        <h4>{critic === null ? t("details.noCritic") : <bdi>{critic}</bdi>}</h4>
        {said.some((item) => item.ofSelf) && <p className="rj-warn">{t("details.ofSelf")}</p>}
        {said.some((item) => item.tooEarly) && <p className="rj-warn">{t("details.tooEarly")}</p>}
        {said.map((item) => (
          <blockquote key={item.id}>
            <p dir="auto">{item.text}</p>
            <Provenance prov={item.prov} sources={sources} />
            {passages(item.quotes)}
          </blockquote>
        ))}
      </div>
    ));
  };

  const said = opinions.filter((o) => o.kind === "opinion");
  const ranks = opinions.filter((o) => o.kind === "rank");

  return (
    <div className="rj-details">
      {!nameless && <p className="rj-details-name" dir="auto">{narrator.display}</p>}
      {data.card.homonymCount > 0 && <p className="rj-homonym">{t("card.homonyms", { count: data.card.homonymCount })}</p>}
      {narrator.needsReview && <p className="rj-warn">{t("details.needsReview")}</p>}
      {actions && <div className="rj-actions">{actions}</div>}

      {narrator.summary && (
        <section>
          <h3>{t("details.summary")}</h3>
          <p dir="auto">{narrator.summary.raw}</p>
          <p className="rj-note">{t("details.summaryNote")}</p>
        </section>
      )}

      {relation && (
        <section>
          <h3>{t("details.relation", { name: relation.name })}</h3>
          <p>
            {relation.link.statedBy.map((by) => t(`details.statedBy.${by}`)).join(t("listJoin"))}
            {relation.link.count !== undefined && <><br />{t("details.count", { count: relation.link.count })}</>}
            {relation.link.books !== undefined && t("details.books", { count: relation.link.books })}
          </p>
          {relation.link.uncertain && <p className="rj-warn">{t("details.uncertain")}</p>}
          {relation.link.datesConflict && <p className="rj-warn">{t("details.datesConflict")}</p>}
          <Provenance prov={relation.link.prov} sources={sources} />
        </section>
      )}

      <section>
        <h3>{t("details.opinions")}</h3>
        {new Set(said.map((o) => o.text)).size > 1 && <p className="rj-note">{t("details.several")}</p>}
        {said.length === 0 ? <p className="rj-missing">{t("notStated")}</p> : quotes(said)}
      </section>
      {ranks.length > 0 && (
        <section>
          <h3>{t("details.ranks")}</h3>
          {quotes(ranks)}
        </section>
      )}

      <section>
        <h3>{t("details.names")}</h3>
        {claims(narrator.names.map((n) => ({ ...n, label: t(`details.kind.${n.kind}`) })), "name")}
      </section>
      <section>
        <h3>{t("details.birth")}</h3>
        {claims(narrator.birth, "birth")}
      </section>
      <section>
        <h3>{t("details.death")}</h3>
        {claims(narrator.death, "death")}
      </section>
      {(meta.schemes.length > 0 || narrator.tabaqat.length > 0) && (
        <section>
          <h3>{t("details.tabaqat")}</h3>
          {claims(narrator.tabaqat.map((x) => ({ ...x, label: meta.schemes.find((s) => s.id === x.schemeId)?.label })), "tabaqa")}
        </section>
      )}
      {narrator.places.length > 0 && (
        <section>
          <h3>{t("details.places")}</h3>
          {claims(narrator.places.map((p) => ({ ...p, label: p.rel && t.has(`details.place.${p.rel}`) ? t(`details.place.${p.rel}`) : p.rel })), "place")}
        </section>
      )}
      {narrator.notes.length > 0 && (
        <section>
          <h3>{t("details.notes")}</h3>
          {claims(narrator.notes.map((n) => ({ ...n, label: n.topic })), "note")}
        </section>
      )}
      {narrator.foundIn && narrator.foundIn.length > 0 && (
        <section>
          <h3>{t("details.foundIn")}</h3>
          <Provenance prov={narrator.foundIn} sources={sources} />
        </section>
      )}
      <p className="rj-note">{t("details.id", { id: narrator.externalId })}</p>
    </div>
  );
}
