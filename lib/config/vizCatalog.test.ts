import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ar from "@/messages/ar.json";
import { MISSIONS } from "@/lib/config/missions";
import { RETIRED_VIEWS, VIZ_CATALOG, VIZ_GROUPS, listedViews, vizCatalogEntry } from "@/lib/config/vizCatalog";
import { VIZ_EXPLAINERS } from "@/lib/config/vizExplainers";
import { ALL_VIZ_MODES, renderableVizMode } from "@/lib/hooks/useVizModeState";

describe("viz catalog", () => {
  it("holds every renderable mode exactly once", () => {
    const modes = VIZ_CATALOG.map((entry) => entry.mode);
    expect(new Set(modes).size).toBe(modes.length);
    expect([...ALL_VIZ_MODES].sort()).toEqual([...modes].sort());
    // The explainers are written per rendered view, so they are an
    // independent list of what exists.
    expect(modes.filter((mode) => !VIZ_EXPLAINERS[mode])).toEqual([]);
  });

  it("sends a retired view's links to the view that took its place", () => {
    expect(renderableVizMode("arc-flow")).toBe("root-network");
    expect(renderableVizMode("radial-sura")).toBe("radial-sura");
    expect(renderableVizMode("no-such-view")).toBeNull();
    expect(renderableVizMode("constructor")).toBeNull();
    for (const [old, now] of Object.entries(RETIRED_VIEWS)) {
      expect(VIZ_CATALOG.map((entry) => entry.mode as string)).not.toContain(old);
      expect(VIZ_CATALOG.map((entry) => entry.mode as string)).toContain(now);
    }
  });

  it("lists eight views and keeps one reachable by link only", () => {
    expect(VIZ_CATALOG.filter((entry) => !entry.listed).map((entry) => entry.mode)).toEqual(["knowledge-graph"]);
    expect(VIZ_GROUPS.flatMap((group) => listedViews(group))).toHaveLength(8);
  });

  it.each([["ar", ar], ["en", en]] as const)("names every view and asks its question in %s", (_locale, messages) => {
    const copy = messages.VizCatalog as unknown as Record<string, { name: string; question: string } | undefined>;
    for (const { mode } of VIZ_CATALOG) {
      expect(copy[mode]?.name, mode).toBeTruthy();
      expect(copy[mode]?.question, mode).toMatch(/[?؟]$/);
    }
    const names = VIZ_CATALOG.map(({ mode }) => copy[mode]?.name);
    expect(new Set(names).size).toBe(names.length);
    for (const group of VIZ_GROUPS) expect(messages.VizCatalog.group[group]).toBeTruthy();
  });

  it("only points missions at views it knows", () => {
    for (const mission of MISSIONS) expect(vizCatalogEntry(mission.vizMode), mission.intent).toBeDefined();
  });
});
