/**
 * Supabase Database type definitions.
 * Run `npx supabase gen types typescript --project-id <id>` to regenerate
 * after schema changes; this file serves as the hand-written baseline until
 * the project is fully bootstrapped.
 */

export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[];

export interface Database {
    public: {
        Tables: {
            tracked_roots: {
                Row: {
                    id: string;
                    user_id: string;
                    root: string;
                    state: "learning" | "learned";
                    notes: string;
                    added_at: string;
                    last_reviewed_at: string;
                };
                Insert: {
                    id?: string;
                    user_id: string;
                    root: string;
                    state?: "learning" | "learned";
                    notes?: string;
                    added_at?: string;
                    last_reviewed_at?: string;
                };
                Update: {
                    state?: "learning" | "learned";
                    notes?: string;
                    last_reviewed_at?: string;
                };
                Relationships: [];
            };
            quiz_attempts: {
                Row: {
                    id: string;
                    user_id: string;
                    session_key: string;
                    session_type: "daily" | "study";
                    score: number;
                    total: number;
                    reviewed_roots: number;
                    used_tracked_roots: boolean;
                    completed_at: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    user_id: string;
                    session_key: string;
                    session_type: "daily" | "study";
                    score: number;
                    total: number;
                    reviewed_roots?: number;
                    used_tracked_roots?: boolean;
                    completed_at?: string;
                    created_at?: string;
                };
                Update: {
                    session_key?: string;
                    session_type?: "daily" | "study";
                    score?: number;
                    total?: number;
                    reviewed_roots?: number;
                    used_tracked_roots?: boolean;
                    completed_at?: string;
                    created_at?: string;
                };
                Relationships: [];
            };
            correction_proposals: {
                Row: {
                    id: string;
                    author: string | null;
                    origin: "user" | "review";
                    dataset: string;
                    record_id: string;
                    record_label: string;
                    field: string;
                    fact_id: string | null;
                    action: "change" | "add" | "remove" | "split" | "flag";
                    current_value: Json | null;
                    proposed_value: Json | null;
                    source_key: string | null;
                    source_title: string;
                    volume: string;
                    page: string;
                    quote: string;
                    reason: string;
                    status: "open" | "accepted" | "rejected" | "duplicate" | "closed" | "withdrawn";
                    check_result: "pending" | "found" | "not_found" | "not_held" | "no_quote" | "no_record";
                    check_detail: Json | null;
                    checked_at: string | null;
                    released_in: string | null;
                    created_at: string;
                };
                // Only what a user has the grant for; the rest is the database's to fill.
                Insert: {
                    dataset: string;
                    record_id: string;
                    record_label?: string;
                    field: string;
                    fact_id?: string | null;
                    action: "change" | "add" | "remove" | "split";
                    current_value?: Json | null;
                    proposed_value?: Json | null;
                    source_key?: string | null;
                    source_title?: string;
                    volume?: string;
                    page?: string;
                    quote?: string;
                    reason?: string;
                };
                Update: Record<string, never>;
                Relationships: [];
            };
            correction_decisions: {
                Row: {
                    id: number;
                    proposal_id: string;
                    decision: "accepted" | "rejected" | "duplicate" | "closed" | "reopened" | "withdrawn";
                    note: string;
                    duplicate_of: string | null;
                    decided_at: string;
                };
                Insert: Record<string, never>;
                Update: Record<string, never>;
                Relationships: [];
            };
            corpus_tokens: {
                Row: {
                    id: string;
                    sura: number;
                    ayah: number;
                    position: number;
                    text: string;
                    root: string | null;
                    lemma: string | null;
                    pos: string | null;
                    morphology: Json | null;
                    tag: string;
                    part_codes: string[];
                    root_normalized: string | null;
                    lemma_normalized: string | null;
                };
                Insert: {
                    id: string;
                    sura: number;
                    ayah: number;
                    position: number;
                    text: string;
                    root?: string | null;
                    lemma?: string | null;
                    pos?: string | null;
                    morphology?: Json | null;
                    tag?: string;
                    part_codes?: string[];
                };
                Update: {
                    root?: string | null;
                    lemma?: string | null;
                    pos?: string | null;
                    morphology?: Json | null;
                };
                Relationships: [];
            };
            corpus_parts: {
                Row: { token_id: string; part: number; text: string; codes: string[] };
                Insert: { token_id: string; part: number; text: string; codes: string[] };
                Update: { text?: string; codes?: string[] };
                Relationships: [];
            };
            ayah_topics: {
                Row: {
                    ayah_id: string;
                    topics_en: string[];
                    topics_ar: string[];
                    words_en: string[];
                    words_ar: string[];
                    origin: "ai" | "reviewed";
                    search_en: string;
                    search_ar: string;
                };
                Insert: {
                    ayah_id: string;
                    topics_en: string[];
                    topics_ar: string[];
                    words_en?: string[];
                    words_ar?: string[];
                    origin?: "ai" | "reviewed";
                    search_en?: string;
                    search_ar?: string;
                };
                Update: { origin?: "ai" | "reviewed" };
                Relationships: [];
            };
            root_senses: {
                Row: { root: string; sense_en: string; sense_ar: string; origin: "ai" | "reviewed" };
                Insert: { root: string; sense_en: string; sense_ar: string; origin?: "ai" | "reviewed" };
                Update: { sense_en?: string; sense_ar?: string; origin?: "ai" | "reviewed" };
                Relationships: [];
            };
            ayahs: {
                Row: {
                    id: string;
                    sura_id: number;
                    ayah_number: number;
                    text_uthmani: string;
                    text_simple: string | null;
                };
                Insert: {
                    id: string;
                    sura_id: number;
                    ayah_number: number;
                    text_uthmani: string;
                    text_simple?: string | null;
                };
                Update: {
                    text_uthmani?: string;
                    text_simple?: string | null;
                };
                Relationships: [];
            };
            root_embeddings: {
                Row: {
                    root: string;
                    embedding: number[];
                    model: string;
                    created_at: string;
                };
                Insert: {
                    root: string;
                    embedding: number[];
                    model: string;
                };
                Update: {
                    embedding?: number[];
                };
                Relationships: [];
            };
        };
        Views: {
            collocations: {
                Row: {
                    root_a: string;
                    root_b: string;
                    co_count: number;
                    pmi: number;
                    surah_count: number;
                    window_type: string;
                };
                Relationships: [];
            };
            cross_references: {
                Row: {
                    sura: number;
                    ayah: number;
                    roots: string[];
                };
                Relationships: [];
            };
        };
        Functions: {
            search_roots_semantic: {
                Args: { query_embedding: number[]; match_count: number };
                Returns: Array<{ root: string; similarity: number }>;
            };
            search_corpus_fts: {
                Args: { query: string; limit_n: number };
                Returns: Array<{ id: string; root: string; lemma: string; text: string; sura: number; ayah: number; pos: string; rank: number }>;
            };
            search_corpus_trigram: {
                Args: { query: string; limit_n: number; threshold: number };
                Returns: Array<{ id: string; root: string; lemma: string; text: string; sura: number; ayah: number; pos: string; similarity: number }>;
            };
            get_collocates: {
                Args: { target_root: string; window_type: string; min_pmi: number; limit_n: number };
                Returns: Array<{ root: string; co_count: number; pmi: number; surah_count: number }>;
            };
            cross_reference_roots: {
                Args: { root_a: string; root_b: string };
                Returns: Array<{ sura: number; ayah: number; roots: string[] }>;
            };
            correction_me: {
                Args: Record<string, never>;
                Returns: Array<{ may_submit: boolean; maintainer: boolean; reviewer: boolean; trust: number }>;
            };
            correction_withdraw: { Args: { p_id: string }; Returns: string };
            correction_vote: { Args: { p_id: string; p_agree: boolean; p_note?: string }; Returns: string };
            correction_decide: {
                Args: { p_id: string; p_decision: string; p_note?: string; p_duplicate_of?: string | null };
                Returns: string;
            };
            correction_queue: {
                Args: { p_status?: string; p_origin?: string; p_limit?: number; p_offset?: number };
                Returns: Array<{
                    id: string; dataset: string; record_id: string; record_label: string; field: string;
                    fact_id: string | null; action: "change" | "add" | "remove" | "split" | "flag";
                    current_value: Json | null; proposed_value: Json | null;
                    source_key: string | null; source_title: string; volume: string; page: string; quote: string; reason: string;
                    status: "open" | "accepted" | "rejected" | "duplicate" | "closed" | "withdrawn";
                    check_result: "pending" | "found" | "not_found" | "not_held" | "no_quote" | "no_record";
                    check_detail: Json | null; released_in: string | null; created_at: string;
                    own: boolean; author_trust: number | null; my_vote: boolean | null;
                    votes_for: number | null; votes_against: number | null; vote_weight: number | null;
                    decision_note: string | null; decided_by: string | null; decided_at: string | null; total: number;
                }>;
            };
        };
        Enums: {
            knowledge_state: "learning" | "learned";
        };
        CompositeTypes: {
            [_ in never]: never;
        };
    };
}
