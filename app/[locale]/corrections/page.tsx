import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CorrectionsHub } from "@/components/corrections/CorrectionsHub";
import { correctionsEnabled } from "@/lib/corrections/access";
import { targetFromParams } from "@/lib/corrections/link";

type Props = {
    params: Promise<{ locale: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale, namespace: "Corrections" });
    return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function CorrectionsPage({ searchParams }: Props) {
    // Reading the address makes this a request-time page, so the switch is read
    // when someone asks and not when the site was built.
    const query = await searchParams;
    if (!correctionsEnabled()) notFound();
    return <CorrectionsHub target={targetFromParams(query)} />;
}
