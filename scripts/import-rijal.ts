/**
 * Import a narrator dataset (علم الرجال) into the bundle the map reads.
 *
 *   npm run data:rijal -- --inspect <file> [--format csv] [--records-path a.b]
 *   npm run data:rijal -- --mapping <mapping.json> --out data/rijal/local/bundle.json
 *
 * Inspect first, write the mapping by hand, then import. See docs/RIJAL_DATA.md.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildBundle, formatReport, serializeBundle } from "../lib/rijal/import/build";
import { formatInspection, inspectTable } from "../lib/rijal/import/inspect";
import { checkMapping, type Mapping } from "../lib/rijal/import/mapping";
import { decodeUtf8, formatOf, readTable, type Format } from "../lib/rijal/import/readers";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function isInside(folder: string, file: string): boolean {
  const relative = path.relative(folder, file);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Real data inside the repo may only go where git ignores it, and never into public/. */
function checkDestination(out: string, synthetic: boolean): void {
  if (isInside(path.join(REPO, "public"), out)) throw new Error("public/ is served to everyone; choose another place");
  if (!synthetic && isInside(REPO, out) && !isInside(path.join(REPO, "data/rijal/local"), out)) {
    throw new Error("Inside this repo, real data may only be written to data/rijal/local/");
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      inspect: { type: "string" },
      format: { type: "string" },
      "records-path": { type: "string" },
      mapping: { type: "string" },
      out: { type: "string" },
    },
  });

  if (values.inspect) {
    const text = decodeUtf8(await fs.readFile(values.inspect));
    const format = (values.format as Format | undefined) ?? formatOf(values.inspect);
    const table = readTable(text, format, values["records-path"]);
    console.log(formatInspection(table, inspectTable(table)));
    return;
  }

  if (!values.mapping || !values.out) throw new Error("Use --inspect <file>, or --mapping <file> with --out <file>");
  const mapping = JSON.parse((await fs.readFile(values.mapping, "utf8")).replace(/^\uFEFF/, "")) as Mapping;
  checkMapping(mapping);
  const out = path.resolve(values.out);
  checkDestination(out, mapping.dataset.synthetic);

  const folder = path.dirname(path.resolve(values.mapping));
  const tables = await Promise.all(mapping.files.map(async (file) => {
    try {
      return readTable(decodeUtf8(await fs.readFile(path.resolve(folder, file.path))), file.format ?? formatOf(file.path), file.recordsPath);
    } catch (error) {
      throw new Error(`${file.path}: ${error instanceof Error ? error.message : error}`, { cause: error });
    }
  }));
  const { bundle, report } = buildBundle(mapping, tables);
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, serializeBundle(bundle));
  const reportPath = out.replace(/(\.json)?$/, ".report.json");
  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`${formatReport(report)}\n\nWrote ${out}\nReport ${reportPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
