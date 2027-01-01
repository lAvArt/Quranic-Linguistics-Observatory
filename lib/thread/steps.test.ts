import { describe, expect, it } from "vitest";
import { VIZ_CATALOG } from "@/lib/config/vizCatalog";
import { MAX_STEPS, stepsFor, type StepContext, type Thing } from "./steps";

const everywhere = () => true;
const nowhere = () => false;
const at = (mode: StepContext["mode"], rootInSurah = everywhere): StepContext => ({ mode, surahId: 2, rootInSurah });

const THINGS: Thing[] = [
  { kind: "root", root: "رحم" },
  { kind: "word", tokenId: "2:3:1", root: "امن", sura: 2, ayah: 3 },
  { kind: "word", tokenId: "2:2:1", root: null, sura: 2, ayah: 2 },
  { kind: "ayah", sura: 2, ayah: 255 },
  { kind: "surah", sura: 2 },
];

describe("stepsFor", () => {
  it("offers nothing when nothing is pressed", () => {
    expect(stepsFor(null, at("radial-sura"))).toEqual([]);
  });

  it("offers two or three steps for every thing in every view, never the view itself", () => {
    for (const { mode } of VIZ_CATALOG) {
      for (const thing of THINGS) {
        const steps = stepsFor(thing, at(mode));
        expect(steps.length, `${thing.kind} in ${mode}`).toBeGreaterThanOrEqual(thing.kind === "word" && !thing.root ? 1 : 2);
        expect(steps.length).toBeLessThanOrEqual(MAX_STEPS);
        expect(steps.map((step) => step.mode)).not.toContain(mode);
        expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
      }
    }
  });

  it("leads only to views the menu knows", () => {
    const known = VIZ_CATALOG.map((entry) => entry.mode as string);
    for (const thing of THINGS) for (const step of stepsFor(thing, at("knowledge-graph"))) expect(known).toContain(step.mode);
  });

  it("puts the surah's own ayahs first for a root pressed in a surah view", () => {
    expect(stepsFor({ kind: "root", root: "رحم" }, at("root-network")).map((step) => step.id)).toEqual(["rootInSurah", "rootEverywhere", "rootCompanions"]);
  });

  it("does not offer the surah for a root that is not in it", () => {
    const ids = stepsFor({ kind: "root", root: "رحم" }, at("root-network", nowhere)).map((step) => step.id);
    expect(ids).toEqual(["rootEverywhere", "rootCompanions", "rootForms"]);
  });

  it("keeps the pressed thing: a root step carries the root, an ayah step its ayah", () => {
    expect(stepsFor({ kind: "root", root: "رحم" }, at("sankey-flow"))[0].selection).toEqual({ root: "رحم" });
    expect(stepsFor({ kind: "ayah", sura: 2, ayah: 255 }, at("radial-sura"))[0]).toEqual({ id: "ayahRead", mode: "dependency-tree", selection: { surahId: 2, ayah: 255 } });
  });

  it("reads the first ayah of a pressed surah", () => {
    expect(stepsFor({ kind: "surah", sura: 36 }, at("surah-distribution")).map((step) => step.id)).toEqual(["surahRing", "surahRoots", "surahFirstAyah"]);
  });
});
