import type { FieldMapping, FileMapping, Mapping } from "@/lib/rijal/import/mapping";
import { checkMapping } from "@/lib/rijal/import/mapping";
import type { Row, Table } from "@/lib/rijal/import/readers";
import { compareText, nameKey } from "@/lib/rijal/names";
import type {
  Chain, Claim, Id, Link, NameKind, Narrator, Opinion, Prov, RijalBundle, StatedBy,
} from "@/lib/rijal/types";

const LEVELS = {
  "missing-id": "excluded",
  "duplicate-id": "excluded",
  "no-provenance": "excluded",
  "dangling-link": "excluded",
  "self-link": "excluded",
  "dangling-opinion": "excluded",
  "dangling-chain": "excluded",
  "empty-text": "excluded",
  "ragged-row": "excluded",
  "unreadable-value": "excluded",
  "one-sided-link": "warning",
  "mutual-link": "warning",
  "count-conflict": "warning",
  "licence-missing": "warning",
  "opinion-without-critic": "warning",
  "tabaqa-unmapped": "warning",
  homonyms: "warning",
  "unmapped-column": "warning",
} as const;

export type IssueCode = keyof typeof LEVELS;

export interface Issue {
  level: "excluded" | "warning";
  code: IssueCode;
  count: number;
  samples: string[];
}

export interface ImportReport {
  counts: { narrators: number; opinions: number; links: number; chains: number };
  issues: Issue[];
}

const MAX_SAMPLES = 20;

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
/** A whole number, or null. For ordinals and counts only; dates are never read as numbers. */
function wholeNumber(value: string): number | null {
  const text = value.trim().replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf));
  return /^\d+$/.test(text) ? Number(text) : null;
}

export function buildBundle(mapping: Mapping, tables: Table[]): { bundle: RijalBundle; report: ImportReport } {
  checkMapping(mapping);

  const issues = new Map<IssueCode, Issue>();
  const note = (code: IssueCode, sample: string) => {
    let issue = issues.get(code);
    if (!issue) issues.set(code, (issue = { level: LEVELS[code], code, count: 0, samples: [] }));
    issue.count++;
    if (issue.samples.length < MAX_SAMPLES) issue.samples.push(sample);
  };

  const idOf = (external: string): Id => `${mapping.dataset.id}:${external}`;
  // A source column may hold our id or the title as the dataset spells it.
  // Two editions can share a title. Such a title names neither, so it is left out
  // and the rows that use it are reported instead of credited to the wrong book.
  const sourceIds = new Map(mapping.sources
    .filter((s) => mapping.sources.every((o) => o === s || (o.title !== s.title && o.id !== s.title)))
    .map((s) => [s.title, s.id]));
  for (const s of mapping.sources) sourceIds.set(s.id, s.id);

  const narrators = new Map<Id, Narrator>();
  const opinions = new Map<Id, Opinion>();
  const chains = new Map<Id, Chain>();
  const statedLinks: { teacherId: Id; studentId: Id; statedBy: StatedBy; count?: number; prov: Prov; where: string }[] = [];

  mapping.files.forEach((file, index) => {
    const table = tables[index];
    for (const column of [file.id, ...Object.keys(file.fields)]) {
      // Most likely a typo, and going on would lose the column without a word.
      if (column && !table.columns.includes(column)) throw new Error(`${file.path} has no column "${column}"`);
    }
    for (const column of table.columns) {
      if (column !== file.id && !file.fields[column]) note("unmapped-column", `${file.path}: ${column}`);
    }
    for (const number of table.ragged) note("ragged-row", `${file.path}#${number}`);
    readFile(file, table);
  });

  function readFile(file: FileMapping, table: Table) {
    const missing = new Set((file.missing ?? []).map((m) => m.trim()).concat(""));
    const columnFor = (target: string) => Object.keys(file.fields).find((c) => file.fields[c].to === target);

    /** The values in a cell, untouched. A list gives several; a nested object cannot be shown as text. */
    const texts = (row: Row, column: string | undefined): string[] => {
      if (!column) return [];
      const cell = row.values[column];
      const out: string[] = [];
      for (const value of Array.isArray(cell) ? cell : [cell]) {
        if (value === null || value === undefined) continue;
        if (typeof value === "object") note("unreadable-value", `${file.path}#${row.number}: ${column}`);
        else if (!missing.has(String(value).trim())) out.push(String(value));
      }
      return out;
    };
    const cut = new Set<string>();
    /** For a target that holds one value. A list there loses its other values, so it is reported. */
    const text = (row: Row, target: string): string | undefined => {
      const column = columnFor(target);
      const values = texts(row, column);
      const at = `${file.path}#${row.number}: ${column}`;
      if (values.length > 1 && !cut.has(at)) {
        cut.add(at);
        note("unreadable-value", `${at} holds ${values.length} values, only the first is used`);
      }
      return values[0];
    };
    const idIn = (row: Row, target: string): Id | null => {
      const value = text(row, target)?.trim();
      return value ? idOf(value) : null;
    };

    /** The items of a list cell, blanks included: in a chain a blank is a person nobody named. */
    const listItems = (row: Row, column: string | undefined): string[] => {
      const items: string[] = [];
      for (const value of texts(row, column)) {
        const separators = file.listSeparators ?? ["json"];
        if (separators.includes("json") && value.trim().startsWith("[")) {
          try {
            items.push(...(JSON.parse(value) as unknown[]).map(String));
          } catch {
            note("unreadable-value", `${file.path}#${row.number}: ${column} is not a JSON list`);
          }
          continue;
        }
        let parts = [value];
        for (const separator of separators) if (separator !== "json") parts = parts.flatMap((p) => p.split(separator));
        items.push(...parts);
      }
      return items.map((i) => i.trim());
    };
    const list = (row: Row, column: string) => listItems(row, column).filter((i) => !missing.has(i));

    const provOf = (row: Row, field?: FieldMapping): Prov | null => {
      const written = text(row, "source")?.trim();
      const rowSource = written ? sourceIds.get(written) : file.defaultSource;
      const source = field?.source ?? rowSource;
      if (!source) return null;
      // The row's page number belongs to the row's book, not to another book quoted beside it.
      const locator = rowSource && source !== rowSource ? undefined : text(row, "locator");
      return {
        sourceId: idOf(source),
        ...(locator !== undefined && { locator }),
        recordRef: `${file.path}#${row.number}`,
        ...(field?.via && { via: idOf(field.via) }),
      };
    };

    const readNarrator = (row: Row, where: string) => {
      const external = texts(row, file.id)[0]?.trim();
      if (!external) return note("missing-id", where);
      const id = idOf(external);
      if (narrators.has(id)) return note("duplicate-id", `${where}: ${external}`);

      const narrator: Narrator = { id, externalId: external, display: external, names: [], birth: [], death: [], tabaqat: [], places: [], notes: [] };
      const found: Opinion[] = [];
      const stated: typeof statedLinks = [];
      for (const [column, field] of Object.entries(file.fields)) {
        if (field.to === "source" || field.to === "locator" || field.to === "ignore") continue;
        const isList = field.to === "teachers" || field.to === "students";
        const values = isList ? list(row, column) : texts(row, column);
        if (values.length === 0) continue;
        const prov = provOf(row, field);
        if (!prov) return note("no-provenance", `${where}: ${column}`);
        const claims: Claim[] = values.map((raw) => ({ raw, prov: [prov] }));

        if (field.to.startsWith("name.")) {
          narrator.names.push(...claims.map((c) => ({ ...c, kind: field.to.slice(5) as NameKind })));
        } else if (field.to === "birth" || field.to === "death") narrator[field.to].push(...claims);
        else if (field.to === "place") narrator.places.push(...claims);
        else if (field.to === "note") narrator.notes.push(...claims.map((c) => ({ ...c, topic: field.topic! })));
        else if (field.to === "tabaqa") {
          for (const claim of claims) {
            const ordinal = field.values?.[claim.raw.trim()] ?? null;
            if (ordinal === null) note("tabaqa-unmapped", `${where}: ${claim.raw}`);
            narrator.tabaqat.push({ ...claim, schemeId: idOf(field.scheme!), ordinal });
          }
        } else if (field.to === "opinion") {
          claims.forEach((claim, i) => found.push({
            id: idOf(`${file.path}#${row.number}:${column}:${i}`),
            narratorId: id, critic: field.critic ?? null, text: claim.raw, kind: field.kind ?? "opinion", prov: claim.prov,
          }));
        } else {
          for (const other of values) {
            stated.push(field.to === "teachers"
              ? { teacherId: idOf(other), studentId: id, statedBy: "student", prov, where }
              : { teacherId: id, studentId: idOf(other), statedBy: "teacher", prov, where });
          }
        }
      }
      narrator.display = (narrator.names.find((n) => n.kind === "full") ?? narrator.names.find((n) => n.kind === "shuhra") ?? narrator.names[0])?.raw ?? external;
      narrators.set(id, narrator);
      found.forEach((o) => opinions.set(o.id, o));
      statedLinks.push(...stated);
    };

    const readOpinion = (row: Row, where: string) => {
      const narratorId = idIn(row, "narratorId");
      if (!narratorId) return note("missing-id", where);
      const wording = text(row, "text");
      if (wording === undefined) return note("empty-text", where);
      const column = columnFor("text")!;
      const prov = provOf(row, file.fields[column]);
      if (!prov) return note("no-provenance", where);
      // The column is part of it: one file may be read once for each of two opinion columns.
      const external = file.id ? texts(row, file.id)[0]?.trim() : `${file.path}#${row.number}:${column}`;
      if (!external) return note("missing-id", where);
      const id = idOf(external);
      if (opinions.has(id)) return note("duplicate-id", `${where}: ${external}`);
      const { critic, kind } = file.fields[column];
      opinions.set(id, {
        id, narratorId, critic: text(row, "critic") ?? critic ?? null, text: wording, kind: kind ?? "opinion", prov: [prov],
      });
    };

    const readLink = (row: Row, where: string) => {
      const teacherId = idIn(row, "teacherId");
      const studentId = idIn(row, "studentId");
      if (!teacherId || !studentId) return note("missing-id", where);
      const prov = provOf(row);
      if (!prov) return note("no-provenance", where);
      const written = text(row, "count");
      const count = written === undefined ? null : wholeNumber(written);
      if (written !== undefined && count === null) note("unreadable-value", `${where}: count is "${written}"`);
      statedLinks.push({ teacherId, studentId, statedBy: "table", ...(count !== null && { count }), prov, where });
    };

    const addChain = (external: string, members: string[], gaps: { index: number; claim: Claim }[], prov: Prov[], where: string) => {
      const id = idOf(external);
      if (chains.has(id)) return note("duplicate-id", `${where}: ${external}`);
      const studentFirst = file.order === "student-first";
      const order = members.map(idOf);
      if (studentFirst) order.reverse();
      chains.set(id, {
        id, order, prov,
        gapsAfter: gaps
          .map((g) => ({ ...g, index: studentFirst ? members.length - 2 - g.index : g.index }))
          .sort((a, b) => a.index - b.index),
      });
    };

    const readChain = (row: Row, where: string) => {
      const external = texts(row, file.id)[0]?.trim();
      if (!external) return note("missing-id", where);
      const prov = provOf(row);
      if (!prov) return note("no-provenance", where);
      const orderColumn = columnFor("order")!;
      const members = listItems(row, orderColumn);
      const written = row.values[orderColumn];
      if (members.some((m) => missing.has(m)) || (Array.isArray(written) && written.length !== members.length)) {
        // Dropping the unnamed person would join two narrators the source keeps apart.
        return note("dangling-chain", `${where}: a member is not identified`);
      }
      const gapColumn = columnFor("gaps");
      const gaps: { index: number; claim: Claim }[] = [];
      const cell = gapColumn ? row.values[gapColumn] : undefined;
      if (cell !== undefined && cell !== null && !missing.has(String(cell).trim())) {
        try {
          const items = (typeof cell === "string" ? JSON.parse(cell) : cell) as { index: number; text: string }[];
          for (const gap of items) {
            if (!Number.isInteger(gap.index) || gap.index < 0 || gap.index > members.length - 2 || typeof gap.text !== "string") throw new Error();
            gaps.push({ index: gap.index, claim: { raw: gap.text, prov: [prov] } });
          }
        } catch {
          // Showing the chain without its stated break would misreport the source.
          return note("unreadable-value", `${where}: ${gapColumn}`);
        }
      }
      addChain(external, members, gaps, [prov], where);
    };

    const readMembers = () => {
      const groups = new Map<string, { position: number; member: string; gap?: string; prov: Prov; where: string }[]>();
      // One lost member would silently close up a chain, so the whole chain goes with it.
      const broken = new Set<string>();
      for (const row of table.rows) {
        const where = `${file.path}#${row.number}`;
        const chain = text(row, "chainId")?.trim();
        const member = text(row, "narratorId")?.trim();
        const position = wholeNumber(text(row, "position") ?? "");
        const prov = provOf(row);
        if (chain && member && position !== null && prov) {
          const group = groups.get(chain) ?? [];
          groups.set(chain, group);
          if (group.some((g) => g.position === position)) {
            broken.add(chain);
            note("duplicate-id", `${where}: position ${position}`);
          }
          const gap = text(row, "gap");
          group.push({ position, member, ...(gap !== undefined && { gap }), prov, where });
        } else {
          if (chain) broken.add(chain);
          note(prov ? "missing-id" : "no-provenance", where);
        }
      }
      for (const [chain, group] of groups) {
        if (broken.has(chain)) continue;
        group.sort((a, b) => a.position - b.position);
        // A skipped number is a record that never arrived (a ragged row, a lost line).
        if (group[0].position > 1 || group.some((g, i) => g.position !== group[0].position + i)) {
          note("dangling-chain", `${group[0].where}: positions of ${chain} are not 1, 2, 3…`);
          continue;
        }
        if (group.at(-1)!.gap !== undefined) {
          note("unreadable-value", `${group.at(-1)!.where}: a break is stated after the last member of ${chain}`);
          continue;
        }
        const gaps = group.flatMap((g, index) =>
          g.gap !== undefined ? [{ index, claim: { raw: g.gap, prov: [g.prov] } }] : []);
        addChain(chain, group.map((g) => g.member), gaps, group.map((g) => g.prov), group[0].where);
      }
    };

    if (file.entity === "chain-member") return readMembers();
    const read = { narrator: readNarrator, opinion: readOpinion, link: readLink, chain: readChain }[file.entity];
    for (const row of table.rows) read(row, `${file.path}#${row.number}`);
  }

  // References are checked last, because a file may name narrators another file defines.
  for (const opinion of opinions.values()) {
    if (!narrators.has(opinion.narratorId)) {
      note("dangling-opinion", `${opinion.prov[0].recordRef}: ${opinion.narratorId}`);
      opinions.delete(opinion.id);
    } else if (opinion.critic === null) note("opinion-without-critic", opinion.prov[0].recordRef);
  }
  for (const chain of chains.values()) {
    const unknown = chain.order.find((id) => !narrators.has(id));
    if (unknown || chain.order.length < 2) {
      note("dangling-chain", `${chain.id}: ${unknown ?? "fewer than two narrators"}`);
      chains.delete(chain.id);
    }
  }

  const links = new Map<string, Link & { conflict?: boolean }>();
  const pair = (teacherId: Id, studentId: Id) => `${teacherId}\u0000${studentId}`;
  for (const { teacherId, studentId, statedBy, count, prov, where } of statedLinks) {
    if (teacherId === studentId) {
      note("self-link", `${where}: ${teacherId}`);
      continue;
    }
    if (!narrators.has(teacherId) || !narrators.has(studentId)) {
      note("dangling-link", `${where}: ${narrators.has(teacherId) ? studentId : teacherId}`);
      continue;
    }
    const key = pair(teacherId, studentId);
    const link = links.get(key);
    if (!link) {
      links.set(key, { teacherId, studentId, statedBy: [statedBy], ...(count !== undefined && { count }), prov: [prov] });
      continue;
    }
    if (!link.statedBy.includes(statedBy)) link.statedBy.push(statedBy);
    if (!link.prov.some((p) => JSON.stringify(p) === JSON.stringify(prov))) link.prov.push(prov);
    if (count !== undefined && !link.conflict) {
      if (link.count !== undefined && link.count !== count) {
        // Neither figure can be preferred without judging the sources.
        note("count-conflict", `${where}: ${link.count} / ${count}`);
        delete link.count;
        link.conflict = true;
      } else link.count = count;
    }
  }
  const STATED_ORDER: StatedBy[] = ["teacher", "student", "table"];
  for (const link of links.values()) {
    delete link.conflict;
    link.statedBy.sort((a, b) => STATED_ORDER.indexOf(a) - STATED_ORDER.indexOf(b));
    const { teacherId, studentId, statedBy } = link;
    if (statedBy.length === 1 && statedBy[0] !== "table") note("one-sided-link", `${teacherId} -> ${studentId} (${statedBy[0]} record)`);
    if (teacherId < studentId && links.has(pair(studentId, teacherId))) note("mutual-link", `${teacherId} <-> ${studentId}`);
  }

  const sameName = new Map<string, Id[]>();
  for (const n of narrators.values()) {
    const key = nameKey(n.display);
    sameName.set(key, [...(sameName.get(key) ?? []), n.id]);
  }
  for (const ids of sameName.values()) if (ids.length > 1) note("homonyms", ids.join(", "));
  for (const s of mapping.sources) if (!s.licence) note("licence-missing", s.id);

  const byId = (a: { id: Id }, b: { id: Id }) => compareText(a.id, b.id);
  const bundle: RijalBundle = {
    formatVersion: 1,
    dataset: { id: mapping.dataset.id, title: mapping.dataset.title, version: mapping.dataset.version, synthetic: mapping.dataset.synthetic },
    sources: mapping.sources
      .map((s) => ({
        id: idOf(s.id), title: s.title,
        ...(s.author && { author: s.author }), ...(s.edition && { edition: s.edition }), licence: s.licence || null,
      }))
      .sort(byId),
    schemes: (mapping.schemes ?? [])
      .map((s) => ({ id: idOf(s.id), label: s.label, classes: [...s.classes].sort((a, b) => a.ordinal - b.ordinal) }))
      .sort(byId),
    narrators: [...narrators.values()].sort(byId),
    opinions: [...opinions.values()].sort(byId),
    links: [...links.values()].sort((a, b) => compareText(a.teacherId, b.teacherId) || compareText(a.studentId, b.studentId)),
    chains: [...chains.values()].sort(byId),
  };
  const order = Object.keys(LEVELS);
  return {
    bundle,
    report: {
      counts: { narrators: narrators.size, opinions: opinions.size, links: links.size, chains: chains.size },
      issues: [...issues.values()].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)),
    },
  };
}

/** One entity per line: byte-stable, and a diff shows which narrator changed. */
export function serializeBundle(bundle: RijalBundle): string {
  const lists = (["sources", "schemes", "narrators", "opinions", "links", "chains"] as const).map((key) => {
    const items = (bundle[key] as unknown[]).map((item) => JSON.stringify(item));
    return `${JSON.stringify(key)}:[${items.length ? `\n${items.join(",\n")}\n` : ""}]`;
  });
  return `{"formatVersion":1,\n"dataset":${JSON.stringify(bundle.dataset)},\n${lists.join(",\n")}}\n`;
}

export function formatReport(report: ImportReport): string {
  const { counts, issues } = report;
  const lines = [`Imported ${counts.narrators} narrators, ${counts.opinions} opinions, ${counts.links} links, ${counts.chains} chains.`];
  for (const issue of issues) {
    lines.push(`\n[${issue.level}] ${issue.code}: ${issue.count}`, ...issue.samples.map((s) => `  ${s}`));
    if (issue.count > issue.samples.length) lines.push(`  ... and ${issue.count - issue.samples.length} more`);
  }
  return lines.join("\n");
}
