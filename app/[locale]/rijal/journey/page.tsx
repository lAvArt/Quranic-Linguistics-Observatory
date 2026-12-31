import { promises as fs } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { Bodoni_Moda, Markazi_Text, Newsreader } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import JourneyExperience from "@/components/rijal/journey/JourneyExperience";
import type { Books } from "@/components/rijal/journey/words";
import { readJourneyFile, rijalMode } from "@/lib/rijal/access";
import ar from "@/messages/rijal/journey.ar.json";
import diveAr from "@/messages/rijal/journey-dive.ar.json";
import diveEn from "@/messages/rijal/journey-dive.en.json";
import en from "@/messages/rijal/journey.en.json";
import gameAr from "@/messages/rijal/journey-game.ar.json";
import gameEn from "@/messages/rijal/journey-game.en.json";

// Tall figures and letters for the latin side, a narrow clear hand for the Arabic.
const latin = Bodoni_Moda({ subsets: ["latin", "latin-ext"], variable: "--jr-latin", display: "swap", adjustFontFallback: false });
const text = Newsreader({ subsets: ["latin", "latin-ext"], variable: "--jr-text", display: "swap", adjustFontFallback: false });
const arabic = Markazi_Text({ subsets: ["arabic"], variable: "--jr-arabic", display: "swap", adjustFontFallback: false });

/** A narrator's life as a journey over the land he crossed. Gated and unlisted exactly as /rijal is. */

const copyFor = (locale: string) => (locale === "ar" ? ar : en);

/** What the books are called, for the line under a quote. Only the pipeline's export has them. */
async function bookNames(lang: "ar" | "en"): Promise<Books> {
  try {
    const all = JSON.parse(await fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "data/rijal/local/export/sources.json"), "utf8")) as Record<string, Record<string, string | undefined>>;
    const end = lang === "ar" ? "" : "_lat";
    return Object.fromEntries(Object.entries(all).map(([key, s]) => [key, [s[`title${end}`] ?? s.title ?? "", s[`author_short${end}`] ?? s.author_short ?? ""]]));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  await connection();
  const robots = { index: false, follow: false, googleBot: { index: false, follow: false } };
  return rijalMode() === "off" ? { robots } : { title: copyFor(locale).metaTitle, robots, alternates: { languages: {} } };
}

type Asked = Record<"who" | "at" | "choose", string | string[] | undefined>;

export default async function JourneyPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Asked> }) {
  await connection();
  const mode = rijalMode();
  if (mode === "off") notFound();
  const { locale } = await params;
  const lang = locale === "ar" ? "ar" : "en";
  const first = mode === "fixture" ? "fx-traveller" : "tk-5059";
  const { who = first, at, choose } = await searchParams;
  // The other files in that folder are not people.
  const missing = typeof who !== "string" || /^(world|people|at-\d+)$/.test(who) || !(await readJourneyFile(who));
  return (
    <NextIntlClientProvider locale={lang} messages={lang === "ar" ? { Journey: ar, Dive: diveAr, Game: gameAr } : { Journey: en, Dive: diveEn, Game: gameEn }}>
      <JourneyExperience
        className={`${latin.variable} ${text.variable} ${arabic.variable}`} lang={lang} person={missing ? first : who} missing={missing} invented={mode === "fixture"} books={mode === "export" ? await bookNames(lang) : {}}
        at={typeof at === "string" && /^\d{1,3}$/.test(at) ? Number(at) : null} choosing={missing || choose !== undefined}
      />
    </NextIntlClientProvider>
  );
}
