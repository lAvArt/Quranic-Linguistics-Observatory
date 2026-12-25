"use client";

import { useTranslations } from "next-intl";
import Provenance from "@/components/rijal/Provenance";
import type { Card, Id, PathResponse, Prov, RecordedChain, Source } from "@/lib/rijal/types";

interface ChainViewProps {
  data: PathResponse;
  sources: Source[];
  onRecenter: (id: Id) => void;
}

/**
 * How two narrators are connected. A chain the data records and a path worked
 * out from separate links are different claims, so they never share a heading,
 * and the computed one always carries its disclaimer.
 */
export default function ChainView({ data, sources, onRecenter }: ChainViewProps) {
  const t = useTranslations("Rijal");
  const ends = new Set([data.from.id, data.to.id]);

  const line = (nodes: Card[], gaps: RecordedChain["gapsAfter"], linkProv: Prov[][] = []) => (
    <ol className="rj-chain">
      {nodes.map((card, index) => (
        <li key={`${card.id}${index}`}>
          <button type="button" className={ends.has(card.id) ? "is-end" : undefined} onClick={() => onRecenter(card.id)}>
            <span dir="auto">{card.display}</span>
          </button>
          {linkProv[index] && <Provenance prov={linkProv[index]} sources={sources} />}
          {gaps.filter((g) => g.index === index).map((gap, i) => (
            <p key={i} className="rj-gap">
              <strong>{t("path.gap")}</strong> <q dir="auto">{gap.claim.raw}</q>
              <Provenance prov={gap.claim.prov} sources={sources} />
            </p>
          ))}
        </li>
      ))}
    </ol>
  );

  if (data.chains.length > 0) {
    return (
      <>
        <h3>{t("path.recorded", { count: data.chainTotal })}</h3>
        {data.chainTotal > data.chains.length && <p className="rj-note">{t("path.shown", { shown: data.chains.length })}</p>}
        {data.chains.map((chain) => (
          <article key={chain.id}>
            <p className="rj-note">{t("path.direction")}</p>
            {line(chain.nodes, chain.gapsAfter)}
            <Provenance prov={chain.prov} sources={sources} />
          </article>
        ))}
      </>
    );
  }
  if (data.computed?.status === "found") {
    return (
      <>
        <h3>{t("path.computed")}</h3>
        <p className="rj-disclaimer">{t("path.notIsnad")}</p>
        <p className="rj-note">{t("path.direction")}</p>
        {line(data.computed.nodes, [], data.computed.links.map((l) => l.prov))}
      </>
    );
  }
  return <p>{t(data.computed?.status === "limit" ? "path.limit" : "path.none")}</p>;
}
