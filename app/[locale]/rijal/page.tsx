import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import RijalExplorer from "@/components/rijal/RijalExplorer";
import AppWorkspaceShell from "@/components/ui/AppWorkspaceShell";
import { rijalMode } from "@/lib/rijal/access";
import ar from "@/messages/rijal/ar.json";
import en from "@/messages/rijal/en.json";

/**
 * The narrator map (علم الرجال). Unlisted: not in the sitemap, the navigation or
 * the journey rail, never indexed, and a 404 unless lib/rijal/access.ts says it
 * is on. Its copy stays out of messages/*.json because the layout sends that
 * whole catalogue to every page.
 */

const copyFor = (locale: string) => (locale === "ar" ? ar : en);

async function currentMode() {
  // Read per request: the build must not decide whether this page exists.
  await connection();
  return rijalMode();
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  // The layout asks for every child to be indexed, and notFound() leaves that tag
  // in place beside its own noindex, so this page has to say no itself.
  const robots = { index: false, follow: false, googleBot: { index: false, follow: false } };
  if ((await currentMode()) === "off") return { robots };
  const copy = copyFor(locale);
  return { title: copy.metaTitle, description: copy.metaDescription, robots, alternates: { languages: {} } };
}

export default async function RijalPage({ params }: { params: Promise<{ locale: string }> }) {
  const mode = await currentMode();
  if (mode === "off") notFound();
  const { locale } = await params;
  const copy = copyFor(locale);

  return (
    <AppWorkspaceShell kicker={copy.kicker} title={copy.title} description={copy.description} compact>
      {mode !== "static" && <p className="ui-message rj-banner" role="note">{mode === "fixture" ? copy.fixtureBanner : copy.draftBanner}</p>}
      <a className="rj-journey" href={`/${locale === "ar" ? "ar" : "en"}/rijal/journey?choose=1`}><b>{copy.journey.title}</b><span>{copy.journey.text}</span></a>
      <a className="rj-journey" href={`/${locale === "ar" ? "ar" : "en"}/rijal/chapter`}><b>{copy.chapter.title}</b><span>{copy.chapter.text}</span></a>
      <NextIntlClientProvider locale={locale === "ar" ? "ar" : "en"} messages={{ Rijal: copy }}>
        <RijalExplorer dir={locale === "ar" ? "rtl" : "ltr"} />
      </NextIntlClientProvider>
    </AppWorkspaceShell>
  );
}
