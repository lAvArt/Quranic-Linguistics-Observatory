import { useTranslations } from "next-intl";
import type { Prov, Source } from "@/lib/rijal/types";

/** More sources than this fold away behind their number. */
const SHOWN = 3;

/** Where a statement comes from. Rendered beside every fact, never collected into a footnote. */
export default function Provenance({ prov, sources }: { prov: Prov[]; sources: Source[] }) {
  const t = useTranslations("Rijal");
  const title = (id: string) => sources.find((s) => s.id === id)?.title ?? id;
  // Both ends of a link are often stated in one book; naming it twice says nothing more.
  const places = new Map<string, { at: Prov; records: string[] }>();
  for (const p of prov) {
    const key = JSON.stringify([p.sourceId, p.locator, p.via]);
    const place = places.get(key);
    if (place) place.records.push(p.recordRef);
    else places.set(key, { at: p, records: [p.recordRef] });
  }
  const cited = [...places].map(([key, { at, records }]) => (
    // The record references are for whoever checks the import, not for reading.
    <cite key={key} title={records.join("\n")}>
      <bdi>{title(at.sourceId)}</bdi>
      {at.locator && <>{t("listJoin")}<bdi>{at.locator}</bdi></>}
      {at.via && ` (${t("details.via", { source: title(at.via) })})`}
    </cite>
  ));
  if (cited.length <= SHOWN) return <span className="rj-prov">{cited}</span>;
  return (
    <details className="rj-prov">
      <summary>{t("details.sourceCount", { count: cited.length })}</summary>
      {cited}
    </details>
  );
}
