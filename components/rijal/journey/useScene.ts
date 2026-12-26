"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Journey, World } from "@/lib/rijal/journey";
import { lettering } from "./lettering";
import type { JourneyScene, Placed, SceneEvents } from "./scene";

const LOW = "(max-height: 520px) and (min-width: 560px)";

export type Drawn = "waiting" | "yes" | "no";
export type Heard = Omit<SceneEvents, "frame" | "tooSlow">;

function drawLead(svg: SVGSVGElement | null, spot: Placed | undefined) {
  if (!svg) return;
  const title = document.querySelector<HTMLElement>(".jr-at .jr-title"), [path, dot] = svg.children;
  svg.style.visibility = spot && title && title.offsetParent ? "visible" : "hidden";
  if (!spot || !title) return;
  // The words keep still while the camera moves, so they are measured only when they are new.
  if (svg.dataset.of !== title.textContent) {
    const box = title.getBoundingClientRect();
    svg.dataset.of = title.textContent ?? "";
    svg.dataset.y = String(Math.round(box.bottom) - 7);
    svg.dataset.x = String(Math.round(getComputedStyle(title).direction === "rtl" ? box.left : box.right));
  }
  const x = Number(svg.dataset.x), y = Number(svg.dataset.y), left = Math.round(spot.left), top = Math.round(spot.top);
  path.setAttribute("d", `M${x} ${y}H${left}V${Math.max(y, top - 5)}`);
  dot.setAttribute("cx", String(left));
  dot.setAttribute("cy", String(top));
}

/** The 3D library and the land load after the words, and the page works without them. */
export function useScene({ data, lang, canvas, names, lead, sheet, first, heard, onReady }: {
  data: { journey: Journey; world: World; years?: number[] } | null;
  lang: "ar" | "en";
  canvas: RefObject<HTMLCanvasElement | null>;
  names: RefObject<HTMLDivElement | null>;
  /** The fine line from the words to the town they speak of. */
  lead: RefObject<SVGSVGElement | null>;
  sheet: RefObject<HTMLElement | null>;
  /** He has not set out yet. */
  first: boolean;
  /** Always the present answers to what the scene tells. */
  heard: RefObject<Heard>;
  onReady: RefObject<(scene: JourneyScene) => void>;
}) {
  const scene = useRef<JourneyScene | null>(null);
  const [drawn, setDrawn] = useState<Drawn>("waiting");
  const [builds, setBuilds] = useState(0);

  useEffect(() => {
    if (!data || !canvas.current) return;
    let gone = false;
    const small = window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const at = canvas.current;
    import("./scene").then(async ({ JourneyScene, loadAssets }) => {
      const style = getComputedStyle(document.documentElement), font = `${style.getPropertyValue(lang === "ar" ? "--font-arabic" : "--font-display")}, serif`;
      const [assets] = await Promise.all([loadAssets(small), document.fonts.load(`700 80px ${font}`, lang === "ar" ? "بحر" : "Sea").catch(() => [])]);
      if (gone) return;
      scene.current = new JourneyScene(at, assets, data.journey, data.world, {
        frame: (placed: Placed[]) => {
          const shown = new Map(placed.map((p) => [p.key, p]));
          drawLead(lead.current, shown.get("@"));
          for (const node of (names.current?.children ?? []) as HTMLCollectionOf<HTMLElement>) {
            const spot = shown.get(node.dataset.key!);
            node.style.visibility = spot ? "visible" : "hidden";
            if (spot) node.style.transform = `translate(${spot.left.toFixed(1)}px, ${spot.top.toFixed(1)}px) translate(-50%, -100%)`;
          }
        },
        year: (year) => heard.current.year(year),
        travel: (km) => heard.current.travel(km),
        town: (id) => heard.current.town(id),
        passing: (place) => heard.current.passing?.(place),
        restored: () => { setDrawn("waiting"); setBuilds((n) => n + 1); },
        tooSlow: () => { scene.current?.dispose(); scene.current = null; setDrawn("no"); },
      }, { small, still, rtl: lang === "ar", letters: lettering(data.world, lang), font, years: data.years });
      setDrawn("yes");
      onReady.current(scene.current);
    }).catch((error) => { if (!gone) { console.warn("[journey]", error); setDrawn("no"); } });
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [data, lang, canvas, names, lead, heard, onReady, builds]);

  // The scene centres itself in what the sheet leaves free.
  const fit = useCallback(() => {
    const node = sheet.current;
    if (!node) return;
    const wide = window.matchMedia("(min-width: 900px) and (min-height: 521px)").matches;
    // A disc that rises as high as what lies on it. Where the words are one leaf it has no height of its own.
    const raised = Math.min(node.querySelector<HTMLElement>("[data-raised]")?.offsetHeight ?? 0, window.innerHeight * 0.5);
    // A low screen: the words take one half, from top to bottom.
    if (!wide && window.matchMedia(LOW).matches) scene.current?.setInset(0, node.offsetWidth);
    else if (first) scene.current?.setInset(wide ? 0 : Math.min(node.offsetHeight, window.innerHeight * 0.62), wide ? 440 : 0);
    else scene.current?.setInset(wide ? raised || Math.min(230, window.innerHeight * 0.24) : Math.min(node.offsetHeight, window.innerHeight * 0.62), wide ? Math.min(420, window.innerWidth * 0.28) : 0);
  }, [sheet, first]);
  useEffect(() => {
    if (!sheet.current || drawn !== "yes") return;
    const observer = new ResizeObserver(fit);
    observer.observe(sheet.current);
    window.addEventListener("resize", fit);
    return () => { observer.disconnect(); window.removeEventListener("resize", fit); };
  }, [drawn, sheet, fit]);

  return { scene, drawn, fit };
}
