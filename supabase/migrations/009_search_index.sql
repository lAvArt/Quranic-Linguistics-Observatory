-- Migration 009: The search index in the database: word parts, topics, root senses
--
-- The site's search page answers in the browser from the files under public/data.
-- This puts the same index in the database for the API and for later server-side
-- search, and mends corpus_tokens, whose text was seeded with page-font codes.
--
-- Only adds: two columns, three tables, two functions. No table or column of
-- another app on this project is touched. The rows are written afterwards by
-- scripts/load-search-index.ts, from the files the site itself uses.

-- ─────────────────────────────────────────────────────────────────
-- 1. corpus_tokens: the exact tag, and everything the word is made of
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE corpus_tokens
    ADD COLUMN IF NOT EXISTS tag        TEXT   NOT NULL DEFAULT '',   -- Quranic Arabic Corpus tag, e.g. ACC
    ADD COLUMN IF NOT EXISTS part_codes TEXT[] NOT NULL DEFAULT '{}'; -- lib/search/parts/codes.ts, e.g. {pre.w,att.3MP}

CREATE INDEX IF NOT EXISTS idx_corpus_tokens_part_codes
    ON corpus_tokens USING GIN (part_codes);

-- ─────────────────────────────────────────────────────────────────
-- 2. corpus_parts: one row for each part of each word (وَ + لَ + هُمْ)
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS corpus_parts (
    token_id  TEXT     NOT NULL REFERENCES corpus_tokens(id) ON DELETE CASCADE,
    part      SMALLINT NOT NULL CHECK (part >= 1),
    text      TEXT     NOT NULL,
    codes     TEXT[]   NOT NULL,
    PRIMARY KEY (token_id, part)
);

-- ─────────────────────────────────────────────────────────────────
-- 3. ayah_topics: what each verse is about. AI-assisted, and says so.
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ayah_topics (
    ayah_id      TEXT        PRIMARY KEY REFERENCES ayahs(id) ON DELETE CASCADE,
    topics_en    TEXT[]      NOT NULL,
    topics_ar    TEXT[]      NOT NULL,
    words_en     TEXT[]      NOT NULL DEFAULT '{}',
    words_ar     TEXT[]      NOT NULL DEFAULT '{}',
    -- 'ai' until a person has read it
    origin       TEXT        NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'reviewed')),
    -- the terms as the search compares them: folded letters, word endings off
    search_en    TEXT        NOT NULL DEFAULT '',
    search_ar    TEXT        NOT NULL DEFAULT '',
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', search_en || ' ' || search_ar)
    ) STORED,
    CHECK (cardinality(topics_en) = cardinality(topics_ar))
);

CREATE INDEX IF NOT EXISTS idx_ayah_topics_search_vector
    ON ayah_topics USING GIN (search_vector);

-- ─────────────────────────────────────────────────────────────────
-- 4. root_senses: the general sense of a root, in both languages
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS root_senses (
    root      TEXT PRIMARY KEY,
    sense_en  TEXT NOT NULL,
    sense_ar  TEXT NOT NULL,
    origin    TEXT NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'reviewed'))
);

-- ─────────────────────────────────────────────────────────────────
-- 5. Access: anyone reads, only the service role writes (as in 005)
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE corpus_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ayah_topics  ENABLE ROW LEVEL SECURITY;
ALTER TABLE root_senses  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "corpus_parts_public_read" ON corpus_parts;
CREATE POLICY "corpus_parts_public_read" ON corpus_parts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "ayah_topics_public_read" ON ayah_topics;
CREATE POLICY "ayah_topics_public_read" ON ayah_topics FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "root_senses_public_read" ON root_senses;
CREATE POLICY "root_senses_public_read" ON root_senses FOR SELECT TO anon, authenticated USING (true);

REVOKE ALL ON corpus_parts, ayah_topics, root_senses FROM anon, authenticated;
GRANT SELECT ON corpus_parts, ayah_topics, root_senses TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON corpus_parts, ayah_topics, root_senses TO service_role;

-- ─────────────────────────────────────────────────────────────────
-- 6. Functions
-- ─────────────────────────────────────────────────────────────────

-- Words that have every one of these parts, in mushaf order.
CREATE OR REPLACE FUNCTION search_corpus_parts(
    codes    TEXT[],
    limit_n  INT DEFAULT 50,
    offset_n INT DEFAULT 0
)
RETURNS TABLE (id TEXT, sura SMALLINT, ayah SMALLINT, "position" SMALLINT, text TEXT, root TEXT, lemma TEXT, tag TEXT)
LANGUAGE SQL STABLE
SET search_path = public, pg_catalog
AS $$
    SELECT ct.id, ct.sura, ct.ayah, ct.position, ct.text, ct.root, ct.lemma, ct.tag
    FROM corpus_tokens ct
    WHERE cardinality(codes) > 0 AND ct.part_codes @> codes
    ORDER BY ct.sura, ct.ayah, ct.position
    LIMIT LEAST(GREATEST(limit_n, 1), 200) OFFSET GREATEST(offset_n, 0);
$$;

-- Verses about something. `query` is prepared by the caller (lib/search/topics).
CREATE OR REPLACE FUNCTION search_ayah_topics(
    query    TEXT,
    limit_n  INT DEFAULT 20
)
RETURNS TABLE (ayah_id TEXT, topics_en TEXT[], topics_ar TEXT[], origin TEXT, rank REAL)
LANGUAGE SQL STABLE
SET search_path = public, pg_catalog
AS $$
    SELECT t.ayah_id, t.topics_en, t.topics_ar, t.origin,
           ts_rank_cd(t.search_vector, websearch_to_tsquery('simple', query)) AS rank
    FROM ayah_topics t
    WHERE t.search_vector @@ websearch_to_tsquery('simple', query)
    ORDER BY rank DESC, t.ayah_id
    LIMIT LEAST(GREATEST(limit_n, 1), 100);
$$;

REVOKE EXECUTE ON FUNCTION search_corpus_parts(TEXT[], INT, INT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION search_ayah_topics(TEXT, INT)         FROM PUBLIC;
GRANT EXECUTE ON FUNCTION search_corpus_parts(TEXT[], INT, INT)  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION search_ayah_topics(TEXT, INT)          TO anon, authenticated, service_role;
