# Visualization Architecture

Reference map of the graph/visualization surface: routes, components, shell anatomy,
state, and the UX-debt ledger. Written so nobody has to re-derive this from the code.
Line numbers drift — anchor by symbol/class names when navigating.

_Last full audit: 2026-07-18 (branch `feature/viz-declutter`)._

## Routes & deep links

| Surface | URL pattern | Notes |
| --- | --- | --- |
| Observatory (full shell) | `/{locale}/?viz={mode}&surah=&ayah=&root=&lemma=&token=` | Home page becomes AppShell when any of `viz`, `root`, `lemma`, `surah`, `ayah`, `token` or `app` is present; bare `/{locale}` is `MinimalHome`. A link that names a view or a selection never opens the first-run welcome (`useOnboardingState(isMobile, { autoOpen })`). Deep-link hydration in `AppShell.tsx` (`useSearchParams` → `handleSearchResultNavigate`). |
| Embeds (standalone) | `/embed/{mode}?surah=&root=&theme=` | `app/embed/[vizMode]/page.tsx` → `components/embed/EmbedClient.tsx`. postMessage protocol: `qcv:config`, `qcv:selection`, `qcv:ready`. Modes needing full corpus: `surah-distribution`, `knowledge-graph`. `concordance-rings` and `corpus-architecture` fetch `concordance.json` themselves and skip the token load. |

Example deep links: `/en?viz=radial-sura&surah=2`, `/en?viz=collocation-network&root=علم`
(URL-encode Arabic in scripts). Root params are corpus root keys — plain-alif forms,
see `docs/DATA_SOURCES.md` and the hamza-normalization note in `lib/corpus`.

| Root frequency | `/{locale}/frequency` | Not a viz mode and not on the rail — a standalone read-only page, linked from the landing page's "Did you know" line. `app/[locale]/frequency/page.tsx` → `components/frequency/RootFrequencyView.tsx` (Server Component) + `FrequencyCharts.tsx` (client, hover only). Data: `public/data/root-frequency.json`, imported at build, never shipped to the client. The Top-N / page control is CSS-only — hidden radios plus `:has()`, rows carrying a `.fq-r<tier>` and a `.fq-p<page>` class. |
| Search workspace | `/{locale}/search?q={query}` | `q` may carry the `near:`/`قرب:` operator (`?q=أب قرب:ابراهيم`) — the الجوار
panel then renders pair mode with every co-occurrence window. The home pair card's "see all results" CTA deep-links here. |

## The nine modes

All in `components/visualisations/`. Each renders its own left-panel cards through
the sidebar portal (see Shell anatomy).

| Mode id | Component | What it draws |
| --- | --- | --- |
| `radial-sura` | `RadialSuraMap.tsx` | The words of one surah written around a circle: strokes from afar, readable text up close; arcs join the ayahs that share a root (below). |
| `root-network` | `RootNetworkGraph.tsx` | The surah's commonest roots as discs: area = words, rim = the kinds of word they are, the commonest in the middle, each with up to three forms fanned outward. Hovering or choosing a root ties it to the roots it shares ayahs with, thickness and number = shared ayahs (below). |
| `dependency-tree` | `AyahDependencyGraph.tsx` | One ayah set as a line of the mushaf would be, as large as the canvas allows (`wordSizeFor`), each word over a line in the colour of its type with the type, root and lemma beneath (word analysis, not grammar: the corpus has no syntax annotation). On a phone, and on request, the surah as running text. |
| `sankey-flow` | `RootFlowSankey.tsx` | One root → its forms, as ribbons that leave in the root's cream and arrive in the colour of the word type; a form that takes much of the root is also written larger. Without a root: the surah's 12 commonest, each a bar split into its forms. |
| `surah-distribution` | `SurahDistributionGraph.tsx` | All 114 surahs, x = order, height = words, a stem down to the axis, colour = revelation place, dot size = ayahs. With a root chosen the dot's area becomes its words from that root, and the five richest surahs are named instead of the five longest. |
| `corpus-architecture` | `CorpusArchitectureMap.tsx` | The Quran structure map: 114 surah arcs (Makki/Madani), each surah's length as an inward bar, its roots outward. Three readings: overview (top five roots per surah), drill (one surah opens into a sector holding all its roots) and occurrences (a selected root's ayahs stacked on every surah that holds it). Rebuilt 2026-09-28; details below. |
| `knowledge-graph` | `KnowledgeGraphViz.tsx` | Personal tracked-roots network; ghost/empty state when nothing tracked. |
| `collocation-network` | `CollocationNetworkGraph.tsx` | The words that keep a root company: nearer = more often together than chance (PMI, with dashed ×N lines), larger = more shared ayahs, side and colour = word type (below). The "Heuristic estimate" badge says it is derived, not annotated. |
| `concordance-rings` | `ConcordanceRings.tsx` | 2–3 roots across all 114 surahs: a ring per surah, a tick per ayah, cream where every root meets in one ayah. Canvas + WebGL2, with motion; details below. |

**The catalogue.** `lib/config/vizCatalog.ts` is the one list of modes: group (the whole
Quran / a surah or ayah / a root), what the mode needs, and whether it is listed. The
switcher, the rail, the phone bar and the breadcrumb all read it; names and questions are
`VizCatalog.{mode}.name|question` in `messages/*.json`, and `vizCatalog.test.ts` fails
when a mode lacks either. Eight modes are listed. `knowledge-graph` is not, but its
link opens, and the switcher shows it while it is the current view. `arc-flow` (root arcs)
was retired on 2026-12-31: `RETIRED_VIEWS` in the catalogue names what took its place
(`root-network`), `renderableVizMode()` (`lib/hooks/useVizModeState.ts`) applies it to links
and stored state, and `next.config.ts` redirects `/viz/arc-flow` and `/embed/arc-flow`.
Adding a mode means one entry there and one message block.

`components/ui/VisualizationSwitcher.tsx` ("What do you want to see?") asks by question,
with the name second. It opens on three suggestions (views about a root when one is chosen,
about the surah otherwise, never the view one is in) and one row, "All views"
(`viz-all-views`), that unfolds the whole grouped list. Every listed mode is open to every reader: the experience level
only gates advanced controls inside a view, never the view.

### `root-network` and `collocation-network`

Both were force layouts: they moved while they loaded, came out differently each time and
gave position no meaning. Since 2026-12-31 both are placed once, by pure functions, before
the first paint:

- `lib/viz/rootField.ts` `layoutRootField`: disc area = count; the commonest (or the
  chosen) root in the middle, the rest outwards in order of count by the golden angle, or
  on one ring when there are nine or fewer. A form's name is shown where it is clear of
  every disc and of commoner names. `sharedAyahs` counts the ties; they are drawn for one
  root at a time, never all at once.
- `lib/viz/companions.ts` `layoutCompanions`: distance from the middle = PMI among the
  companions shown, one sector per word type, the strongest first within it.
- `lib/viz/collocates.ts`: the counts behind the companions view, the same numbers as
  `lib/search/collocation` (a test compares them over the whole corpus) without the long
  task: one pass without a set of ayahs per root, and only the ayahs that hold the root.
- `lib/viz/spread.ts` `separateBoxes`: parts overlapping marks (disc and name as one box),
  each as little as it can, inside the canvas. Deterministic.

There is no dragging of nodes any more: a position that means something must not be moved
by hand. In the companions view the first press shows the ayahs two words share, the
second makes that word the new centre.

`.arabic-text` sets `direction: rtl` in CSS, which beats the SVG attribute: a label with
that class whose anchor is computed left to right needs the direction in its `style`.

### `concordance-rings`

The one canvas mode. Spec, figures, performance notes and the animated recording:
`docs/CONCORDANCE-RINGS.md`.

| | |
| --- | --- |
| Component | `ConcordanceRings.tsx`, with `concordance/ConcordanceControls.tsx` (sidebar) and `concordance/ConcordanceDrawer.tsx` (details panel) |
| Data | `scripts/build-concordance.ts` → `public/data/concordance.json` (opens with the mode, 91 KB gzipped) and `concordance-text.json` (first hover, 258 KB) |
| Logic | `lib/corpus/concordanceClient.ts` (selection), `lib/viz/concordance/geometry.ts` (layout, ticks, hit-testing), `motion.ts` (turn and travel) |
| Rendering | `tickRenderer.ts` (WebGL2 instanced, `Path2D` fallback) and `drawLayers.ts` (2D scale, histogram, threads, overlaid view, selection) |
| Embed / gallery | `/embed/concordance-rings?roots=…&view=…`; gallery entry in `lib/seo/vizGallery.ts`. The mode fetches its own data, so `EmbedClient` skips the token load for it. The stage publishes its tick count as `data-marks`, which `build-graph-images.ts` waits on in place of SVG marks. |
| Recording | `npm run docs:record-rings` (`scripts/record-concordance.ts`): Playwright's clock stepped 1/25 s per frame, joined into `public/docs/images/concordance-rings/rings-in-motion.webp` |
| Not yet | the alternative turn anchors (last meeting, one root's first occurrence, median meeting) |

Three canvases: a 2D back layer (scale, marker, histogram, threads), the WebGL
ticks, and a 2D front layer (selection wiring, hover outline). Each redraws only
when something it shows changes (`kick(BACK | TICKS | FRONT)`): hover and taps touch
the front layer only. While rings move, only a 2×128 texture of ring positions
changes per frame. 60 fps on a real GPU.

Zoom (`ViewZoom` in `geometry.ts`) is applied at draw time to the frame's radii and
every ring's radius and thickness, so layout, motion and hit-testing stay unzoomed
and labels keep their size. During a pinch, pan or wheel burst the canvases move
as one CSS transform on `.cr-layers` (a composite, no redraws); on release the
transform is folded into the zoom (`composeZoom`) and redrawn in the same task.
Touch: tap reads out an ayah, a second tap on the same ring selects it, a double
tap zooms; a drag pans when zoomed and scrubs at the fit. Zooming in un-thins the
rings (`half · k` against `THIN_RING_PX`).
Measure with `--use-angle=d3d11`: headless Chromium otherwise uses SwiftShader and
reports about a quarter of that.

Shell mechanisms this mode added, available to any mode:

- `#viz-context-portal` on the drawer's Explain tab, the right-hand counterpart of
  `#viz-sidebar-portal`. Dispatch `viz:context-request` on `window` to bring that tab forward.
- `getVisibleArea(el)` in `lib/viz/fitToView.ts`: the part of an element that the dock,
  drawer, status pill and toolbar leave uncovered, for canvas modes, which have no
  viewBox for `fitGraphToView`.
- `--viz-root-1..3` and `--viz-meeting`: theme-stable categorical colours for up to
  three roots.
- The site link map (`SiteNavMap`) is hidden while the AppShell is mounted, so the
  observatory never scrolls. The `?viz=` branch is not a crawl target (see `page.tsx`).

### `corpus-architecture` (Quran structure map)

Rebuilt 2026-09-28 on the rings' pattern: static data, pure geometry, memoised
layers, nothing in React state during a gesture.

| | |
| --- | --- |
| Data | `public/data/concordance.json` (the rings' payload: every word's root index, ayah by ayah) → `lib/viz/structureMap/model.ts` (`buildStructureModel`: per-surah words and root counts; `occurrencesOf`; `surahsWithRoot`). Complete the moment the file arrives, no corpus stream, same counts as the rings. `tokens` is used only to turn a clicked ayah into a real token id (a synthesised `sura:ayah:word` id resolves once that ayah streams in). |
| Geometry | `lib/viz/structureMap/layout.ts`: 114 slots clockwise from 12 o'clock (`ringSlots`); a drilled surah opens to `focusSpan(roots)` (60–150°) around its resting angle and the other 113 share the rest; `focusGrid` gives every root a cell (rows fill inside-out, heaviest centre-out; cell 48/38/30 by root count); `occurrencePositions` stacks ayahs outward, compressed past 380 units. |
| Labels | `lib/viz/structureMap/labels.ts` `computeLabels`, run when the view settles, never per frame. Names and occurrence tips run along their spokes and are placed by `admitRadialLabels` (exact spoke-vs-spoke test: r·sin Δθ where the radial extents overlap). Root labels sit beside, above or below their dot by `admitLabels` (grid-bucketed boxes, alternatives in order). The commonest roots in view (`HEAVY_ROOTS`, and each overview stack's first) are placed first and may cover a lesser dot; the rest must clear every dot that reads as a mark. Nothing overlaps; more appear as you zoom. On a small screen the ring shows numbers until names fit, and an opened surah names its eight commonest roots. Anchors are computed left to right, so the label text sets `direction="ltr"`: on the Arabic page it used to inherit rtl, which swapped start and end and wrote every name back over its own dots. |
| Rendering | `components/visualisations/structureMap/layers.tsx`: `RingLayer` (arcs, bars), `OverviewRootsLayer`, `DrillLayer`, `OccurrenceLayer`, `OverlayLayer` (hover/selection outlines, rings, presence ticks), `LabelLayer`. Labels keep a constant screen size: `--sm-u` (1/zoom) is written on the label and centre groups each zoom frame; CSS multiplies every size by it (`.sm-label`, and `max()` floors on the centre text). |
| Interaction | JS hit-testing on the geometry (`hitAt`: polar lookup → slot → dot), one pointermove handler, state set only when the target changes. Tooltip positioned imperatively. Click a surah to drill (click it again, or the centre, or Esc to return); click a root to follow it; click an ayah dot to focus that word. d3's double-click zoom is off (`useZoom({ doubleClickZoom: false })`), since clicks toggle. |
| Motion | Drilling animates the ring opening (`interpolateSlots`, 700 ms, the same as the camera's fit); content layers wait for the ring to settle and fade in. Reduced motion: instant. |
| viewBox | `-w/2 -h/2 w h`, the element's own pixel size, centred on the ring, so `fitBoundsToView` frames with the full width (a square viewBox on a wide screen framed only the middle square). |

Surah adoption: the shell's surah defaults to 1 (the "Entire Quran" breadcrumb opens this
map and leaves the selection alone), so an adopted 1 means the whole ring, not a drill into Al-Fatihah; the echo
of the map's own surah click is ignored. A root still suspends adoption and a new root
clears the drill (below). Selected occurrence comes from the shared focused token.

### `radial-sura` rendering

The words of the surah written around a circle, drawn on one canvas. Three modules in
`components/visualisations/radialSura/`, none of which know about React:

- `layout.ts` measures every word in ems and wraps each ayah into lines, choosing the
  line length that makes the smallest circle. Ayahs run anticlockwise from the top, so
  on the left, where Arabic lines start at the ring, the next ayah is below.
  `hitRing` turns a pointer position back into an ayah and a word.
- `camera.ts` holds scale, centre and turn. Zooming keeps what is under the
  pointer in place and does not turn the ring; choosing an ayah brings its lines level at
  the free edge; dragging at reading size turns it like a dial. A wheel notch is not one
  jump of a fifth in size: `easeWheel` takes it to its target in about 150 ms, a few percent
  a frame, starting and ending gently, and further notches only add to what is left, so a
  burst is one movement. Each frame is one `zoomAt` from where the notch began (`glide` in
  `RadialSuraMap.tsx`), so the end is the same as before and the point under the mouse
  holds throughout. A trackpad's small steps (under `WHEEL_DIRECT`, and in pixels: only a wheel counts in lines), a ctrl-wheel pinch, a
  two-finger pinch and reduced motion are applied as they come. A press, a key, a button or
  a flight stops a notch at once (`halt`).
- `draw.ts` draws a word as a stroke below `STROKE_UNTIL` px/em and as text above
  `TEXT_FROM`. Slices off screen are skipped. While a gesture runs, the whole-surah
  picture (`FarPicture`) and the lines of text (`LineImages`) are moved as images, then
  redrawn sharp 90 ms after the hand rests. When the scale leaves a band the lines are
  written again at the new size, but only for `LINE_TIME` ms a frame: the rest stay a frame
  or two longer, stretched. A wheel or pinch zoom below `TEXT_FROM` shows strokes (the kept
  picture, or the visible ones), and the text comes in just above it as at the end of a
  flight; between `STROKE_UNTIL` and `TEXT_FROM` every word used to be written at each step.

The web inside shows at most `WEB_CAP` arcs, the rarest repeated roots first: the
commonest join each ayah to the next, which left a long surah with a fringe and an empty
middle. A surah of up to 14 lines gets a smaller hub and so larger words; one under 40
ayahs has its slices drawn, and the ayah being looked at has its slice lit in any surah.

Hover and camera never go through React; only a settled hover does, for the card. The
earlier SVG version mounted about 15,000 nodes when zoomed into Al-Baqarah and panned at
7 frames a second; this one holds 60 in the same test. During a gesture the kept
picture is stretched up to `FAR_STRETCH` before it is drawn again, and sharp once at rest. Image export goes through
`lib/export/canvasExport.ts`.

Both maps pass word hovers up through `useRestingHover` (90 ms): the inspector
re-renders its whole card per hovered word, and a sweep across a ring used to
re-render it for every ayah passed. The two root pictures use it for themselves as well
(`MARK_REST` 40 ms, `MARK_LEAVE` 80 ms): their marks are large, so one sweep crosses
dozens, and each answer redraws most of the picture.

**Flights do not make text.** A click that flies the camera far (surah → ayah) used to
redraw every line's text image at each scale band on the way: 191 ms of `fillText` per
click at 4× CPU. During a long flight (`flightK`, `landed()` in `RadialSuraMap.tsx`) words
are drawn as strokes and the text images are made once, near the reading end
(`keepLines(..., landing)`, `drawRing(..., landing)` in `radialSura/draw.ts`).

## The reader and the inner pages for a newcomer (2026-12-31)

- **Reader on a desk** (`dependency-tree`, wider than 980px) opens as the phone's does: the
  surah as running text at the linked ayah, nothing picked, the drawer closed. Pressing an
  ayah shows its words (the word-by-word picture); pressing a word selects it and opens
  the details. Escape lets go of the word, then returns to the text. Text and words are two
  history entries: Back steps from the words to the text, which then stands at the ayah
  whose words were open, and Forward returns. The address says which (`view=words`, written
  only for the reader's words on a wide screen), so a reload or a shared link keeps the
  words. The controller holds it (`readerView`, `readerShowsWords`); an embed keeps its own
  and writes nothing; a phone always shows the text and never has the parameter.
- **Study** for a guest starts with one word to learn and a short quiz on it; statistics
  show only once there are some; sign-in, export and import sit under one closed section.
- **Frequency** starts with the list of commonest words; bands, charts and names are under
  "More numbers, charts and names".
- **Search** shows the box and examples; the kinds of result appear as chips only once
  there are results, and only the kinds that have some.

## Shell anatomy (AppShell)

`components/shell/AppShell.tsx` composes, around `components/home/VisualizationViewport.tsx`:

- **SiteHeader** (`shell/SiteHeader.tsx`) — the one header of every page: brand, an
  optional centre (the observatory's CommandBar), one language button, account; on phones
  a menu (`ui/SiteMenu.tsx`). Its geometry must be identical on every page.
- **Navigation** (`lib/config/siteNav.ts`) — Quran, Search, Explore, Study (and Quiz on
  desktop). `BottomTabBar` on phones, `JourneyRail` on desktop, both through
  `SiteNavLinks`. Quran and Explore return to the last place, kept by
  `lib/hooks/useLastPlaces.ts` in localStorage `quran-corpus-last-places`.
- **StatusBar** (`shell/StatusBar.tsx`) — the view's title row: view picker, surah, what is
  selected (`SelectionChip`, each part with its own clear button), and on phones the
  Details and Controls buttons. When only the sample could be loaded it says so and offers
  Retry (`useCorpusData().retry`).
- **The thread** (`shell/ThreadBar.tsx`, `shell/useThread.ts`, `lib/thread/`) — the second
  line of the title row; see "The thread" below.
- **Rail** (desktop ≥981px) — `.viz-dock` holds only the JourneyRail spine (68px).
  JourneyRail is ALSO used standalone by `ui/AppWorkspaceShell.tsx` on search/study/quiz
  pages — dock styling is scoped to `.in-dock`, don't leak it.
- **View options** (`aside#viz-options.viz-sidebar-stack`, 264px beside the rail) — the ONE
  place for a view's settings, closed until asked for ("خيارات العرض" in the title row;
  localStorage `quran-corpus-view-options`). It holds `shell/ViewTools.tsx` (the colour
  switch only where the catalogue says `colours`, export, display settings, table) and the
  views' own cards (`.viz-option`, through `#viz-sidebar-portal`). Two things in it show
  even while it is closed, because they are read with the picture: the **legend**, one
  strip along the foot at the start side (`.viz-legend` with a `.viz-legend-title`), and
  the **zoom buttons**, at the foot on the end side, moving aside for the drawer.
  `fitToView` counts the open panel, the legend strip and the title row as covered.
  Closed, the column holds only the cards of what the pointer chose (`.viz-left-panel`
  that is not a `.viz-option`), in the room between the title row and the legend strip:
  8px under the one and 8px over the other, as tall as each really is. The shell measures
  both (`shell/useChromeClearance.ts`, a ResizeObserver that writes `--title-row-h` and
  `--viz-legend-clearance` on `.immersive-dashboard`, no React state); never write a fixed
  height for the title row again, it has one or two lines and wraps. A card taller than
  the room scrolls inside itself; the rest of the column lets the pointer through. A view
  whose card shows one thing after another gives it a `key`, so that it opens at its top
  (the ring: `key={cardAyah}`), and keeps it while the pointer is on it. The display
  settings, beside the open panel, start under the title row by the same variable. The
  closed column is not counted by `fitToView`.
  Below 1200px only one of options and details is open at a time. Below 981px the panel
  is a sheet.
- **Right ContextDrawer** (`shell/ContextDrawer.tsx`) — tabs Inspect (Details) / Explain / Index.
  Explain is the ONE place for help: `ui/VizExplainer.tsx` plus what a view adds through
  `ui/VizHelpNotes.tsx` (`#viz-help-portal`); "كيف أقرأه؟" in the title row opens it.
  Inspect hosts `inspectors/MorphologyInspector.tsx`, rendered only while its tab shows.
  Starts collapsed until a selection or explicit open.
- **The details panel answers first** (`MorphologyInspector`): the word; its meaning
  (`lib/corpus/meaning.ts`: the form, else the word, else the root, labelled with which,
  and left out when there is none: never invented); one sentence of how often; up to three
  ayahs with the word marked (`lib/viz/exampleAyahs.ts`); the thread's next steps
  (`nextSteps`, ids `inspector-step-*`); then "More about this word"
  (`inspector-more-toggle`): grammar, dictionaries, tracking, the quiz, the surah list.
  `scripts/audit/meaning-coverage.ts` counts how many words have a meaning at each level.
- **No bottom toolbar and no dock handle** since 2026-12-31: their controls are in View
  options.
- **Panel surfaces** use `--shell-panel`, an opaque colour per theme. No
  `backdrop-filter` over the canvas: blurring a graph that repaints on every hover was the
  largest single cost of hovering one.
- **Mobile** (≤980px, in JS `VizControlContext` MOBILE_QUERY and CSS): header, title row,
  view, tab bar. `--bottom-bar-h` holds the tab bar's height for anything that must clear it.
  Controls (legend, colour, export, table) and Details are bottom sheets; the reader opens
  its own word sheet, so Details never opens by itself there. No edge swipes: the screen
  edge is iOS's back gesture. Hover styles sit behind `@media (hover: hover)`.
- **Styles**: header, bars, sheets and shared controls live in `styles/chrome.css`.
  Controls are 40px (44px on phones) with a 10px radius, panels 16px; a pill means
  removable; the accent marks one primary action or the selected datum.
- **Portals**: resolve `#viz-sidebar-portal` / `#viz-context-portal` with
  `usePortalTarget(id)` (`lib/hooks/usePortalTarget.ts`), not `getElementById` in
  render — on a phone the sidebar slot mounts only while its sheet is open, and a
  render-time lookup never sees it (the rings' Controls sheet was empty).
- **Onboarding**: `onboarding/FirstRunMission.tsx` (intent selection; suppresses intro chip),
  `MissionChecklist.tsx`.

State: `VizControlContext` (mode, selection, panels, `isRightSidebarOpen`).
Theme cookie `quran-corpus-theme`; viz prefs localStorage `quran-corpus-viz-state`;
onboarding localStorage `quran-corpus-onboarding`.

## The thread (2026-12-31)

One way through the views instead of a menu of pages.

- **The thing** is whatever was pressed last: a root, a word, an ayah or a surah
  (`useThread` watches the focus id, the root and the surah; changes made while a link is
  being read, before any key or pointer, are nobody's press). With nothing pressed it is
  what the link names (root, else ayah), else nothing.
- **Steps** (`lib/thread/steps.ts`, pure, tested): at most three, in plain words, never the
  view one is in. Root: where in the Quran (`corpus-architecture`), which roots go with it
  (`collocation-network`), which words come from it (`sankey-flow`), where in this surah
  (`radial-sura`, only when the root is in the surah; first when coming from a surah view).
  Word: read its ayah (`dependency-tree`), then its root's steps. Ayah: read it word by
  word, see it in its surah, which roots fill the surah (`root-network`). Surah: the whole
  surah, its roots, its first ayah. `takeStep` in `useHomePageController` sets the selection
  and the view in one transition; nothing else changes the view.
- **The trail** (`lib/thread/trail.ts`) is one stop per pushed history entry (view, surah or
  root changed, or the reader's text and an ayah's words: `planUrlSync`), kept as query
  strings, at most 12. The reader's two stops are named as its own switch names them. Walking to a stop is
  `history.go(n)`, so Back and Forward move along the same trail and each stop returns with
  its own selection. A step from the middle drops what lay ahead. It is not kept over a reload.
- **The line** is always there, one height, so a press never moves the picture: at rest one
  sentence says what the picture is and what to press (`Thread.invite.{mode}`); with a
  thing, its name and steps; after the first step, the trail. On a phone the trail takes a
  line of its own, which arrives with the change of picture.
- **Carrying the eye** (`lib/thread/carry.ts`): the thing's name flies from where it was
  pressed to its anchor in the next view (`[data-thread-anchor]` or a known selector; the
  middle of the visible area for canvas views). 520 ms, nothing under reduced motion.
- **Tests**: `tests/e2e/thread.spec.ts` (offers per view, a four-stop walk, trail and
  Back/Forward, keyboard, reduced motion, the retired link; desk and phone),
  `tests/e2e/layout-overlap.spec.ts` (no control covered or off the window, every view, five
  sizes, both languages and themes, panels open and closed) and
  `tests/e2e/controls-at-rest.spec.ts` (how many controls a view shows before anything is
  pressed: at most 8 on a desk, 5 on a phone; `tests/e2e/controls.ts` counts).

## Cross-cutting mechanics

- **Radial LOD**: strokes, then text, by pixels per em (`draw.ts`); no element count to manage.
- **The corpus arrives in one piece.** `lib/corpus/sampleCorpus.ts` provides a tiny stub,
  then `useCorpusData` replaces it with the whole corpus from one static file
  (`lib/corpus/corpusStatic.ts`), or reports `fallback` and offers `retry()`. Effects that
  measure geometry and then lock themselves (entry fits, initial focus) must still wait for
  complete data (`complete` in `RadialSuraMap.tsx`, `isScopeDataComplete` in
  `ArcFlowDiagram.tsx`). Corollary: NEVER mutate user-chosen state from data-derived values
  (root-network's limit clamp ratcheted the slider to 5 because the surah-2 stub has 3
  roots; clamp at use time via `Math.min(userValue, derivedMax)` instead).
- **Structure-map occurrence mode** (2026-09-05, carried into the 2026-09-28 rebuild).
  Selecting a root turns the map into "where does this word live across the whole
  Quran". The surah-drill adoption of `selectedSurahId` is SKIPPED while a root is active
  and a NEW root clears an existing drill — otherwise arriving with a root landed on one
  focused surah, the opposite of the cross-corpus view the map exists for. The selected
  occurrence is read from the shared focused token (`focusedSura`/`focusedAyah`), never
  local state, so an ayah picked in the inspector's occurrence list lights the same dot.
  Hover previews the ayah (debounced 90ms verse fetch), click pins it.
- **Why the structure map was rebuilt** (2026-09-28). The d3 hierarchy version had
  accumulated fixes (straight centre spokes, radial occurrence stacks, quantised zoom
  commits, per-fan 1D label separation) and still: re-rendered all ~8.5k nodes on every
  throttled zoom commit (15 fps, 111 long tasks zooming with a root selected, 4× CPU);
  scaled text with the geometry, so labels collided when zoomed; fanned a drilled
  surah's 585 roots into a comet whose labels piled up; and waited for the full corpus.
  Separation along one axis per fan cannot stop labels of neighbouring fans colliding;
  screen-space placement over everything on screen can.
- **`fitBoundsToView` ignored the viewBox ORIGIN** (fixed 2026-09-05). Every viz draws
  with a `0 0 w h` viewBox except the structure map, which centres its own coordinate
  system (now `-w/2 -h/2 w h`) for polar geometry. The helper computed its target centre as an
  offset from zero, so every fit on that map — the Focus button included — was shifted by
  `r` and pushed the graph almost entirely off-screen. It now adds `vb.x`/`vb.y`; a no-op
  for the other ten. Any new viz with a centred viewBox depends on this.
- **Nothing may change the visualization mode but the user.** The inspector's surah rows
  used to pass `"radial-sura"` to `onSelectSurah`, yanking users out of whatever view
  they were in; its ayah chips are now buttons (`onSelectAyah` → focus that word, scope
  to its surah, root untouched). List clicks change SELECTION, never the mode — the mode
  is chosen in the visualization switcher.
- **Fit-to-view** (`lib/viz/fitToView.ts`) — shared fit helper, chrome-aware on all four
  sides: left dock (`.viz-dock`/`.viz-sidebar-stack`), right ContextDrawer when open
  (`.context-drawer`, aspect-ratio-guarded so the mobile bottom-sheet variant doesn't
  count as an inline inset), StatusBar pill top, the legend strip at the foot. LTR/RTL aware;
  joint clamps keep ≥40% width / ≥55% height free. Any new viz should use this rather
  than raw viewport math.
- **Per-tick geometry must be plain SVG**. Anything whose
  transform/`d` changes every simulation tick renders as plain `<g>`/`<path>` — React
  patches them in one fast commit. framer-motion is reserved for decorative elements
  whose geometry doesn't tick (pulse rings, sun breathing) and for ONE layer-level
  entrance/settle fade per layer (keyed by topology, namespaced sibling keys). Wrapping
  each node/edge in `motion.g` caused bursty frame pacing users read as "wires lagging"
  (measured: 78.6%→94.4% frame-advance under 2× CPU throttle after the fix). Better
  still, do not tick at all: no listed mode runs a simulation now.
- **SVG text that grows with the camera is shaped again at every step of a zoom**
  unless it is `text-rendering: geometricPrecision` (`.root-field`, `.companions` in
  `globals.css`). That was 80% of a zoom over the surah roots: 37 frames a second at 4x
  CPU slowdown against 98. Labels held at one size on screen (the surah map, surah
  lengths, root forms) must NOT have it: their font size changes each step, and it made
  them slower.
- **While the scale changes, `useZoom` sets `data-zooming` on the svg** and
  `globals.css` takes the marks of those same two views out of the pointer's reach, so
  what slides past a still pointer is not hovered. Not for drags: a press may still become a click.
- **Dim groups, not marks.** One `transition` per node or line sends React three
  transition events each per hover. The companions view fades two groups and draws the
  chosen companion again on top; the surah roots dim without a transition.
- **Never `transition: all` on classes applied to SVG geometry.** In Chromium, `d`,
  `cx/cy`, `x/y` are CSS-animatable presentation attributes, so `all` makes the browser
  EASE every per-tick geometry write — DOM attributes update instantly (probes reading
  attributes see 0 gap) while the render trails by the transition duration (users see
  rubber-band wires; measured 8px sustained gap in 86% of drag frames before the fix,
  0.00px after). Use explicit property lists (stroke, stroke-width, fill, opacity,
  filter, transform-for-hover) — see `.radial-arc` in `styles/dark-theme.css`. Key edges by pair identity, never array index.
- **Selection is global and bidirectional.** `useSelectionState` (via
  `useHomePageController`) owns surah/ayah/root/lemma; every mode ADOPTS the shared
  root/surah when the prop changes (ref-track the previous prop; adoption never calls
  the write-back) and WRITES BACK explicit user picks (click/blur/Enter/change only —
  never hover) via `onRootSelect`-style callbacks. Explicit picks re-lock
  `searchLockedRoot` (they are authoritative). **The selected root is pinned**
  (2026-09-05): clicking empty canvas, toggling a wire off, or focusing a token
  never clears or swaps it. Only another explicit root pick, its chip, Escape or the
  surah breadcrumb does.
  `useSelectionState.selectedRootValue` therefore prefers `selectedRoot` over the
  focused token's root (lemma likewise, only adopted within the pinned root). A focus id
  `S:A:0` (`lib/viz/focusId.ts`) is a whole ayah rather than a word; it is written to the
  URL as `ayah=A`.
- **Changing the view changes nothing else.** Surah, ayah, root and lemma all carry over;
  a view that has no use for one leaves it in the chips. There is no "context adjusted"
  notice and nothing to restore.
- **The URL and history.** The URL mirrors `{viz, surah, ayah, root, lemma}`, and `view=words`
  for the reader showing an ayah's words. `planUrlSync`
  (`useHomePageController.ts`, unit-tested) decides how: a changed viz, surah, root or `view` adds a
  history entry, an ayah or lemma edits the current one, hover writes nothing, and the first
  write after arriving only completes the address. `token` is kept from a link until the
  reader leaves that word. Next echoes each write back through `useSearchParams`, sometimes late;
  AppShell ignores the string it wrote last and any string that no longer matches the
  address bar. What is left is Back, Forward or a link. Those restore the selection but never open a panel.
- **Escape lets go of one thing per press**: an open popover, the view's own drill-in,
  the ayah, the root. One `window` listener in AppShell does the last two. A view or popover
  that uses Escape itself must call `preventDefault()`; the shell also stands back while
  focus is in a field, or a dialog or menu is open.
- **Category colors must be theme-stable.** Never bind categorical encodings to
  `--accent`/`--accent-2`: those swap hues between light and dark themes.
  Use dedicated tokens (`--viz-cat-makki`, `--viz-cat-madani` — teal family / amber family
  in both themes; light values in `app/[locale]/globals.css` :root, dark in
  `styles/dark-theme.css`). Add new `--viz-cat-*` tokens for any future categorical scale.
- **Screenshot harness**: `npx tsx scripts/ux-shots.ts --base http://localhost:PORT
  --routes "en?viz=radial-sura&surah=2,..." --viewports desktop,mobile --themes dark
  --out .ux-shots/NAME` — quote the routes arg (contains `&`), no leading slashes,
  URL-encode Arabic. Sets theme cookie + suppresses onboarding automatically.
- **i18n**: every viz string is a next-intl key (en + ar). Explainer copy:
  `VizExplainer.{mode}.*` in `messages/en.json` / `ar.json`; how-to-read step keys listed
  in `lib/vizExplainers.ts`. Interaction hints must say "hover **or tap**" (touch).

## Differences between near-synonyms (local only)

When a word or root is in focus, the inspector shows what al-ʿAskarī says sets it apart from its
near-synonyms: `components/lexicon/RootDifferences.tsx`, asked from
`/api/lexicon/differences/[root]`, read by `lib/lexicon/differences.ts` from
`.lexicon-cache/furuq/` (git-ignored; made by `tools/lexicon/build_furuq.py`). The book may not be
published yet (`docs/DATA_SOURCES.md`), so in production the route answers 404 and the page does not
ask. `next dev` shows it when the files are there; a local build needs `NEXT_PUBLIC_LEXICON_LOCAL=1`.
The build never traces `.lexicon-cache/` (`next.config.ts`). The tests use invented text.

## Cognitive-load ladder (2026-07-18)

Search-to-graph escalation is deliberately staged; keep new features on a rung:

1. **Home root profile** (`MinimalHome` ResultPanel) — count, gloss, 114-bar
   strip, top-5 surahs. Primary CTA "See it in context" → radial-sura scoped
   to the root's top surah; network is the explicit secondary CTA.
2. **Calm entry** — home root CTAs append `entry=calm`; on a desktop AppShell opens both
   panels for that first contact without saving it as the reader's preference
   (`skipNextDockPersistRef`), on a phone both sheets stay closed. The flag only counts on
   arrival, not when Back returns to it.
3. **Focused root-network** — arriving with a `highlightRoot` renders only
   that root + its 8 strongest verse-mates (`isFocusEntry` in
   `RootNetworkGraph`; ayah co-occurrence within scope). Escalation is the
   always-visible "Show full network N/M" pill (fixed bottom-center — the
   sidebar focus card is hidden while the dock is collapsed) with a one-shot
   `qcv-attention-pulse` (globals.css). Re-arms per new highlighted root.
4. **Full field** — the root-limit slider (default 30). A highlighted root
   outside the top-N slice is force-included so search never points at nothing.

Related mechanics added the same day:

- **Staged overview LOD (radial)** — RETIRED 2026-09-05 (user feedback: wires
  and hover must show at every zoom). The mesh is now always on (see Radial LOD
  above); highlighted-root arcs + count-scaled match ticks + ayah milestones
  remain at every zoom. Bars/root dots are still the only zoom-gated layer.
- **Sticky node drag (root-network)** — RETIRED 2026-12-31 with the force layout.
- **Streaming honesty**: inspector occurrence card shows a pulsing "still
  counting" cue while `isLoadingCorpus` (prop chain AppShell → ContextDrawer →
  MorphologyInspector); StatusBar shows N/114 · % with a sheen.

## UX-debt ledger

Findings from the 2026-07-11 all-modes audit (screenshots in `.ux-shots/`, gitignored).

Fixed in `feature/viz-declutter`:

- Center intro overlay covered every canvas on entry (incl. `surah=` deep links — the old
  suppression only checked `root`/`token`) → replaced by the intro chip + drawer Explain.
- Left-panel text walls: duplicated titles/eyebrows, Zoom %/token-count debug rows,
  interaction-state legend rows, sankey scope stats duplicated against canvas chips.
- Right drawer opened by default as an empty 380px column ("What am I seeing?" collapsed).
- Mobile: mode-select label hidden ≤420px (icon-only primary control); marketing footer
  stacked a third bottom bar; "hover" copy on touch.
- Makki/Madani colors flipped semantics between themes (bound to accent tokens).
- Radial small-surah ring overflowed (no entry fit); dependency tree clipped under the
  floating panel (fitToView ignored it).
- Inspector led with "Translation not available for this form" as the hero subtitle;
  demoted to a muted row in the morphology grid.
- Icon rail and info panel were two disconnected floating boxes; rail mislabeled its
  view-switchers (e.g. "Ayah" opened the surah-level radial) and mixed them with page
  links unlabeled → unified left dock with "Views"/"Pages" groups, honest labels
  (Overview/Roots/Surah), tooltips, and a spine-collapse replacing the edge handle.
- root-network was a clumped ring hairball (radial pin at fixed 80/150px, invisible
  edges, all-nodes labels) → orbital planets/moons redesign; sim pre-ticks before
  paint so no wire tangle; blurry center blob → 48px eased-gradient stellar core;
  perceived wire-drag lag root-caused to per-element framer-motion wrappers on all
  per-tick geometry → plain SVG + layer-level fades (see the plain-SVG rule above).
- arc-flow drew zero arcs: links were "roots sharing a lemma", impossible in this
  corpus (a lemma belongs to one root) → ayah co-occurrence links (audited exact:
  surah 12 top pair اله|قول = 25 shared verses; corpus-wide 514); saturating
  width cap → scope-normalized sqrt widths; weights exposed via hover tooltip/aria.
- Fits ignored top/bottom/right chrome → fitToView now measures all four sides
  (breadcrumb pill, graph toolbar, open drawer).
- Selection was inconsistent across graphs (arc-flow/collocation kept stale local
  roots, sankey/knowledge-graph siloed, explicit clicks swallowed by the search lock,
  URL never reflected in-app picks) → global bidirectional selection + URL mirroring
  (see the "Selection is global" rule above).
- Structure map zoom stalled (155-204ms frames, p95 up to 2s, focused) → zoom-state
  commits quantized (0.25 scale buckets + 120ms floor; transform stays imperative
  per tick) and root labels admitted by screen-space separation (rank-priority
  greedy, ≥15px along the fan, hovered/selected exempt-as-blockers; more labels
  admitted as zoom deepens) → 20-30ms avg, overlap-free labels. Pattern to reuse:
  never re-render per zoom tick; commit LOD state on settle/threshold only.
- (Both structure-map entries here describe the d3-hierarchy version, replaced
  2026-09-28 — see the mode's section above.)
- Structure map was one-shot and heavy → static 114-surah skeleton paints in ~1.2s
  (was 35-65s to first structure on cold loads), root branches stream in per batch
  with a staggered reveal; hover sets memoized, labels view-culled, token-reference
  churn stabilized (−21% frame time at overview pre-streaming). True overview element
  count is ~8,810 (5,604 is the focused-surah state — earlier probes measured focus
  due to a phantom unfocus click, since fixed).

Fixed 2026-07-18 (same branch; verify suite green, data-audit agent re-confirmed all
displayed counts against fresh recomputation from the raw morphology file):

- knowledge-graph embed crash → `components/embed/EmbedProviders.tsx` ("use client",
  AuthProvider→KnowledgeProvider, same nesting as app/[locale]/providers.tsx) mounted in
  app/embed/layout.tsx; guest/IndexedDB path, verified live (ghost network + empty state).
- MorphologyInspector light theme → all ~57 hardcoded dark colors tokenized
  (var(--ink/--accent/--panel/--line) + color-mix tiers; component-scoped --mi-* props
  with [data-theme="light"] overrides for lavender/error tones). Verified legible.
- seed-corpus.ts aligned to first-root-wins (matches morphologyLoader; the one
  divergent word 20:94:2 now resolves identically in both pipelines).
- VizExplainer legend chips localized: `LegendItem.label` → `labelKey`
  (`VizExplainer.<mode>.legend.*` in en+ar). Same pass: the Makki/Madani drawer
  swatches were bound to --accent/--accent-2 (theme-unstable) → now --viz-cat-*.
  Also removed a DUPLICATE top-level "VizExplainer" JSON block in both message files
  (first block was dead — later key wins on parse).
- ar.json hygiene: 9 mojibake strings ("???") restored, 15 untranslated-English
  strings translated (collocation controls, GlobalSearch aria), CommandBar +
  SemanticSearchPanel placeholders wrap Latin prefix operators in LRI/PDI isolates
  (⁦…⁩) so RTL ordering stays sane.
- Stale "Structural Map" heading bleed → RadialSuraMap's legacy `panel-head` +
  `viz-controls` blocks removed (RootNetworkGraph had already dropped its own);
  breadcrumb/center annotation/Explain drawer carry that content. Verified mobile+RTL.
- sankey ribbons → sqrt width scale [1.5,16]px + deterministic per-root hue tint
  (base opacity 0.4, emphasis 0.85/dim 0.15) in the default color mode; node chips
  strengthened. Verified.
- arc-flow baseline "swoosh" (64px decorative var(--line) stroke, zero encoding)
  removed. Verified.
- dependency-tree initial placement migrated to shared fitGraphToView (chrome-aware),
  gated on surah-data completeness, refits on ayah/surah nav only; user pan/zoom no
  longer reset by resize. Long-ayah caveat below.
- Dictionary links: root badges now fold every alif/hamza carrier to أ
  (`toCitationRoot` in MorphologyInspector) before linking — hamza-family roots
  (امن→أمن) land on real Almaany/Doha pages; lemmas keep true orthography.
- d3 imports: all viz files + fitToView/useZoom now import from the curated barrel
  `lib/viz/d3.ts` (12 submodules re-exported; d3-transition side-effect included).
  RULE: never `import * as d3 from "d3"` again — add missing submodules to the barrel.
- Dead deps removed: tesseract.js, @use-gesture/react (zero imports).

Fixed 2026-07-24 (branch `feature/mobile-polish`, mobile 390px pass; before/after in
`.ux-shots/mobile-audit` vs `.ux-shots/mobile-after*`):

- MinimalHome mobile header collision (lang pill over wordmark, buried skip pill) →
  ≤640px hides `.mhome-mark` entirely, top-right row nowrap + ellipsized skip pill;
  short search placeholder via `Home.placeholderShort` picked by SSR-safe matchMedia.
- Workspace pages (search/study/quiz): standalone JourneyRail strip overlapped the
  page header → `.ui-workspace-railed` mobile padding-top 68px→118px offset.
- `.viz-intro-chip` sat ON the mobile rail strip (top +40px vs rail +48px) → +108px.
- Footer credit clipped to "…Kais D" at 390px → ≤680px hides the Quran API link,
  credit 0.72rem + flex-shrink:0, links overflow:visible; ≤480px feedback icon-only.
  Kais Dukes credit now always fully legible (standing rule).
- Study guest banner: Sign In stretched full card height (flex align-items default)
  → center + wrap ≤480px.
- Search quick-filter chips: English placeholders in dir="rtl" inputs rendered
  scrambled BiDi → `::placeholder { unicode-bidi: plaintext }`; POS select clipped
  mid-letter → filters row wraps, controls flex-basis 48%.
- PWA: `viewportFit: "cover"` added to the root viewport export (safe-area env()
  insets were no-ops on notched phones without it).

Fixed 2026-07-24 later pass (branch `feature/ar-mobile-redesign`, AR/mobile audit;
before `.ux-shots/ar-mobile-audit`, after `.ux-shots/mobile-final`):

- **Portal-fallback canvas starvation (mobile).** AppShell mounts
  `#viz-sidebar-portal` only while the mobile legend sheet is open, and
  RootFlowSankey + AyahDependencyGraph fell back to rendering `sidebarCards`
  INLINE inside the canvas wrapper when the target was absent — ~770px of
  invisible cards starved sankey's SVG to 18px (users saw only the background
  glow) and squashed the dependency tree. Fallback is now `null`, matching the
  other seven vizzes. RULE: sidebar cards are portal-or-nothing — never inline.
- **Arc-flow drawn for a phantom 900px canvas.** ArcFlowDiagram clamped its
  measured width to `Math.max(width, 900)` (height 700), so a 390px phone drew
  a 900-wide layout squeezed to 43% by the viewBox. Floors lowered to 320/480
  (only guarding against mid-layout zero rects); the fan now fills the phone
  viewport.
- **Logical-vs-physical centering trap (the rail clip).** The CSS compiler
  (Lightning CSS) rewrites `inset-inline-*` into `:lang()`-guarded physical
  rules at HIGHER specificity (0,3,0) than the plain class rule that carried
  them — so a later `left: 50%` (0,2,0) in JourneyRail's mobile block silently
  lost to the base rule's `inset-inline-start: 8px`, and the strip hung half
  off-screen (visually obvious in RTL, actually broken in BOTH directions).
  Fix: center via `inset-inline-start: 50%` (same compiled specificity) +
  `[dir="rtl"]`-scoped `translateX(50%)` flip. RULE: never mix a physical
  override against a logical base property in this codebase — same property
  group, but the compiled logical side wins on specificity.
- Workspace pages ≤600px hid the LanguageSwitcher (`.header-button-group
  { display: none }`) — language was unswitchable on search/study/quiz mobile.
  Now compacted instead of hidden.
- /ar study page h1 was hardcoded English (`<StudyHub title="Study" />`);
  drops to the localized Profile.title fallback.
- Old-palette stragglers tokenized: embed spinner #3b82f6, DisplaySettingsPanel
  toggle fallback #6366f1, VizExplainer legend accent #94a3b8.
- Collocation "Heuristic estimate" badge sat under the mobile intro chip →
  dropped to header+152px; knowledge-graph empty-state CTA clipped by the
  bottom toolbar → `.kg-empty-overlay` mobile padding-block-end clears
  toolbar + tools-bar.

Known, deliberately deferred (next iterations):

- Lemma glosses missing for many forms ("Translation not available") — data gap, see
  hamza normalization note in `docs/DATA_SOURCES.md`; affects inspector hero content.
- The "How to read this view" chip can transiently overlap sankey's canvas scope pills
  (both sit top-center; chip auto-fades after 8 s).
- Light theme: the "Selected / contains selected root" legend swatch is near-identical
  to the Makki teal — selected state relies on the canvas ring/glow to disambiguate.
- **Unscoped (entire-Quran) arc-flow/root-network views are unreachable**: `selectedSurahId`
  is a non-nullable number defaulting to 1 everywhere (`useSelectionState`, embeds), though
  components support a null scope. Decide whether to expose a corpus scope.
  (Corollary: the corpus-wide 514 اله|قول arc weight is computed correctly but never
  reachable through the UI.)
- Arc weights are never shown numerically beyond the hover tooltip.
- Dependency-tree on very long ayahs (2:255, 50 tokens): the shared fit is bounded by
  the zoom scaleExtent floor (0.4), so the token row still overflows horizontally and
  needs panning — full fix is a wrapped/multi-row layout, not a smaller scale (text
  would be illegible). Deep links with `ayah=` intentionally focus the ayah's first
  token (resolveFocusedTokenIdForSelection) so the Inspect drawer has content — that
  root chip beside the breadcrumb is by design, not a stray write-back.
- Embed knowledge-graph empty-state card uses a light panel on the dark embed theme —
  legible but washed; tokenize if embeds get a theme pass.
- The learning loop is real (2026-07): inspector "Track this root" is a state-aware
  toggle on useKnowledge() (tracked → success outline, click to untrack); "Quiz me on
  this root" navigates to /quiz?root=… which renders a root-scoped quiz
  (generateRootQuiz, lockedRoot option, template-type dedupe, bounded distractor
  loops — a hapax root used to hard-freeze the tab) with a Track CTA on completion.
  Knowledge-graph empty state has i18n copy + Browse-roots/Open-Study CTAs (CTAs only
  when onExploreRoots is wired — hidden in embeds), legend suppressed only when
  !loading && empty. Quiz Finish buttons are in-flight-guarded (double-fire recorded
  sessions twice).
- Dictionary links (Almaany/Doha, restored into the inspector) pass the raw corpus
  root form (plain alif) — both sites land on their search page for non-citation
  forms; if lookups miss for hamza-family roots (امن vs أمن), consider mapping to
  citation orthography before linking.
- Mobile leftovers (2026-07-24 pass): the Ayah quick-filter placeholder still clips
  ("Ayah (e.g") at 390px; surah-distribution chart renders small with dead space on
  mobile (needs a viz-level responsive margin pass). (The 900 vs 980px breakpoint
  mismatch listed here was fixed in the 2026-09-28 mobile audit.)
- **Mobile audit 2026-09-28** — `docs/MOBILE-AUDIT.md`: corpus load (search index
  built three times per page load; 7-day cache expiry; sequential Supabase pages),
  the rings on touch, the sheets and swipes, colours from the old design. Its
  "Still open" list carries on from here: corpus-dependent modes sparse on a first
  visit.
- **Fit-to-view on phones**: `getVisibleArea` / `fitBoundsToView` ignore a floating
  panel wider than 60% of the canvas (an overlay sheet, not a column — fitting
  beside it pushed the rings to x≈78) and count the intro chip as top chrome.

## Review checklist for viz changes

Both themes (categorical colors identical semantics), RTL `/ar`, reduced motion,
mobile 390px (toolbar fits, no third bottom bar), no canvas-covering overlays,
legend = encodings only, any displayed count traceable to `lib/corpus`/`lib/search`
(when in doubt run the `data-auditor` agent), re-run `scripts/ux-shots.ts` before/after.
