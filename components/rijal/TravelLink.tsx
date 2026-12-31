"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { journeyFile } from "@/components/rijal/journey/files";
import type { Traveller } from "@/lib/rijal/journey";

/** The way from a record to the journey of that life, shown only where there is one. */
export default function TravelLink({ id }: { id: string }) {
  const t = useTranslations("Rijal");
  const lang = useLocale() === "ar" ? "ar" : "en";
  const [travels, setTravels] = useState<Set<string> | null>(null);
  useEffect(() => {
    let gone = false;
    journeyFile<Traveller[]>("people").then((all) => { if (!gone) setTravels(new Set(all.map((p) => p[0]))); }, () => {});
    return () => { gone = true; };
  }, []);
  return travels?.has(id) ? <a className="rj-chip" href={`/${lang}/rijal/journey?who=${encodeURIComponent(id)}`}>{t("journey.open")}</a> : null;
}
