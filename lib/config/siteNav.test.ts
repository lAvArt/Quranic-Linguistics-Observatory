import { describe, expect, it } from "vitest";
import { chartPlace, readingPlace, siteNavAt, siteNavHref } from "@/lib/config/siteNav";

describe("site navigation", () => {
  it("opens the Quran where the reader stopped, or at al-Fatiha", () => {
    expect(siteNavHref("quran", {})).toBe("/?viz=dependency-tree&surah=1");
    expect(siteNavHref("quran", { read: { surah: 2, ayah: 255 } })).toBe("/?viz=dependency-tree&surah=2&ayah=255");
    expect(siteNavHref("quran", { read: { surah: 18 } })).toBe("/?viz=dependency-tree&surah=18");
  });

  it("ignores a stored place that does not exist", () => {
    expect(readingPlace({ read: { surah: 115, ayah: 1 } })).toEqual({ surah: 1 });
    expect(readingPlace({ read: { surah: 1, ayah: 8 } })).toEqual({ surah: 1 });
    expect(chartPlace({ chart: "gone" as never })).toBe("surah-distribution");
    expect(chartPlace({ chart: "dependency-tree" })).toBe("surah-distribution");
    expect(chartPlace({ chart: "radial-sura" })).toBe("radial-sura");
  });

  it("knows which destination an address belongs to", () => {
    expect(siteNavAt("/", null)).toBeNull();
    expect(siteNavAt("/", "dependency-tree")).toBe("quran");
    expect(siteNavAt("/", "radial-sura")).toBe("explore");
    expect(siteNavAt("/search", null)).toBe("search");
    expect(siteNavAt("/searching", null)).toBeNull();
  });
});
