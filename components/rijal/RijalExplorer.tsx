"use client";

import "./rijal.css";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import ChainView from "@/components/rijal/ChainView";
import NarratorDetails from "@/components/rijal/NarratorDetails";
import TravelLink from "@/components/rijal/TravelLink";
import NarratorList from "@/components/rijal/NarratorList";
import NarratorMap from "@/components/rijal/NarratorMap";
import NarratorRecord from "@/components/rijal/NarratorRecord";
import NarratorSearch from "@/components/rijal/NarratorSearch";
import NeighbourPager from "@/components/rijal/NeighbourPager";
import { fetchRijal, RijalError, useNarrow, useRijal } from "@/components/rijal/useRijal";
import {
  addNeighbour, buildGraph, collapse, expand, EXPAND_SIZE, MAX_CARDS, outwardSide, startState,
  type Dir, type EgoState, type GraphNode,
} from "@/lib/rijal/layout";
import type { EgoResponse, Id, MetaResponse, NarratorResponse, Neighbour, PathResponse, Side } from "@/lib/rijal/types";

type Panel = { kind: "details"; id: Id } | { kind: "pager"; parentId: Id; side: Side };

/** Writes the query string only; next/navigation picks up native history calls. */
function writeUrl(patch: Record<string, string | null>, mode: "push" | "replace"): void {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  const url = `${window.location.pathname}${params.size ? `?${params}` : ""}`;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export default function RijalExplorer({ dir }: { dir: Dir }) {
  const t = useTranslations("Rijal");
  const params = useSearchParams();
  const narrow = useNarrow();
  const centerId = params.get("n");
  const withId = params.get("with");
  const viewParam = params.get("view");
  const view = viewParam === "map" || viewParam === "list" ? viewParam : narrow ? "list" : "map";

  const meta = useRijal<MetaResponse>("meta", {});
  const scheme = meta.data?.schemes.find((s) => s.id === params.get("scheme")) ?? null;

  // Which scheme applies is known only once meta has arrived.
  const ready = narrow !== null && meta.data !== null;
  const limit = narrow ? 6 : 10;
  const egoKey = `${centerId} ${scheme?.id ?? ""} ${limit}`;
  const ego = useRijal<EgoResponse>("ego", centerId && ready ? { id: centerId, limit: String(limit), scheme: scheme?.id } : null);

  // Branches a person opened, kept per centre so that Back brings them back too.
  const [opened, setOpened] = useState<Record<string, EgoState>>({});
  const response = ego.data ?? (ego.error ? null : ego.previous);
  const fresh = useMemo(() => (response ? startState(response) : null), [response]);
  const state = centerId ? opened[egoKey] ?? fresh : null;
  // While the next centre loads, `state` is still the last one. Editing it then would
  // save the old map under the new centre's key.
  const settled = Boolean(opened[egoKey] ?? ego.data);
  const graph = useMemo(() => (state ? buildGraph(state) : null), [state]);
  // Somebody the map does not draw: the page is their record, whatever `view` says.
  const offMap = Boolean(state?.center.offMap);

  const [problem, setProblem] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ key: string; panel: Panel } | null>(null);
  const panel: Panel | null = chosen?.key === egoKey ? chosen.panel : state ? { kind: "details", id: state.center.id } : null;
  const detailsId = offMap ? state!.center.id : panel?.kind === "details" ? panel.id : null;
  const details = useRijal<NarratorResponse>("narrator", detailsId ? { id: detailsId } : null);
  const path = useRijal<PathResponse>("path", centerId && withId && centerId !== withId && !offMap ? { from: centerId, to: withId } : null);

  const focusCenter = useRef<Id | null>(null);
  const panelRef = useRef<HTMLHeadingElement>(null);
  const pathRef = useRef<HTMLElement>(null);
  const focusPath = useRef(false);
  const connectRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  // The router reports the new address in its own time, so this waits for it.
  useEffect(() => {
    if (!focusPath.current || !withId) return;
    focusPath.current = false;
    pathRef.current?.focus();
  }, [withId]);

  // The record and the map are two views, so Back between them mounts a new one,
  // which cannot tell that the person changed.
  const shownId = useRef<Id | null>(null);
  useEffect(() => {
    shownId.current = state?.center.id ?? null;
  });
  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(window.location.search).get("n");
      if (shownId.current && id !== shownId.current) focusCenter.current = id;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const recenter = useCallback((id: Id) => {
    if (id === new URLSearchParams(window.location.search).get("n")) return;
    focusCenter.current = id;
    setConnecting(null);
    setProblem(false);
    writeUrl({ n: id, with: null }, "push");
  }, []);

  const show = (next: Panel) => {
    opener.current = document.activeElement;
    setChosen({ key: egoKey, panel: next });
    // On a phone the panel is below the list, so focus is also what scrolls to it.
    requestAnimationFrame(() => panelRef.current?.focus());
  };
  const openDetails = (id: Id) => show({ kind: "details", id });
  const openPager = (parentId: Id, side: Side) => show({ kind: "pager", parentId, side });

  const closePanel = () => {
    setChosen(null);
    if (opener.current?.isConnected) (opener.current as HTMLElement | SVGElement).focus();
    else panelRef.current?.focus();
  };

  // What held focus is about to go, so focus moves on by hand, once the new state is drawn.
  const focusConnect = () => requestAnimationFrame(() => (connectRef.current ?? panelRef.current)?.focus());
  const closeConnect = () => {
    setConnecting(null);
    focusConnect();
  };
  const closePath = () => {
    writeUrl({ with: null }, "replace");
    focusConnect();
  };

  const edit = (change: (state: EgoState) => EgoState) => {
    if (!state || !settled) return;
    setOpened((all) => ({ ...all, [egoKey]: change(all[egoKey] ?? state) }));
  };

  const toggle = (node: GraphNode) => {
    const side = outwardSide(node);
    if (!side || !graph || !settled) return;
    const { id } = node.card;
    if (graph.expansions.some((e) => e.parentId === id)) return edit((s) => collapse(s, id));
    setProblem(false);
    fetchRijal<EgoResponse>("ego", { id, side, limit: String(EXPAND_SIZE), scheme: scheme?.id }).then(
      (result) => edit((s) => expand(s, id, side, result[side]!)),
      () => setProblem(true),
    );
  };

  if (meta.error) {
    return (
      <p className="ui-message ui-message-error" role="alert">
        {t("loadFailed")} <button type="button" className="rj-chip" onClick={meta.retry}>{t("retry")}</button>
      </p>
    );
  }
  if (!meta.data) return <p role="status">{t("loading")}</p>;
  const { dataset, sources, schemes, counts } = meta.data;

  const relationOf = (id: Id) => {
    const node = graph?.nodes.get(id);
    const branch = graph?.expansions.find((e) => e.parentId === node?.parentId && e.side === node?.side);
    const link = branch?.items.find((i) => i.card.id === id)?.link;
    return link && node?.parentId ? { name: graph!.nodes.get(node.parentId)!.card.display, link } : undefined;
  };

  const viewProps = state && graph && !offMap && {
    center: state.center, graph, scheme, focusCenter,
    onRecenter: recenter, onToggle: toggle, onDetails: openDetails, onMore: openPager,
  };

  const onPanelKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && chosen) closePanel();
  };

  return (
    <div className="rj">
      <NarratorSearch label={t("search.label")} onSelect={(card) => recenter(card.id)} />

      {!centerId && (
        <section className="rj-start">
          <h2>{t("start.title")}</h2>
          <p>{t("start.body")}</p>
          {meta.data.start && (
            <>
              <h3>{t("start.people")}</h3>
              <div className="rj-people">
                {meta.data.start.map((card) => (
                  <button key={card.id} type="button" className="rj-chip" onClick={() => recenter(card.id)}><bdi>{card.display}</bdi></button>
                ))}
              </div>
            </>
          )}
          <h3>{t("start.dataset")}</h3>
          <p><bdi>{dataset.title}</bdi> · {t("start.version", { version: dataset.version })}</p>
          <p>{t(meta.data.linkMeasure ? "start.countsBooks" : "start.counts", counts)}</p>
          {counts.offMap ? <p>{t("start.offMap", { count: counts.offMap })}</p> : null}
          {sources.length > 0 && <h3>{t("start.sources")}</h3>}
          <ul>
            {sources.map((s) => (
              <li key={s.id}>
                <bdi>{[s.title, s.author, s.edition].filter(Boolean).join(t("listJoin"))}</bdi>
                {" · "}{s.licence ? t("start.licence", { licence: s.licence }) : t("start.noLicence")}
              </li>
            ))}
          </ul>
        </section>
      )}

      {ego.error !== null && !state && (
        <p className="ui-message ui-message-error" role="alert">
          {ego.error instanceof RijalError && ego.error.status === 404 ? t("notInData") : (
            <>{t("loadFailed")} <button type="button" className="rj-chip" onClick={ego.retry}>{t("retry")}</button></>
          )}
        </p>
      )}
      {centerId && !state && ego.error === null && <p role="status">{t("loading")}</p>}

      {state && connecting === centerId && (
        <section className="rj-connect" onKeyDown={(e) => e.key === "Escape" && closeConnect()}>
          <NarratorSearch
            autoFocus
            label={t("path.searchLabel", { name: state.center.display })}
            exclude={state.center.id}
            onMapOnly
            onSelect={(card) => {
              setConnecting(null);
              writeUrl({ with: card.id }, "push");
              if (card.id === withId) pathRef.current?.focus();
              else focusPath.current = true;
            }}
          />
          <button type="button" className="rj-chip" onClick={closeConnect}>{t("close")}</button>
        </section>
      )}

      {state && !offMap && withId && withId !== centerId && (
        <section className="rj-path" aria-live="polite" aria-label={t("path.section")} ref={pathRef} tabIndex={-1}>
          <header>
            {path.data && <h2>{t("path.title", { from: path.data.from.display, to: path.data.to.display })}</h2>}
            <button type="button" className="rj-chip" onClick={closePath}>{t("close")}</button>
          </header>
          {path.data ? <ChainView data={path.data} sources={sources} onRecenter={recenter} />
            : path.error ? <p>{path.error instanceof RijalError && path.error.status === 404 ? t("notInData") : t("loadFailed")}</p>
            : <p>{t("loading")}</p>}
        </section>
      )}

      {state && offMap && (
        <NarratorRecord
          center={state.center}
          branches={state.expansions.filter((e) => e.parentId === state.center.id)}
          paged={panel?.kind === "pager" ? panel.side : null}
          busy={ego.loading}
          focusCenter={focusCenter}
          panelRef={panelRef}
          onRecenter={recenter}
          onMore={(side) => openPager(state.center.id, side)}
          onClose={closePanel}
        >
          {details.data ? (
            <NarratorDetails data={details.data} meta={meta.data} nameless actions={<TravelLink id={state.center.id} />} />
          ) : details.error ? (
            <p role="alert">{t("loadFailed")} <button type="button" className="rj-chip" onClick={details.retry}>{t("retry")}</button></p>
          ) : (
            <p role="status">{t("loading")}</p>
          )}
        </NarratorRecord>
      )}

      {viewProps && panel && (
        <>
          <div className="rj-bar">
            <div role="group" aria-label={t("view.label")} className="rj-switch">
              {(["map", "list"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => writeUrl({ view: v }, "replace")}>{t(`view.${v}`)}</button>
              ))}
            </div>
            {schemes.length > 0 && (
              <label className="rj-scheme">
                {t("view.scheme")}
                <select value={scheme?.id ?? ""} onChange={(e) => writeUrl({ scheme: e.target.value || null }, "replace")}>
                  <option value="">{t("view.noScheme")}</option>
                  {schemes.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            )}
          </div>
          {graph.refused > 0 && (
            <p className="ui-message rj-full" role="status">{t("view.full", { max: MAX_CARDS, refused: graph.refused })}</p>
          )}
          {problem && <p className="ui-message ui-message-error" role="alert">{t("loadFailed")}</p>}

          <div className="rj-columns" aria-busy={ego.loading}>
            {view === "map" ? <NarratorMap {...viewProps} dir={dir} /> : <NarratorList {...viewProps} />}
            <aside className="rj-panel" onKeyDown={onPanelKey} aria-labelledby="rj-panel-title">
              <header>
                <h2 id="rj-panel-title" ref={panelRef} tabIndex={-1}>
                  {panel.kind === "details"
                    ? t("details.title")
                    : t(`pager.${panel.side}`, { name: graph.nodes.get(panel.parentId)?.card.display ?? "" })}
                </h2>
                {chosen?.key === egoKey && <button type="button" className="rj-chip" onClick={closePanel}>{t("close")}</button>}
              </header>
              {panel.kind === "pager" ? (
                <NeighbourPager
                  key={`${panel.parentId} ${panel.side} ${scheme?.id}`}
                  parentId={panel.parentId}
                  side={panel.side}
                  scheme={scheme?.id}
                  // On the map by another branch is not enough: adding is what draws this link.
                  isAdded={(id) => graph.nodes.has(id) && graph.expansions.some((e) =>
                    e.parentId === panel.parentId && e.side === panel.side && e.items.some((i) => i.card.id === id))}
                  onAdd={(item: Neighbour) => edit((s) => addNeighbour(s, panel.parentId, panel.side, item))}
                  onRecenter={recenter}
                />
              ) : details.data ? (
                <NarratorDetails
                  data={details.data}
                  meta={meta.data}
                  relation={relationOf(panel.id)}
                  actions={<><TravelLink id={panel.id} />{panel.id === state.center.id
                    ? <button ref={connectRef} type="button" className="rj-chip" onClick={() => setConnecting(state.center.id)}>{t("details.connect")}</button>
                    : <button type="button" className="rj-chip" onClick={() => recenter(panel.id)}>{t("details.recenter")}</button>}</>}
                />
              ) : details.error ? (
                <p role="alert">{t("loadFailed")} <button type="button" className="rj-chip" onClick={details.retry}>{t("retry")}</button></p>
              ) : (
                <p role="status">{t("loading")}</p>
              )}
            </aside>
          </div>
          <p className="rj-note">
            {scheme ? t("view.orderScheme", { scheme: scheme.label }) : t(meta.data.linkMeasure ? "view.orderBooks" : "view.order")} {t("view.partial")}
          </p>
        </>
      )}

      <p className="rj-sr" aria-live="polite">
        {state && centerId === state.center.id
          ? t(offMap ? "record.opened" : "view.recentred", {
              name: state.center.display,
              teachers: t("card.teachers", { count: state.center.teacherCount }),
              students: t("card.students", { count: state.center.studentCount }),
            })
          : ""}
      </p>
    </div>
  );
}
