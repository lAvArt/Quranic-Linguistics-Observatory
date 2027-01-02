"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Journey, World } from "@/lib/rijal/journey";
import { lettering } from "./lettering";
import type { JourneyScene, Placed, SceneEvents } from "./scene";

/** What a browser tells of the device and the line. Not all of them do. */
type Device = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
/** The real earth is for everyone but those who save data, and phones with little memory. Whoever proves too slow for it gets the painted sheet: `keepPace` in scene.ts. */
const carries = (small: boolean) => { const { connection, deviceMemory = 4, hardwareConcurrency = 4 } = navigator as Device; return !connection?.saveData && !(small && (deviceMemory < 3 || hardwareConcurrency < 4)); };

const LOW = "(max-height: 520px) and (min-width: 560px)";

/** The real earth was too much for this device once: from then on the land is the painted sheet. */
let paper = false;

export type Drawn = "waiting" | "yes" | "no";
export type Heard = Omit<SceneEvents, "frame" | "tooSlow">;

/** The hand of the dial points at the town it speaks of, wherever the land is turned. */
function drawLead(svg: SVGSVGElement | null, spot: Placed | undefined) {
  if (!svg) return;
  const dial = document.querySelector<HTMLElement>(".jr .tl"), [path, dot] = svg.children;
  const from = dial?.offsetParent && { x: dial.offsetLeft + dial.offsetWidth / 2, y: dial.offsetTop };
  svg.style.visibility = spot && from && spot.top < from.y - 24 ? "visible" : "hidden";
  if (!spot || !from) return;
  path.setAttribute("d", `M${from.x} ${from.y}L${spot.left.toFixed(1)} ${(spot.top + 6).toFixed(1)}`);
  dot.setAttribute("cx", spot.left.toFixed(1));
  dot.setAttribute("cy", spot.top.toFixed(1));
}

/** How far a name must slide to stand clear of the buttons on the map. `null`: its place is behind them, and it has to wait. */
function clear(node: HTMLElement, spot: Placed, zoom: DOMRect | undefined) {
  const half = node.offsetWidth / 2, gap = 6;
  if (!zoom?.width || spot.top < zoom.top || spot.top - node.offsetHeight > zoom.bottom || spot.left + half + gap < zoom.left || spot.left - half - gap > zoom.right) return 0;
  const slide = zoom.left + zoom.width / 2 > window.innerWidth / 2 ? zoom.left - gap - half - spot.left : zoom.right + gap + half - spot.left;
  return Math.abs(slide) > half ? null : slide;
}

/** How much of the foot of a narrow page is paper, whatever is under it. The dial is round: at its sides the land is seen further down than in the middle. */
function covered(sheet: HTMLElement, first: boolean) {
  const spare = 12;
  // The round opening ends at 38% of the height: `.jr-gate`.
  if (first) return window.innerHeight * 0.62 - spare;
  if (sheet.querySelector<HTMLElement>("[data-raised]")?.offsetHeight) return 0;
  const round = (sheet.querySelector<HTMLElement>(".tl-face")?.offsetWidth ?? 0) / 2, half = sheet.offsetWidth / 2;
  return sheet.offsetHeight - (round ? round - Math.sqrt(Math.max(0, round ** 2 - half ** 2)) : 0) - spare;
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
      const [assets] = await Promise.all([loadAssets(small, !paper && carries(small)), document.fonts.load(`700 80px ${font}`, lang === "ar" ? "بحر" : "Sea").catch(() => [])]);
      if (gone) return;
      scene.current = new JourneyScene(at, assets, data.journey, data.world, {
        frame: (placed: Placed[]) => {
          const shown = new Map(placed.map((p) => [p.key, p]));
          drawLead(lead.current, shown.get("@"));
          const zoom = document.querySelector(".jr-zoom")?.getBoundingClientRect();
          // All are measured before any is moved, or the page would be laid out again for each.
          const all = ([...(names.current?.children ?? [])] as HTMLElement[]).map((node) => { const spot = shown.get(node.dataset.key!); return { node, spot, slide: spot ? clear(node, spot, zoom) : null }; });
          for (const { node, spot, slide } of all) {
            node.style.visibility = slide !== null ? "visible" : "hidden";
            if (!spot || slide === null) continue;
            // The pin stays on the town when its name steps aside.
            node.style.setProperty("--aside", `${(-slide).toFixed(1)}px`);
            node.style.transform = `translate(${(spot.left + slide).toFixed(1)}px, ${spot.top.toFixed(1)}px) translate(-50%, -100%)`;
          }
        },
        year: (year) => heard.current.year(year),
        travel: (km) => heard.current.travel(km),
        town: (id) => heard.current.town(id),
        passing: (place) => heard.current.passing?.(place),
        real: (view) => heard.current.real?.(view),
        restored: () => { setDrawn("waiting"); setBuilds((n) => n + 1); },
        paper: () => { paper = true; setDrawn("waiting"); setBuilds((n) => n + 1); },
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
    // The bar grows with what is written in it. Where the land has the page to itself at the top there is none.
    const page = node.closest<HTMLElement>(".jr");
    // Opened for the rest of his life it lies over the land, and nothing makes way for it.
    if (!page?.querySelector(".jr-who-open")) {
      const head = wide || first || window.matchMedia(LOW).matches ? 0 : page?.querySelector<HTMLElement>(".jr-top")?.offsetHeight ?? 0;
      page?.style.setProperty("--head", `${head}px`);
      scene.current?.setHead(head);
    }
    // A disc that rises as high as what lies on it. Where the words are one leaf it has no height of its own.
    const raised = Math.min(node.querySelector<HTMLElement>("[data-raised]")?.offsetHeight ?? 0, window.innerHeight * 0.5);
    // A low screen: the words take one half, from top to bottom.
    if (!wide && window.matchMedia(LOW).matches) scene.current?.setInset(0, node.offsetWidth);
    else if (first) scene.current?.setInset(wide ? 0 : window.innerHeight * 0.62, wide ? 440 : 0, wide ? 0 : covered(node, true));
    else {
      // The leaf at the side, and the dial or the disc below: the land is seen in what they leave.
      const leaf = node.querySelector<HTMLElement>(".jr-body, .dv")?.offsetWidth ?? 0;
      scene.current?.setInset(wide ? raised || (node.querySelector<HTMLElement>(".tl")?.offsetHeight ?? 0) : Math.min(node.offsetHeight, window.innerHeight * 0.62), wide && leaf < window.innerWidth / 2 ? leaf : 0, wide ? 0 : covered(node, false));
    }
  }, [sheet, first]);
  useEffect(() => {
    if (!sheet.current || drawn !== "yes") return;
    const observer = new ResizeObserver(fit);
    observer.observe(sheet.current);
    const bar = sheet.current.closest(".jr")?.querySelector(".jr-top");
    if (bar) observer.observe(bar);
    window.addEventListener("resize", fit);
    return () => { observer.disconnect(); window.removeEventListener("resize", fit); };
  }, [drawn, sheet, fit]);

  return { scene, drawn, fit };
}
