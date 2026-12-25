export const meta = {
  name: 'rijal-split-books',
  description: 'One agent per rijal book without a mark per person: write a splitter, run it, check it against the text',
  whenToUse: 'Once, for the books that split_works.py cannot split. args: {books: [{key, file, about}]}',
  phases: [{ title: 'Split', detail: 'one agent per book' }, { title: 'Check', detail: 'a second reader samples the result' }],
}
const ROOT = 'd:\\Development\\Quranic-Linguistics-Observatory'
const DONE = { type: 'object', properties: { ok: { type: 'boolean' }, records: { type: 'number' }, share_of_text: { type: 'number', description: 'share of the book text that ended up in records, 0-1' }, what: { type: 'string', description: 'what a record is and what is left out, under 60 words' } }, required: ['ok', 'records', 'share_of_text', 'what'] }
const SEEN = { type: 'object', properties: { sampled: { type: 'number' }, right: { type: 'number' }, wrong: { type: 'array', items: { type: 'string' }, description: 'id: what is wrong' }, usable: { type: 'boolean' }, advice: { type: 'string' } }, required: ['sampled', 'right', 'wrong', 'usable', 'advice'] }

const make = b =>
`Split a classical Arabic rijal book into one record per person (or per statement about a person). Repo root: ${ROOT}
Book: ${b.key}. Source: .rijal-sources\\openiti\\${b.file} (OpenITI mARkdown; "PageV01P023" ends page 23 of vol 1; "~~" continues a line; "### |" are headings). ${b.about}
1. See how the sister books are split: tools\\rijal\\split_works.py (read-only: do not edit it) and one line of .rijal-sources\\derived\\works\\kashif.jsonl for the record shape.
2. Read several stretches of the source (start, middle, end) and work out what marks a new person: a number, a line opening with a name, a lemma, "سألت أبا داود عن X", and so on. The file has no reliable mark, which is why it was left over.
3. Write tools\\rijal\\books\\${b.key}.py: a small script, plain Python, docstring on top saying what the book is, how it is cut and what is left out; import helpers (clean, fold, paragraphs, dated, bare_name, DEATH_RE, BIRTH_RE …) from the scripts in tools\\rijal by putting that folder on sys.path. It writes .rijal-sources\\derived\\works-extra\\${b.key}.jsonl with: id ("${b.key}-v01-p23", "-2" for the next on that page, or the book's own number), work, num, vol, page, female, sigla [], name (the person's name only, at least ism and one more element where the text gives it), header (opening words, up to 300 characters), section [], nazil null, deaths, births, chars, text. If one passage speaks of several people, make a record for the person it is about and leave out what is about nobody. For a book ordered by year, take the obituaries and give death_range [year, year].
4. Run it, look at 40 random records against the source, and repair until at least 95 in 100 have the right name and the right text. Every text must be the book's own words.
Do not touch other files. No web, no subagents. No model-written records: the script must do the cutting. Return ok, the number of records, the share of the text that is covered, and what a record is.`

const check = (b, d) =>
`Check a split of a classical Arabic rijal book that another reader made. Repo root: ${ROOT}
Source: .rijal-sources\\openiti\\${b.file}. Result: .rijal-sources\\derived\\works-extra\\${b.key}.jsonl (made by tools\\rijal\\books\\${b.key}.py). The maker says: ${d.what}
Take 40 records at random (python -X utf8, random.seed(7)), and find each in the source with a little of what stands before and after it. A record is wrong if the name is not the name of the person spoken of, is cut short or runs on into other words, if the text starts or ends in the wrong place, or if the record is not about a person. Also look at three stretches of the source for people the split missed. If a wrong pattern repeats and has a simple cause, repair the script, run it and sample 40 again (seed 8); report the final numbers. Touch only that script and its output. No web, no subagents.
Return sampled, right, the wrong ones, whether the book is usable (at least 93 in 100 right), and advice.`

return await pipeline(args.books,
  b => agent(make(b), { label: `split ${b.key}`, phase: 'Split', model: 'opus', agentType: 'general-purpose', schema: DONE }),
  (d, b) => d && agent(check(b, d), { label: `check ${b.key}`, phase: 'Check', model: 'opus', agentType: 'general-purpose', schema: SEEN }).then(c => ({ key: b.key, ...d, check: c })))
