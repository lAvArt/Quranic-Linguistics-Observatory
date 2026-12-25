import type { Card, EgoResponse, Id, Neighbour, NeighbourPage, Side } from "@/lib/rijal/types";
import { estimateTextWidth } from "@/lib/viz/structureMap/layout";

export const CARD_W = 236;
export const CARD_H = 52;
export const ROW_PITCH = 62;
export const COL_PITCH = 330;
export const HEADER_H = 30;
export const MAX_STEPS = 3;
export const MAX_CARDS = 120;
/** Neighbours added when a card other than the centre is expanded. */
export const EXPAND_SIZE = 8;

export type Dir = "rtl" | "ltr";

/** One opened side of one narrator. The centre has two; any other card has one, facing outwards. */
export interface Expansion {
  parentId: Id;
  side: Side;
  total: number;
  items: Neighbour[];
}

/** Everything the map and the list draw. Opening, closing and paging only edit `expansions`. */
export interface EgoState {
  center: Card;
  expansions: Expansion[];
}

export interface GraphNode {
  card: Card;
  /** 0 for the centre. */
  step: number;
  side: Side | null;
  parentId: Id | null;
}

export interface GraphEdge {
  teacherId: Id;
  studentId: Id;
  weak?: true;
}

export interface EgoGraph {
  nodes: Map<Id, GraphNode>;
  edges: GraphEdge[];
  /** Expansions whose parent is on the map, in the order they were opened. */
  expansions: Expansion[];
  /** Cards left out because the map is full. */
  refused: number;
}

export function startState(ego: EgoResponse): EgoState {
  const side = (name: Side, page: NeighbourPage | undefined): Expansion[] =>
    page ? [{ parentId: ego.center.id, side: name, total: page.total, items: page.items }] : [];
  return { center: ego.center, expansions: [...side("teachers", ego.teachers), ...side("students", ego.students)] };
}

export function expand(state: EgoState, parentId: Id, side: Side, page: NeighbourPage): EgoState {
  const opened: Expansion = { parentId, side, total: page.total, items: page.items };
  const isSame = (e: Expansion) => e.parentId === parentId && e.side === side;
  if (!state.expansions.some(isSame)) return { ...state, expansions: [...state.expansions, opened] };
  // Replaced in place: a branch must stay ahead of the branches opened from it.
  return { ...state, expansions: state.expansions.map((e) => (isSame(e) ? opened : e)) };
}

export function collapse(state: EgoState, parentId: Id): EgoState {
  const next = { ...state, expansions: state.expansions.filter((e) => e.parentId !== parentId) };
  // Branches that hung from it are gone too; otherwise reopening it would bring them back.
  return { ...next, expansions: buildGraph(next).expansions };
}

/** Put one narrator chosen from the full list on the map. */
export function addNeighbour(state: EgoState, parentId: Id, side: Side, item: Neighbour): EgoState {
  return {
    ...state,
    expansions: state.expansions.map((e) =>
      e.parentId === parentId && e.side === side && !e.items.some((i) => i.card.id === item.card.id)
        ? { ...e, items: [...e.items, item] }
        : e),
  };
}

export function buildGraph({ center, expansions }: EgoState): EgoGraph {
  const nodes = new Map<Id, GraphNode>([[center.id, { card: center, step: 0, side: null, parentId: null }]]);
  const edges = new Map<string, GraphEdge>();
  const live: Expansion[] = [];
  let refused = 0;
  for (const expansion of expansions) {
    const parent = nodes.get(expansion.parentId);
    if (!parent || parent.step >= MAX_STEPS) continue;
    live.push(expansion);
    for (const { card, link } of expansion.items) {
      // A narrator already on the map gets a second link, never a second card.
      if (!nodes.has(card.id)) {
        if (nodes.size >= MAX_CARDS) {
          refused++;
          continue;
        }
        nodes.set(card.id, { card, step: parent.step + 1, side: expansion.side, parentId: expansion.parentId });
      }
      const [teacherId, studentId] = expansion.side === "teachers" ? [card.id, expansion.parentId] : [expansion.parentId, card.id];
      edges.set(`${teacherId}\u0000${studentId}`, {
        teacherId, studentId,
        ...(link.datesConflict || link.uncertain ? { weak: true as const } : {}),
      });
    }
  }
  return { nodes, edges: [...edges.values()], expansions: live, refused };
}

/** The side a card can be opened on, or null when it is the centre, too far out, or has nobody there. */
export function outwardSide(node: GraphNode): Side | null {
  if (!node.side || node.step >= MAX_STEPS) return null;
  const count = node.side === "teachers" ? node.card.teacherCount : node.card.studentCount;
  return count > 0 ? node.side : null;
}

/** The class a narrator is placed under. Where sources differ, the first one recorded; the card and details show all. */
export function tabaqaOf(card: Card, schemeId: Id): { ordinal: number; raw: string } | null {
  const found = card.tabaqat.find((t) => t.schemeId === schemeId && t.ordinal !== null);
  return found ? { ordinal: found.ordinal!, raw: found.raw } : null;
}

export interface PlacedCard extends GraphNode {
  /** Centre of the card. */
  x: number;
  y: number;
}

export interface PlacedMore {
  key: string;
  parentId: Id;
  side: Side;
  remaining: number;
  x: number;
  y: number;
}

export interface PlacedHeader {
  key: string;
  /** null = no class recorded in the chosen scheme. */
  ordinal: number | null;
  x: number;
  y: number;
}

export interface EgoLayout {
  cards: PlacedCard[];
  more: PlacedMore[];
  headers: PlacedHeader[];
  edges: { key: string; d: string; weak?: true }[];
  bounds: { x: number; y: number; width: number; height: number };
  /** Centre and first columns only: what the camera frames. */
  core: { x: number; y: number; width: number; height: number };
}

/** Arabic reads from the teacher on the right to the student on the left; English mirrors it. */
export function columnX(side: Side | null, step: number, dir: Dir): number {
  if (!side) return 0;
  return (side === "teachers") === (dir === "rtl") ? step * COL_PITCH : -step * COL_PITCH;
}

function boxOf(points: { x: number; y: number }[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs) - CARD_W / 2 - 20;
  // Extra room above for the column title.
  const y = Math.min(...ys) - CARD_H / 2 - 50;
  return { x, y, width: Math.max(...xs) + CARD_W / 2 + 20 - x, height: Math.max(...ys) + CARD_H / 2 + 20 - y };
}

export function layoutEgo(graph: EgoGraph, dir: Dir, schemeId?: Id): EgoLayout {
  const cards: PlacedCard[] = [];
  const more: PlacedMore[] = [];
  const headers: PlacedHeader[] = [];
  const yOf = new Map<Id, number>();

  for (const node of graph.nodes.values()) {
    if (node.step === 0) {
      cards.push({ ...node, x: 0, y: 0 });
      yOf.set(node.card.id, 0);
    }
  }

  for (let step = 1; step <= MAX_STEPS; step++) {
    for (const side of ["teachers", "students"] as const) {
      const column = [...graph.nodes.values()].filter((n) => n.step === step && n.side === side);
      const opened = graph.expansions.filter((e) => e.side === side && graph.nodes.get(e.parentId)!.step === step - 1);
      if (opened.length === 0) continue;
      const x = columnX(side, step, dir);

      type Slot = { height: number; place: (y: number) => void };
      const slots: Slot[] = [];
      const cardSlot = (node: GraphNode): Slot => ({
        height: ROW_PITCH,
        place: (y) => {
          cards.push({ ...node, x, y });
          yOf.set(node.card.id, y);
        },
      });
      if (schemeId) {
        const groups = new Map<number | null, GraphNode[]>();
        for (const node of column) {
          const ordinal = tabaqaOf(node.card, schemeId)?.ordinal ?? null;
          groups.set(ordinal, [...(groups.get(ordinal) ?? []), node]);
        }
        const ordered = [...groups].sort(([a], [b]) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b));
        for (const [ordinal, members] of ordered) {
          slots.push({ height: HEADER_H, place: (y) => headers.push({ key: `${side}:${step}:${ordinal}`, ordinal, x, y }) });
          slots.push(...members.map(cardSlot));
        }
      } else {
        slots.push(...column.map(cardSlot));
      }
      for (const { parentId, items, total } of opened) {
        const remaining = total - items.filter((i) => graph.nodes.has(i.card.id)).length;
        if (remaining <= 0) continue;
        slots.push({ height: ROW_PITCH, place: (y) => more.push({ key: `more:${side}:${parentId}`, parentId, side, remaining, x, y }) });
      }

      // Level with the cards it was opened from, so links stay short.
      const parents = opened.map((e) => yOf.get(e.parentId)!);
      const middle = parents.reduce((a, b) => a + b, 0) / parents.length;
      let top = middle - slots.reduce((sum, s) => sum + s.height, 0) / 2;
      for (const slot of slots) {
        slot.place(top + slot.height / 2);
        top += slot.height;
      }
    }
  }

  const at = new Map(cards.map((c) => [c.card.id, c]));
  const edges = graph.edges.map(({ teacherId, studentId, weak }) => ({
    ...(weak ? { weak } : {}),
    key: `${teacherId}>${studentId}`,
    d: linkPath(at.get(teacherId)!, at.get(studentId)!),
  }));
  const placed = [...cards, ...more, ...headers];
  return {
    cards, more, headers, edges,
    bounds: boxOf(placed),
    // Both columns count even when empty, so the centre stays in the middle.
    core: boxOf([...placed.filter((p) => Math.abs(p.x) <= COL_PITCH), { x: COL_PITCH, y: 0 }, { x: -COL_PITCH, y: 0 }]),
  };
}

function linkPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const half = CARD_W / 2;
  if (a.x === b.x) {
    // Two cards in one column: bow out into the gap beside it.
    const side = a.x >= 0 ? 1 : -1;
    const x = a.x + side * half;
    return `M${x},${a.y}C${x + side * 50},${a.y} ${x + side * 50},${b.y} ${x},${b.y}`;
  }
  const side = b.x > a.x ? 1 : -1;
  const x0 = a.x + side * half;
  const x1 = b.x - side * half;
  const mid = (x0 + x1) / 2;
  return `M${x0},${a.y}C${mid},${a.y} ${mid},${b.y} ${x1},${b.y}`;
}

/** Cut a label to the room it has, at a word where possible. The full text is in the card's accessible name. */
export function fitText(text: string, fontPx: number, maxWidth: number): string {
  if (estimateTextWidth(text, fontPx) <= maxWidth) return text;
  let cut = "";
  for (const ch of text) {
    if (estimateTextWidth(`${cut}${ch}…`, fontPx) > maxWidth) break;
    cut += ch;
  }
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export type Arrow = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

/** The next stop for an arrow key: along the column, or to the nearest stop in the next column that way. */
export function nextStop<T extends { x: number; y: number }>(stops: T[], from: T, key: Arrow): T | null {
  const nearest = (candidates: T[]) =>
    candidates.reduce<T | null>((best, s) => (!best || Math.abs(s.y - from.y) < Math.abs(best.y - from.y) ? s : best), null);
  if (key === "ArrowUp" || key === "ArrowDown") {
    const sign = key === "ArrowDown" ? 1 : -1;
    return nearest(stops.filter((s) => s.x === from.x && (s.y - from.y) * sign > 0));
  }
  const sign = key === "ArrowRight" ? 1 : -1;
  const beyond = stops.filter((s) => (s.x - from.x) * sign > 0);
  const x = beyond.reduce((best, s) => (Math.abs(s.x - from.x) < Math.abs(best - from.x) ? s.x : best), Infinity);
  return nearest(beyond.filter((s) => s.x === x));
}
