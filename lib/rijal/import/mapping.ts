import { FORMATS, type Format } from "@/lib/rijal/import/readers";
import { NAME_KINDS } from "@/lib/rijal/types";

/** Where one column goes. Anything the source wrote is copied; nothing is interpreted. */
export interface FieldMapping {
  to: string;
  /** Overrides the file's `defaultSource` for this column. */
  source?: string;
  /** The source that quotes `source`. */
  via?: string;
  /** For `tabaqa`: the scheme, and the ordinal each written value stands for. */
  scheme?: string;
  values?: Record<string, number>;
  /** For `note`. */
  topic?: string;
  /** For `opinion` on a narrator file. */
  kind?: "opinion" | "rank";
  critic?: string;
}

export interface FileMapping {
  /** Relative to the mapping file. */
  path: string;
  format?: Format;
  /** Dotted path to the list inside a JSON file. */
  recordsPath?: string;
  entity: Entity;
  id?: string;
  defaultSource?: string;
  /** Cell values that mean "not stated". Default: only the empty cell. */
  missing?: string[];
  /** Tried on list cells. "json" reads `[1, 2]`; any other entry is a separator. */
  listSeparators?: string[];
  /** Chains only: which end the source writes first. */
  order?: "teacher-first" | "student-first";
  fields: Record<string, FieldMapping>;
}

export interface Mapping {
  /** Set by a person who has checked the mapping against the source. */
  confirmed: boolean;
  dataset: { id: string; title: string; version: string; synthetic: boolean };
  sources: { id: string; title: string; author?: string; edition?: string; licence?: string | null }[];
  schemes?: { id: string; label: string; classes: { ordinal: number; label: string }[] }[];
  files: FileMapping[];
}

const SHARED = ["source", "locator", "ignore"];
const TARGETS = {
  narrator: [...NAME_KINDS.map((k) => `name.${k}`), "birth", "death", "place", "tabaqa", "note", "opinion", "teachers", "students", ...SHARED],
  opinion: ["narratorId", "critic", "text", ...SHARED],
  link: ["teacherId", "studentId", "count", ...SHARED],
  chain: ["order", "gaps", ...SHARED],
  "chain-member": ["chainId", "position", "narratorId", "gap", ...SHARED],
} as const;
export type Entity = keyof typeof TARGETS;

const REQUIRED: Record<Entity, string[]> = {
  narrator: [],
  opinion: ["narratorId", "text"],
  link: ["teacherId", "studentId"],
  chain: ["order"],
  "chain-member": ["chainId", "position", "narratorId"],
};

/** Targets that take several columns; two columns for any other target would overwrite each other. */
const REPEATABLE = new Set(["ignore", "birth", "death", "place", "tabaqa", "note", "opinion", ...NAME_KINDS.map((k) => `name.${k}`)]);

/** Throws with every problem at once, so a mapping is fixed in one round. */
export function checkMapping(mapping: Mapping): void {
  const problems: string[] = [];
  if (mapping.confirmed !== true) {
    problems.push(`"confirmed" is not true. Check each column against the source, then set it by hand.`);
  }
  if (!/^[a-z0-9-]+$/.test(mapping.dataset?.id ?? "")) problems.push("dataset.id must use only a-z, 0-9 and -");
  for (const key of ["title", "version"] as const) if (!mapping.dataset?.[key]) problems.push(`dataset.${key} is missing`);
  if (typeof mapping.dataset?.synthetic !== "boolean") problems.push("dataset.synthetic must be true or false");

  const unique = (what: string, ids: string[]) => {
    ids.forEach((id, i) => ids.indexOf(id) !== i && problems.push(`${what} "${id}" is defined twice`));
    return new Set(ids);
  };
  const sources = unique("source", (mapping.sources ?? []).map((s) => s.id));
  unique("scheme", (mapping.schemes ?? []).map((s) => s.id));
  for (const s of mapping.schemes ?? []) unique(`scheme "${s.id}" ordinal`, s.classes.map((c) => String(c.ordinal)));
  if (!mapping.files?.length) problems.push("files is empty");

  for (const file of mapping.files ?? []) {
    const at = `${file.path}: `;
    const targets: readonly string[] | undefined = TARGETS[file.entity];
    if (!targets) {
      problems.push(`${at}unknown entity "${file.entity}"`);
      continue;
    }
    if (!file.fields) {
      problems.push(`${at}"fields" is missing`);
      continue;
    }
    if (file.format && !FORMATS.includes(file.format)) problems.push(`${at}unknown format "${file.format}"`);
    // Splitting on "" would turn the id 12 into the ids 1 and 2.
    if (file.listSeparators?.includes("")) problems.push(`${at}a list separator is empty`);
    const used = Object.values(file.fields).map((f) => f.to);
    if ((file.entity === "narrator" || file.entity === "chain") && !file.id) problems.push(`${at}"id" is missing`);
    for (const target of REQUIRED[file.entity]) if (!used.includes(target)) problems.push(`${at}no column is mapped to "${target}"`);
    for (const target of new Set(used)) {
      if (!REPEATABLE.has(target) && used.filter((u) => u === target).length > 1) problems.push(`${at}two columns are mapped to "${target}"`);
    }
    // A misspelt order must not pass for the default: it would swap teachers and students.
    if (file.entity.startsWith("chain") && file.order !== "teacher-first" && file.order !== "student-first") problems.push(`${at}"order" must be teacher-first or student-first`);
    if (file.defaultSource && !sources.has(file.defaultSource)) problems.push(`${at}unknown source "${file.defaultSource}"`);
    for (const [column, field] of Object.entries(file.fields)) {
      if (!targets.includes(field.to)) problems.push(`${at}column "${column}" has unknown target "${field.to}"`);
      for (const id of [field.source, field.via]) if (id && !sources.has(id)) problems.push(`${at}column "${column}" names unknown source "${id}"`);
      if (field.to === "tabaqa") {
        const scheme = mapping.schemes?.find((s) => s.id === field.scheme);
        if (!scheme) problems.push(`${at}column "${column}" needs a known scheme`);
        for (const [value, ordinal] of Object.entries(field.values ?? {})) {
          if (scheme && !scheme.classes.some((c) => c.ordinal === ordinal)) problems.push(`${at}column "${column}" puts "${value}" in class ${JSON.stringify(ordinal)}, which scheme "${scheme.id}" does not have`);
        }
      }
      // An unknown kind would be imported and then shown under no heading.
      if (field.kind && field.kind !== "opinion" && field.kind !== "rank") problems.push(`${at}column "${column}" has unknown kind "${field.kind}"`);
      if (field.to === "note" && !field.topic) problems.push(`${at}column "${column}" needs a topic`);
    }
  }
  if (problems.length) throw new Error(`The mapping cannot be used:\n- ${problems.join("\n- ")}`);
}
