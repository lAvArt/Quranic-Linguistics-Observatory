import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { Stop } from "@/lib/rijal/journey";

/** Title and author of a book, by the first part of an entry's name. */
export type Books = Record<string, [title: string, author: string]>;

/** Everything the page says about a life, in the reader's language and right for a man or a woman. */
export function useWords(lang: "ar" | "en", female: boolean, townName: (id: string) => string, books: Books) {
  const t = useTranslations("Journey");
  return useMemo(() => {
    const say = (key: string, values?: Record<string, string | number>) => t(key, { g: female ? "f" : "m", ...values });
    return {
      say,
      /** A noun phrase, so that it fits a man and a woman alike. */
      title: (stop: Stop) => stop.title?.[lang] ?? (stop.kind ? say(`kind.${stop.kind}`, { place: townName(stop.place) }) : townName(stop.place)),
      /** Null when only the source speaks here: then its own words are the text. */
      text: (stop: Stop) => stop.text?.[lang] ?? null,
      life: (born: number | null, died: number) => (born && born < 0 ? say("life.before", { before: -born, died }) : born ? say("life.both", { born, died }) : say("life.died", { died })),
      /** "siyar-v12-171": the book, the volume and the entry. */
      from: (entry: string) => {
        const [, key, volume] = /^(\w+?)-v(\d+)-/.exec(entry) ?? [];
        const book = key && books[key];
        if (!book || !book[0]) return null;
        const [title, author] = book, parts = lang === "ar" ? [title, author] : [author, title];
        return [...parts, Number(volume) ? say("volume", { volume: Number(volume) }) : ""].filter(Boolean).join(lang === "ar" ? "، " : ", ");
      },
    };
  }, [lang, female, t, townName, books]);
}
export type Words = ReturnType<typeof useWords>;
