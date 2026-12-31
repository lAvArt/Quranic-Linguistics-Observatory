import provinces from "./provinces.json";

/** The provinces of the early geographers as al-Thurayya groups its towns, each with its colour on the map. */
export type Province = { color: string; ar: string; en: string };

const NONE: Province = { color: "#8fb0b8", ar: "", en: "" };

export const provinceOf = (code: string | undefined): Province => (provinces as Record<string, Province>)[code ?? ""] ?? NONE;
