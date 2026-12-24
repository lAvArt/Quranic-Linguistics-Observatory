export const meta = {
  name: 'weekly-book-extraction',
  description: 'Spend the week\'s leftover model limits on the book extraction: Siyar facts, Jabal vol 1 pages, Mufahras concordance (Fable first, then Opus)',
  whenToUse: 'In the weekly window before the usage limits reset (Thursday midnight to Friday morning). Args come from tools/extraction/pending_jobs.py.',
  phases: [
    { title: 'Siyar', detail: 'one agent per 45k-char batch of biographies' },
    { title: 'Jabal', detail: 'one agent per 6 rendered pages of vol 1' },
    { title: 'Mufahras', detail: 'one agent per run of up to 6 scanned pages' },
  ],
}

// args: {siyar: ["b0172", ...], jabal: [[start, end, continuation], ...],
//        jabal_long: [[header, start, end], ...], muf: [[start, end], ...],
//        models?: [{label, model}, ...]}
// `models` is the ladder, tried in order. `label` is what gets recorded as the
// reader. `model` is required: without it an agent gets the user's default
// subagent model (Sonnet), not the session's, and the reader label would lie.
// Every job writes its own output file, so a job that dies half-way is simply
// listed again by pending_jobs.py next week.

const ROOT = 'd:\\Development\\Quranic-Linguistics-Observatory'
const pad = (n, w) => String(n).padStart(w, '0')
const STATUS = {
  type: 'object',
  properties: {
    ok: { type: 'boolean', description: 'output written and self-check passed' },
    items: { type: 'number', description: 'entries or rows written' },
    dropped: { type: 'number', description: 'facts dropped by the evidence check (Siyar), else 0' },
    note: { type: 'string', description: 'under 25 words: anything odd' },
  },
  required: ['ok', 'items', 'dropped', 'note'],
}

const siyarPrompt = (name, model) =>
`Extract structured biographical facts from al-Dhahabi's سير أعلام النبلاء (educational علم الرجال project). Repo root: ${ROOT}
1. Read and follow exactly: tools\\rijal\\EXTRACTION_SPEC.md (the verbatim \`ev\` rule and the required self-check).
2. Input: .rijal-sources\\derived\\batches\\${name}.jsonl (read all of it; use offset/limit for long files).
3. Output: .rijal-sources\\derived\\extracted\\${name}.jsonl (Write tool), one line per input biography, each with an extra field "_reader": "${model}". Then run the self-check \`python -X utf8 tools/rijal/validate_extraction.py ${name}\` from the repo root and fix until nothing is dropped.
Touch no other file. No web access. Return ok, entries written, facts still dropped, and a short note.`

const jabalPrompt = ([s, e, cont], model) =>
`Read pages of محمد حسن جبل، المعجم الاشتقاقي المؤصل لألفاظ القرآن الكريم into structured JSON. Repo root: ${ROOT}
1. Read and follow exactly: tools\\lexicon\\JABAL_READING_SPEC.md.
2. Your pages: ${s} to ${e} (.lexicon-cache\\jabal\\pages\\p${pad(s, 4)}.png … p${pad(e, 4)}.png; view each with the Read tool, right column first). Continuation page: p${pad(cont, 4)}.png${cont === e ? ' (none — this is the last page; mark a running entry continues:true)' : ''}.
3. Output JSONL with the Write tool: .lexicon-cache\\jabal\\extracted\\p${pad(s, 4)}.jsonl, every entry with an extra field "_reader": "${model}". Then check every line parses: python -X utf8 -c "import json;[json.loads(l) for l in open(r'.lexicon-cache\\jabal\\extracted\\p${pad(s, 4)}.jsonl',encoding='utf-8')];print('ok')" (from the repo root) and fix any error. If your pages hold no entry headers at all, write an empty file.
Touch no other file. No web access. Return ok, entries written, dropped=0, and a short note.`

const longPrompt = ([header, s, e], model) =>
`Read ONE long entry of محمد حسن جبل، المعجم الاشتقاقي المؤصل لألفاظ القرآن الكريم into structured JSON. Repo root: ${ROOT}
1. Read and follow exactly: tools\\lexicon\\JABAL_READING_SPEC.md.
2. The entry is ${header}. It starts on image page ${s} and ends on page ${e}, just before the next entry's header (.lexicon-cache\\jabal\\pages\\p${pad(s, 4)}.png … p${pad(e, 4)}.png; view each with the Read tool, right column first). An earlier reading cut it short, so read it whole; do not open that reading.
3. Output one JSON line with the Write tool: .lexicon-cache\\jabal\\extracted\\long-p${pad(s, 4)}.jsonl, "page": ${s}, "continues": false, with an extra field "_reader": "${model}". Check that it parses with python -X utf8 and json.loads.
Touch no other file. No web access. Return ok, items=1, dropped=0, and a short note.`

const mufPrompt = ([s, e], model) =>
`Transcribe scanned pages of المعجم المفهرس لألفاظ القرآن الكريم (Abd al-Baqi) into tables. Repo root: ${ROOT}
1. Read and follow exactly: tools\\lexicon\\MUFAHRAS_OCR_SPEC.md.
2. Pages ${s} to ${e}. Each page has tiles .lexicon-cache\\tiles\\pNNNN-0.png … pNNNN-4.png (e.g. p${pad(s, 4)}-0.png); view them with the Read tool. Look closely at digits and at ك vs م. Transcribe only what is printed; do not consult any Quran text.
3. Write one file per page with the Write tool: .lexicon-cache\\fable-out\\pNNNN.md (p${pad(s, 4)}.md … p${pad(e, 4)}.md), with the extra header line \`reader: ${model}\` after the folio line. If a page is not a concordance page (index, front/back matter), write just \`# page N\`, \`reader: ${model}\` and \`skip: <one-line reason>\`.
Touch no other file. No web access. Return ok, total rows written, dropped=0, and a short note.`

const jobs = [
  ...(args.siyar || []).map(n => ({ kind: 'Siyar', label: 'siyar ' + n, prompt: m => siyarPrompt(n, m) })),
  ...(args.jabal || []).map(g => ({ kind: 'Jabal', label: `jabal ${g[0]}-${g[1]}`, prompt: m => jabalPrompt(g, m) })),
  ...(args.jabal_long || []).map(g => ({ kind: 'Jabal', label: `jabal long ${g[1]}-${g[2]}`, prompt: m => longPrompt(g, m) })),
  ...(args.muf || []).map(g => ({ kind: 'Mufahras', label: `mufahras ${g[0]}-${g[1]}`, prompt: m => mufPrompt(g, m) })),
]
log(`${jobs.length} jobs queued: ` + ['Siyar', 'Jabal', 'Mufahras'].map(k => `${jobs.filter(j => j.kind === k).length} ${k}`).join(', '))

// Model ladder. An agent that hits a usage limit comes back empty (null) or
// throws; after two such failures a model counts as spent for this run and
// every later job goes straight to the next one. When the last model is spent,
// the rest are left for next week instead of failing one by one.
const LADDER = args.models || [{ label: 'fable', model: 'fable' }, { label: 'opus', model: 'opus' }]
if (LADDER.some(m => !m.model || !m.label)) throw new Error('every models entry needs both label and model')
const fails = Object.fromEntries(LADDER.map(m => [m.label, 0]))
const SPENT_AFTER = 2
const spent = label => fails[label] >= SPENT_AFTER

async function runJob(job) {
  for (const rung of LADDER) {
    const model = rung.label
    if (spent(model)) continue
    let r = null
    try {
      r = await agent(job.prompt(model), { label: `${job.label} (${model})`, phase: job.kind, model: rung.model, agentType: 'general-purpose', schema: STATUS })
    } catch (err) {
      r = null
    }
    if (r) {
      fails[model] = 0
      return { label: job.label, kind: job.kind, model, ...r }
    }
    fails[model] += 1
    if (spent(model)) log(`${model} looks spent (limit); moving on`)
  }
  return { label: job.label, kind: job.kind, model: null, ok: false, items: 0, dropped: 0, note: 'left for next week: limits spent' }
}

const results = (await pipeline(jobs, runJob)).filter(Boolean)
const byKind = k => results.filter(r => r.kind === k && r.model)
const leftover = results.filter(r => !r.model)
const attention = results.filter(r => r.model && (!r.ok || r.dropped > 0))
log(`done ${results.length - leftover.length}/${jobs.length}; ${leftover.length} left for next week; ${attention.length} need attention`)
return {
  totals: ['Siyar', 'Jabal', 'Mufahras'].map(k => ({
    kind: k, jobs: byKind(k).length, items: byKind(k).reduce((a, r) => a + (r.items || 0), 0),
    by_model: Object.fromEntries(LADDER.map(m => [m.label, byKind(k).filter(r => r.model === m.label).length])),
  })),
  left_for_next_week: leftover.length,
  attention: attention.map(r => `${r.label} [${r.model}]: ok=${r.ok} dropped=${r.dropped} ${r.note}`),
}
