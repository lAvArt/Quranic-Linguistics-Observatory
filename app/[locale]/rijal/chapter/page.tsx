import type { Metadata } from "next";
import { Bodoni_Moda, Markazi_Text, Newsreader } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import ChapterExperience from "@/components/rijal/chapter/ChapterExperience";
import { rijalMode } from "@/lib/rijal/access";
import ar from "@/messages/rijal/chapter.ar.json";
import en from "@/messages/rijal/chapter.en.json";

const latin = Bodoni_Moda({ subsets: ["latin", "latin-ext"], variable: "--jr-latin", display: "swap", adjustFontFallback: false });
const text = Newsreader({ subsets: ["latin", "latin-ext"], variable: "--jr-text", display: "swap", adjustFontFallback: false });
const arabic = Markazi_Text({ subsets: ["arabic"], variable: "--jr-arabic", display: "swap", adjustFontFallback: false });

/** A chain of narrators to be found link by link. Gated and unlisted exactly as /rijal is. */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  await connection();
  const robots = { index: false, follow: false, googleBot: { index: false, follow: false } };
  return rijalMode() === "off" ? { robots } : { title: (locale === "ar" ? ar : en).meta, robots, alternates: { languages: {} } };
}

export default async function ChapterPage({ params }: { params: Promise<{ locale: string }> }) {
  await connection();
  if (rijalMode() === "off") notFound();
  const lang = (await params).locale === "ar" ? "ar" : "en";
  return (
    <NextIntlClientProvider locale={lang} messages={{ Chapter: lang === "ar" ? ar : en }}>
      <ChapterExperience className={`${latin.variable} ${text.variable} ${arabic.variable}`} lang={lang} />
    </NextIntlClientProvider>
  );
}
