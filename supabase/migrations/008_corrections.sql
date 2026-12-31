-- Migration 008: Public corrections: proposals, votes, maintainers, decisions
--
-- Anyone signed in can propose a correction; nobody can change the data with it.
-- These tables are a queue beside the data, never part of it: an accepted proposal
-- is applied by the next local rebuild (tools/rijal/corrections.py).
--
-- The browser talks to PostgREST with a public key, so every rule that matters is
-- here and not only in the API routes:
--   • a user inserts own proposals and reads own proposals, and cannot update them
--   • status, check result, author and dates are not insertable: they have no grant
--   • trust is computed from the log at the moment of asking; it is stored nowhere
--   • only maintainers decide, through one function that also writes the log
--   • the log only grows
--   • closed (correction_settings.open = false) means closed here too, except for
--     maintainers, who can try the tool before it opens
--
-- Tables carry the prefix correction_ because the project is shared with other apps.

-- ─────────────────────────────────────────────────────────────────
-- 1. Tables
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS correction_settings (
    id    BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    open  BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO correction_settings (id, open) VALUES (TRUE, FALSE) ON CONFLICT DO NOTHING;

-- What can be corrected. Roots and meanings are added later by adding rows here.
CREATE TABLE IF NOT EXISTS correction_targets (
    dataset  TEXT NOT NULL,
    field    TEXT NOT NULL,
    PRIMARY KEY (dataset, field)
);
INSERT INTO correction_targets (dataset, field) VALUES
    ('rijal.people', 'name'),     ('rijal.people', 'known'),
    ('rijal.people', 'name_en'),  ('rijal.people', 'kunya'),
    ('rijal.people', 'nisba'),    ('rijal.people', 'born'),
    ('rijal.people', 'died'),     ('rijal.people', 'place'),
    ('rijal.people', 'teacher'),  ('rijal.people', 'student'),
    ('rijal.people', 'person')    -- the record itself: two men in one
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS correction_maintainers (
    user_id   UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name      TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    added_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS correction_proposals (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- a deleted account leaves its proposals behind without a name
    author          UUID        DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
    -- 'review': a doubtful case found by the pipeline, loaded by a local script
    origin          TEXT        NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'review')),
    dataset         TEXT        NOT NULL,
    record_id       TEXT        NOT NULL CHECK (char_length(record_id) BETWEEN 1 AND 120),
    record_label    TEXT        NOT NULL DEFAULT '' CHECK (char_length(record_label) <= 300),
    field           TEXT        NOT NULL,
    -- hash of value and source of the fact shown; NULL when something is missing
    fact_id         TEXT        CHECK (char_length(fact_id) <= 64),
    action          TEXT        NOT NULL CHECK (action IN ('change', 'add', 'remove', 'split', 'flag')),
    current_value   JSONB       CHECK (jsonb_typeof(current_value) = 'object' AND octet_length(current_value::text) <= 4000),
    proposed_value  JSONB       CHECK (jsonb_typeof(proposed_value) = 'object' AND octet_length(proposed_value::text) <= 8000),
    source_key      TEXT        CHECK (char_length(source_key) <= 60),
    source_title    TEXT        NOT NULL DEFAULT '' CHECK (char_length(source_title) <= 300),
    volume          TEXT        NOT NULL DEFAULT '' CHECK (char_length(volume) <= 20),
    page            TEXT        NOT NULL DEFAULT '' CHECK (char_length(page) <= 20),
    quote           TEXT        NOT NULL DEFAULT '' CHECK (char_length(quote) <= 2000),
    reason          TEXT        NOT NULL DEFAULT '' CHECK (char_length(reason) <= 2000),
    status          TEXT        NOT NULL DEFAULT 'open'
                                CHECK (status IN ('open', 'accepted', 'rejected', 'duplicate', 'closed', 'withdrawn')),
    check_result    TEXT        NOT NULL DEFAULT 'pending'
                                CHECK (check_result IN ('pending', 'found', 'not_found', 'not_held', 'no_quote', 'no_record')),
    check_detail    JSONB,
    checked_at      TIMESTAMPTZ,
    released_in     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (dataset, field) REFERENCES correction_targets (dataset, field),
    CHECK ((action = 'flag') = (origin = 'review')),
    CHECK (action NOT IN ('change', 'add') OR (proposed_value IS NOT NULL AND char_length(quote) >= 4)),
    CHECK (action NOT IN ('change', 'remove') OR current_value IS NOT NULL),
    CHECK (action NOT IN ('remove', 'split') OR char_length(quote) >= 4 OR char_length(reason) >= 10),
    CHECK ((action = 'split') = (field = 'person') OR action = 'flag'),
    CHECK (action NOT IN ('change', 'add') OR source_key IS NOT NULL OR source_title <> '')
);

CREATE INDEX IF NOT EXISTS idx_correction_proposals_author ON correction_proposals (author, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_correction_proposals_status ON correction_proposals (status, origin, created_at);
CREATE INDEX IF NOT EXISTS idx_correction_proposals_record ON correction_proposals (dataset, record_id);
-- the same person does not send the same thing twice while it is open
CREATE UNIQUE INDEX IF NOT EXISTS uq_correction_proposals_open
    ON correction_proposals (author, dataset, record_id, field, action, COALESCE(fact_id, ''), md5(COALESCE(proposed_value::text, '')))
    WHERE status = 'open' AND origin = 'user';
-- loading the review cases twice adds nothing
CREATE UNIQUE INDEX IF NOT EXISTS uq_correction_proposals_review
    ON correction_proposals (dataset, record_id, field, fact_id)
    WHERE origin = 'review';

CREATE TABLE IF NOT EXISTS correction_votes (
    proposal_id  UUID        NOT NULL REFERENCES correction_proposals(id) ON DELETE CASCADE,
    voter        UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    agree        BOOLEAN     NOT NULL,
    note         TEXT        NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
    voted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (proposal_id, voter)
);
CREATE INDEX IF NOT EXISTS idx_correction_votes_voter ON correction_votes (voter);

-- Append-only. decided_by has no foreign key: the log outlives accounts.
CREATE TABLE IF NOT EXISTS correction_decisions (
    id            BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    proposal_id   UUID        NOT NULL REFERENCES correction_proposals(id) ON DELETE RESTRICT,
    decision      TEXT        NOT NULL
                              CHECK (decision IN ('accepted', 'rejected', 'duplicate', 'closed', 'reopened', 'withdrawn')),
    note          TEXT        NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
    duplicate_of  UUID        REFERENCES correction_proposals(id) ON DELETE RESTRICT,
    check_result  TEXT        NOT NULL,           -- as it was when decided
    decided_by    UUID,
    own           BOOLEAN     NOT NULL,           -- decided by the author himself
    decided_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_correction_decisions_proposal ON correction_decisions (proposal_id, id DESC);

CREATE OR REPLACE FUNCTION correction_log_only_grows() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public, pg_catalog AS $$
BEGIN
    RAISE EXCEPTION 'correction_decisions is append-only' USING ERRCODE = '42501';
END $$;

DROP TRIGGER IF EXISTS correction_decisions_append_only ON correction_decisions;
CREATE TRIGGER correction_decisions_append_only
    BEFORE UPDATE OR DELETE ON correction_decisions
    FOR EACH ROW EXECUTE FUNCTION correction_log_only_grows();
DROP TRIGGER IF EXISTS correction_decisions_no_truncate ON correction_decisions;
CREATE TRIGGER correction_decisions_no_truncate
    BEFORE TRUNCATE ON correction_decisions
    FOR EACH STATEMENT EXECUTE FUNCTION correction_log_only_grows();

-- ─────────────────────────────────────────────────────────────────
-- 2. Who is asking
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION correction_is_maintainer() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
    SELECT EXISTS (SELECT 1 FROM correction_maintainers WHERE user_id = auth.uid());
$$;

-- Anonymous sign-ins are 'authenticated' for Postgres; they may not submit.
CREATE OR REPLACE FUNCTION correction_may_submit() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
    SELECT auth.uid() IS NOT NULL
       AND NOT COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, FALSE)
       AND (COALESCE((SELECT open FROM correction_settings), FALSE)
            OR EXISTS (SELECT 1 FROM correction_maintainers WHERE user_id = auth.uid()));
$$;

-- Trust: the mean of a Beta distribution that starts at 1 good to 4 bad (0.20), so
-- one lucky acceptance gives 0.33 and it takes five without a rejection to reach the
-- 0.60 of a reviewer. A vote that the decision bore out counts half a proposal.
-- What someone decided himself never counts for him.
CREATE OR REPLACE FUNCTION correction_trust_of(p_user UUID) RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
    WITH last AS (
        SELECT DISTINCT ON (d.proposal_id) d.proposal_id, d.decided_by
        FROM correction_decisions d
        WHERE d.decision IN ('accepted', 'rejected')
        ORDER BY d.proposal_id, d.id DESC
    ), marks AS (
        SELECT p.status = 'accepted' AS good, 1.0 AS w
        FROM correction_proposals p JOIN last l ON l.proposal_id = p.id
        WHERE p.author = p_user AND p.status IN ('accepted', 'rejected') AND l.decided_by IS DISTINCT FROM p_user
        UNION ALL
        SELECT v.agree = (p.status = 'accepted'), 0.5
        FROM correction_votes v JOIN correction_proposals p ON p.id = v.proposal_id JOIN last l ON l.proposal_id = p.id
        WHERE v.voter = p_user AND p.status IN ('accepted', 'rejected') AND l.decided_by IS DISTINCT FROM p_user
    )
    SELECT ROUND((1 + COALESCE(SUM(w) FILTER (WHERE good), 0)) / (5 + COALESCE(SUM(w), 0)), 3) FROM marks;
$$;

CREATE OR REPLACE FUNCTION correction_is_reviewer() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
    SELECT correction_may_submit() AND (correction_is_maintainer() OR correction_trust_of(auth.uid()) >= 0.6);
$$;

CREATE OR REPLACE FUNCTION correction_me()
RETURNS TABLE (may_submit BOOLEAN, maintainer BOOLEAN, reviewer BOOLEAN, trust NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
    SELECT correction_may_submit(), correction_is_maintainer(), correction_is_reviewer(), correction_trust_of(auth.uid());
$$;

-- ─────────────────────────────────────────────────────────────────
-- 3. Limits per account, counted here so that no route can be bypassed
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION correction_before_insert() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
    IF NEW.origin <> 'user' THEN
        RETURN NEW;  -- column grants keep users from getting here
    END IF;
    IF NOT correction_may_submit() THEN
        RAISE EXCEPTION 'corrections are closed' USING ERRCODE = 'QC004';
    END IF;
    IF correction_is_maintainer() THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('correction:' || NEW.author::text, 0));
    IF (SELECT COUNT(*) FROM correction_proposals WHERE author = NEW.author AND created_at > NOW() - INTERVAL '1 day') >= 30
       OR (SELECT COUNT(*) FROM correction_proposals WHERE author = NEW.author AND status = 'open') >= 100 THEN
        RAISE EXCEPTION 'too many proposals' USING ERRCODE = 'QC001';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS correction_proposals_before_insert ON correction_proposals;
CREATE TRIGGER correction_proposals_before_insert
    BEFORE INSERT ON correction_proposals
    FOR EACH ROW EXECUTE FUNCTION correction_before_insert();

-- ─────────────────────────────────────────────────────────────────
-- 4. What a user can do besides inserting: withdraw, vote, decide
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION correction_withdraw(p_id UUID) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE p correction_proposals;
BEGIN
    SELECT * INTO p FROM correction_proposals WHERE id = p_id AND author = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not found' USING ERRCODE = 'QC005'; END IF;
    IF p.status <> 'open' THEN RAISE EXCEPTION 'already decided' USING ERRCODE = 'QC002'; END IF;
    INSERT INTO correction_decisions (proposal_id, decision, check_result, decided_by, own)
        VALUES (p_id, 'withdrawn', p.check_result, auth.uid(), TRUE);
    UPDATE correction_proposals SET status = 'withdrawn' WHERE id = p_id;
    RETURN 'withdrawn';
END $$;

-- Votes sort the queue. Nothing here can accept a proposal.
CREATE OR REPLACE FUNCTION correction_vote(p_id UUID, p_agree BOOLEAN, p_note TEXT DEFAULT '') RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE p correction_proposals;
BEGIN
    IF NOT correction_is_reviewer() THEN RAISE EXCEPTION 'not a reviewer' USING ERRCODE = '42501'; END IF;
    SELECT * INTO p FROM correction_proposals WHERE id = p_id AND origin = 'user' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not found' USING ERRCODE = 'QC005'; END IF;
    IF p.author = auth.uid() THEN RAISE EXCEPTION 'own proposal' USING ERRCODE = '42501'; END IF;
    IF p.status <> 'open' THEN RAISE EXCEPTION 'already decided' USING ERRCODE = 'QC002'; END IF;
    INSERT INTO correction_votes (proposal_id, voter, agree, note)
        VALUES (p_id, auth.uid(), p_agree, COALESCE(p_note, ''))
        ON CONFLICT (proposal_id, voter) DO UPDATE SET agree = EXCLUDED.agree, note = EXCLUDED.note, voted_at = NOW();
    RETURN 'voted';
END $$;

CREATE OR REPLACE FUNCTION correction_decide(p_id UUID, p_decision TEXT, p_note TEXT DEFAULT '', p_duplicate_of UUID DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
    p     correction_proposals;
    note  TEXT := btrim(COALESCE(p_note, ''));
BEGIN
    IF NOT correction_is_maintainer() THEN RAISE EXCEPTION 'not a maintainer' USING ERRCODE = '42501'; END IF;
    IF p_decision IS NULL OR p_decision NOT IN ('accepted', 'rejected', 'duplicate', 'closed', 'reopened') THEN
        RAISE EXCEPTION 'unknown decision' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO p FROM correction_proposals WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not found' USING ERRCODE = 'QC005'; END IF;

    IF p_decision = 'reopened' THEN
        IF p.status NOT IN ('accepted', 'rejected', 'duplicate', 'closed') THEN
            RAISE EXCEPTION 'not decided' USING ERRCODE = 'QC002';
        END IF;
    ELSIF p.status <> 'open' THEN
        RAISE EXCEPTION 'already decided' USING ERRCODE = 'QC002';
    END IF;
    -- a case of the pipeline proposes nothing, so it can only be closed
    IF p.action = 'flag' AND p_decision NOT IN ('closed', 'reopened') OR p.action <> 'flag' AND p_decision = 'closed' THEN
        RAISE EXCEPTION 'wrong decision for this kind' USING ERRCODE = '22023';
    END IF;
    -- a refusal needs its reason, and so does accepting what the check did not confirm
    IF note = '' AND (p_decision IN ('rejected', 'reopened') OR p_decision = 'accepted' AND p.check_result <> 'found') THEN
        RAISE EXCEPTION 'a note is needed' USING ERRCODE = 'QC003';
    END IF;
    IF (p_decision = 'duplicate') <> (p_duplicate_of IS NOT NULL) OR p_duplicate_of = p_id THEN
        RAISE EXCEPTION 'name the other proposal' USING ERRCODE = '22023';
    END IF;

    INSERT INTO correction_decisions (proposal_id, decision, note, duplicate_of, check_result, decided_by, own)
        VALUES (p_id, p_decision, note, p_duplicate_of, p.check_result, auth.uid(), p.author IS NOT DISTINCT FROM auth.uid());
    UPDATE correction_proposals SET status = CASE p_decision WHEN 'reopened' THEN 'open' ELSE p_decision END WHERE id = p_id;
    RETURN p_decision;
END $$;

-- The queue. Reviewers see open proposals of others, maintainers everything; nobody
-- sees who the author is, and only maintainers see how others voted. Order: what the
-- check confirmed and trusted people support first, then the oldest.
CREATE OR REPLACE FUNCTION correction_queue(
    p_status TEXT DEFAULT 'open', p_origin TEXT DEFAULT 'user', p_limit INT DEFAULT 25, p_offset INT DEFAULT 0
) RETURNS TABLE (
    id UUID, dataset TEXT, record_id TEXT, record_label TEXT, field TEXT, fact_id TEXT, action TEXT,
    current_value JSONB, proposed_value JSONB,
    source_key TEXT, source_title TEXT, volume TEXT, page TEXT, quote TEXT, reason TEXT,
    status TEXT, check_result TEXT, check_detail JSONB, released_in TEXT, created_at TIMESTAMPTZ,
    own BOOLEAN, author_trust NUMERIC, my_vote BOOLEAN,
    votes_for INT, votes_against INT, vote_weight NUMERIC,
    decision_note TEXT, decided_by TEXT, decided_at TIMESTAMPTZ, total BIGINT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_catalog AS $$
#variable_conflict use_column
DECLARE boss BOOLEAN := correction_is_maintainer();
BEGIN
    IF NOT boss AND NOT (correction_is_reviewer() AND p_status = 'open' AND p_origin = 'user') THEN
        RAISE EXCEPTION 'not a reviewer' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    WITH rows AS MATERIALIZED (
        SELECT p.* FROM correction_proposals p
        WHERE p.status = p_status AND p.origin = p_origin AND (boss OR p.author IS DISTINCT FROM auth.uid())
    ), people AS MATERIALIZED (
        SELECT u.who, correction_trust_of(u.who) AS trust
        FROM (SELECT r.author AS who FROM rows r WHERE r.author IS NOT NULL
              UNION SELECT v.voter FROM correction_votes v JOIN rows r ON r.id = v.proposal_id) u
    ), votes AS (
        SELECT v.proposal_id,
               COUNT(*) FILTER (WHERE v.agree)::int AS yes, COUNT(*) FILTER (WHERE NOT v.agree)::int AS no,
               SUM(CASE WHEN v.agree THEN t.trust ELSE -t.trust END) AS weight
        FROM correction_votes v JOIN rows r ON r.id = v.proposal_id JOIN people t ON t.who = v.voter
        GROUP BY v.proposal_id
    )
    SELECT r.id, r.dataset, r.record_id, r.record_label, r.field, r.fact_id, r.action,
           r.current_value, r.proposed_value,
           r.source_key, r.source_title, r.volume, r.page, r.quote, r.reason,
           r.status, r.check_result, r.check_detail, r.released_in, r.created_at,
           COALESCE(r.author = auth.uid(), FALSE), a.trust, mine.agree,
           CASE WHEN boss THEN COALESCE(v.yes, 0) END, CASE WHEN boss THEN COALESCE(v.no, 0) END,
           CASE WHEN boss THEN COALESCE(v.weight, 0) END,
           d.note, m.name, d.decided_at, COUNT(*) OVER ()
    FROM rows r
    LEFT JOIN people a ON a.who = r.author
    LEFT JOIN votes v ON v.proposal_id = r.id
    LEFT JOIN correction_votes mine ON mine.proposal_id = r.id AND mine.voter = auth.uid()
    LEFT JOIN LATERAL (SELECT x.note, x.decided_by, x.decided_at FROM correction_decisions x
                       WHERE x.proposal_id = r.id ORDER BY x.id DESC LIMIT 1) d ON TRUE
    LEFT JOIN correction_maintainers m ON m.user_id = d.decided_by
    ORDER BY COALESCE(a.trust, 0) + COALESCE(v.weight, 0)
             + CASE r.check_result WHEN 'found' THEN 0.5 WHEN 'not_found' THEN -0.5 WHEN 'no_record' THEN -1 ELSE 0 END DESC,
             r.created_at, r.id
    LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0);
END $$;

-- ─────────────────────────────────────────────────────────────────
-- 5. Row Level Security and grants
--    Supabase grants everything on new tables to anon and authenticated, so take
--    it all back first and give the few things that are meant.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE correction_settings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_targets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_maintainers ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_proposals   ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_votes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_decisions   ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON correction_settings, correction_targets, correction_maintainers,
              correction_proposals, correction_votes, correction_decisions
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON correction_proposals TO authenticated;
GRANT INSERT (dataset, record_id, record_label, field, fact_id, action, current_value, proposed_value,
              source_key, source_title, volume, page, quote, reason)
    ON correction_proposals TO authenticated;
-- not decided_by: an author learns the reason, not the name
GRANT SELECT (id, proposal_id, decision, note, duplicate_of, decided_at) ON correction_decisions TO authenticated;

CREATE POLICY "correction_proposals_read_own"
    ON correction_proposals
    FOR SELECT TO authenticated
    USING (author = (SELECT auth.uid()));

CREATE POLICY "correction_proposals_insert_own"
    ON correction_proposals
    FOR INSERT TO authenticated
    WITH CHECK (author = (SELECT auth.uid()) AND origin = 'user' AND status = 'open' AND (SELECT correction_may_submit()));

CREATE POLICY "correction_decisions_read_own"
    ON correction_decisions
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM correction_proposals p WHERE p.id = proposal_id AND p.author = (SELECT auth.uid())));

-- Functions are executable by everyone unless told otherwise, and Supabase also
-- grants them to anon and authenticated by name.
REVOKE EXECUTE ON FUNCTION
    correction_log_only_grows(), correction_before_insert(), correction_trust_of(UUID),
    correction_is_maintainer(), correction_may_submit(), correction_is_reviewer(), correction_me(),
    correction_withdraw(UUID), correction_vote(UUID, BOOLEAN, TEXT), correction_decide(UUID, TEXT, TEXT, UUID),
    correction_queue(TEXT, TEXT, INT, INT)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    correction_may_submit(), correction_me(),
    correction_withdraw(UUID), correction_vote(UUID, BOOLEAN, TEXT), correction_decide(UUID, TEXT, TEXT, UUID),
    correction_queue(TEXT, TEXT, INT, INT)
    TO authenticated;
