import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NarratorSearch from "@/components/rijal/NarratorSearch";
import RijalExplorer from "@/components/rijal/RijalExplorer";
import type { Card, MetaResponse, Neighbour } from "@/lib/rijal/types";
import en from "@/messages/rijal/en.json";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const card = (id: string, display: string, more: Partial<Card> = {}): Card => ({
  id, display, kunya: null, death: [], tabaqat: [], opinionCount: null, criticCount: 0, teacherCount: 0, studentCount: 0, homonymCount: 0, ...more,
});
// Invented people: one the map does not draw, and a teacher who is on it.
const lone = card("demo:x1", "Invented Off Map", { offMap: true, teacherCount: 1 });
const teacher: Neighbour = { card: card("demo:t1", "Invented Teacher"), link: { statedBy: ["student"], prov: [] } };
const meta: MetaResponse = {
  dataset: { id: "demo", title: "Demo", version: "1", synthetic: true },
  sources: [], schemes: [], counts: { narrators: 2, opinions: 0, links: 1, chains: 0, offMap: 1 },
};
const answers: Record<string, unknown> = {
  meta,
  search: { total: 2, items: [teacher.card, lone] },
  ego: { center: lone, teachers: { total: 1, offset: 0, items: [teacher] }, students: { total: 0, offset: 0, items: [] } },
  narrator: {
    card: lone, opinions: [],
    narrator: { id: lone.id, externalId: "x1", display: lone.display, names: [], birth: [], death: [], tabaqat: [], places: [], notes: [] },
  },
};

const show = (ui: ReactNode) => render(<NextIntlClientProvider locale="en" messages={{ Rijal: en }}>{ui}</NextIntlClientProvider>);

beforeEach(() => {
  // jsdom has no layout, so nothing to scroll.
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", async (url: string) => {
    const op = url.split("?")[0].split("/").pop()!;
    return op in answers ? Response.json(answers[op]) : new Response(null, { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("people who are not on the map", () => {
  it("marks them in the search results", async () => {
    show(<NarratorSearch label="Find" onSelect={() => {}} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "invented" } });
    const options = await screen.findAllByRole("option");
    expect(options[0]).not.toHaveTextContent(en.card.offMap);
    expect(options[1]).toHaveTextContent(en.card.offMap);
  });

  it("shows their record, with no map, view switch or connection", async () => {
    window.history.replaceState(null, "", "/en/rijal?n=demo:x1&view=map&with=demo:t1");
    const { container } = show(<RijalExplorer dir="ltr" />);
    expect(await screen.findByRole("heading", { level: 2, name: lone.display })).toBeInTheDocument();
    expect(screen.getByText(en.record.offMap)).toBeInTheDocument();
    expect(await screen.findByText("Id: x1")).toBeInTheDocument();
    expect(container.querySelector(".rj-map, .rj-switch, .rj-path")).toBeNull();
    expect(screen.queryByRole("button", { name: en.details.connect })).toBeNull();
  });

  it("lists only the side that has somebody", async () => {
    window.history.replaceState(null, "", "/en/rijal?n=demo:x1");
    show(<RijalExplorer dir="ltr" />);
    expect(await screen.findByRole("button", { name: teacher.card.display })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /^Teachers/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: /^Students/ })).toBeNull();
    expect(screen.queryByText(en.list.none)).toBeNull();
  });
});
