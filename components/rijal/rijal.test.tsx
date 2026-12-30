import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import ChainView from "@/components/rijal/ChainView";
import NarratorDetails from "@/components/rijal/NarratorDetails";
import { createRepository } from "@/lib/rijal/repository";
import type { RijalBundle } from "@/lib/rijal/types";
import ar from "@/messages/rijal/ar.json";

const bundle = JSON.parse(readFileSync(path.join(process.cwd(), "tests/fixtures/rijal/bundle.json"), "utf8")) as RijalBundle;
const repository = createRepository(bundle);
const meta = repository.meta();
const show = (ui: ReactNode) =>
  render(<NextIntlClientProvider locale="ar" messages={{ Rijal: ar }}>{ui}</NextIntlClientProvider>);

describe("NarratorDetails", () => {
  it("quotes each critic in their own words, with the source and place", () => {
    const { container } = show(<NarratorDetails data={repository.narrator("demo:n06")!} meta={meta} />);
    const first = screen.getByText("ناقد أ").closest("div")!;
    const second = screen.getByText("ناقد ب").closest("div")!;
    expect(within(first).getByText("عبارة تجريبية أولى، وفيها «علامات اقتباس» وفاصلة")).toBeInTheDocument();
    expect(within(first).getAllByText("مصدر تجريبي ١")).toHaveLength(2);
    expect(within(first).getByText("ص 10")).toBeInTheDocument();
    expect(within(second).getByText("عبارة تجريبية ثانية بلفظ مختلف")).toBeInTheDocument();
    expect(within(second).getByText("مصدر تجريبي ٢")).toBeInTheDocument();
    expect(screen.getByText("لم يُذكر القائل")).toBeInTheDocument();
    // All four statements and nothing added up from them.
    expect(container.querySelectorAll("blockquote")).toHaveLength(4);
    expect(screen.queryByText(ar.details.ranks)).toBeNull();
  });

  it("says so when a fact is not in the data", () => {
    show(<NarratorDetails data={repository.narrator("demo:n40")!} meta={meta} />);
    // Opinions, death and classes; n40 has a recorded birth.
    expect(screen.getAllByText("غير مذكور في البيانات").length).toBeGreaterThanOrEqual(2);
  });
});

describe("ChainView", () => {
  const view = (from: string, to: string) =>
    show(<ChainView data={repository.path(from, to)!} sources={meta.sources} onRecenter={() => {}} />);

  it("never lets a computed path pass for an isnad", () => {
    view("demo:n39", "demo:n06");
    expect(screen.getByText("مسار عبر روابط الشيوخ والتلاميذ في البيانات")).toBeInTheDocument();
    expect(screen.getByText("ليس إسنادًا مرويًا، ولا يدل على ثبوت السماع")).toBeInTheDocument();
  });

  it("shows a recorded chain with the break its source states", () => {
    view("demo:n06", "demo:n38");
    expect(screen.queryByText(ar.path.computed)).toBeNull();
    expect(screen.getByText("نص تجريبي: بينهما انقطاع")).toBeInTheDocument();
  });

  it("says there is no path", () => {
    view("demo:n06", "demo:n40");
    expect(screen.getByText("لا يوجد مسار مسجل في هذه البيانات")).toBeInTheDocument();
  });
});
