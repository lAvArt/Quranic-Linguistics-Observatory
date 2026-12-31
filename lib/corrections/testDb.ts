/**
 * A real Postgres in memory for the tests, set up the way a Supabase project is:
 * the same roles, auth.uid() from the token, and (this matters) everything granted
 * to anon and authenticated by default, so a missing REVOKE shows up as a failure.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

export const SUPABASE = `
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id UUID PRIMARY KEY);
    CREATE FUNCTION auth.jwt() RETURNS JSONB LANGUAGE sql STABLE AS
        $$ SELECT NULLIF(current_setting('request.jwt.claims', TRUE), '')::jsonb $$;
    CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS
        $$ SELECT (auth.jwt() ->> 'sub')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
`;

export type Who = { id: string; anonymous?: boolean } | "anon" | "service_role";

export class TestDb {
    private constructor(readonly pg: PGlite) {}

    static async create(): Promise<TestDb> {
        const pg = await PGlite.create();
        await pg.exec(SUPABASE);
        const migration = readFileSync(path.resolve(__dirname, "../../supabase/migrations/008_corrections.sql"), "utf8");
        await pg.exec(migration);
        await pg.exec(migration.replace(/^CREATE POLICY[\s\S]*?;$/gm, "")); // everything but the policies can run twice
        return new TestDb(pg);
    }

    async user(n: number): Promise<{ id: string }> {
        const id = `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
        await this.pg.query("INSERT INTO auth.users VALUES ($1) ON CONFLICT DO NOTHING", [id]);
        return { id };
    }

    /** Runs as PostgREST does: one transaction, the role and the token set for it. */
    async as<T>(who: Who, run: (tx: Transaction) => Promise<T>): Promise<T> {
        return (await this.pg.transaction(async (tx) => {
            const claims = typeof who === "string" ? "" : JSON.stringify({ sub: who.id, is_anonymous: who.anonymous ?? false });
            await tx.query("SELECT set_config('request.jwt.claims', $1, TRUE)", [claims]);
            await tx.exec(`SET LOCAL ROLE ${typeof who === "string" ? who : "authenticated"}`);
            return run(tx);
        })) as T;
    }

    async rows<T = Record<string, unknown>>(who: Who, sql: string, args: unknown[] = []): Promise<T[]> {
        return this.as(who, async (tx) => (await tx.query<T>(sql, args)).rows);
    }

    /** The part of supabase-js that the routes use, on this database. */
    client(who: Who | null) {
        const send = async (sql: string, args: unknown[]) => {
            try {
                return { data: await this.rows<Record<string, unknown>>(who ?? "anon", sql, args), error: null };
            } catch (e) {
                const { code, message } = e as { code?: string; message: string };
                return { data: null, error: { code, message } };
            }
        };
        const param = (v: unknown) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v);
        const user = who && typeof who === "object" ? { id: who.id } : null;
        return {
            auth: { getUser: async () => ({ data: { user }, error: user ? null : new Error("Auth session missing!") }) },
            rpc: async (name: string, args: Record<string, unknown> = {}) => {
                const keys = Object.keys(args);
                const { data, error } = await send(`SELECT * FROM ${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, Object.values(args).map(param));
                // a function that returns one value gives that value, not a row
                const scalar = data?.length === 1 && Object.keys(data[0]).length === 1 && name in data[0];
                return { data: scalar ? data![0][name] : data, error };
            },
            from: (table: string) => ({
                select: (columns: string) => {
                    let sql = `SELECT ${columns} FROM ${table}`;
                    const args: unknown[] = [];
                    const query = {
                        in: (column: string, values: unknown[]) => {
                            sql += ` WHERE ${column} IN (${values.map((v) => `$${args.push(v)}`).join(", ")})`;
                            return query;
                        },
                        order: (column: string, { ascending }: { ascending: boolean }) => {
                            sql += ` ORDER BY ${column} ${ascending ? "ASC" : "DESC"}`;
                            return query;
                        },
                        limit: (n: number) => {
                            sql += ` LIMIT ${n}`;
                            return query;
                        },
                        then: (done: (r: Awaited<ReturnType<typeof send>>) => unknown, failed?: (e: unknown) => unknown) => send(sql, args).then(done, failed),
                    };
                    return query;
                },
                insert: (row: Record<string, unknown>) => ({
                    select: (columns: string) => ({
                        single: async () => {
                            const keys = Object.keys(row);
                            const { data, error } = await send(
                                `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING ${columns}`,
                                Object.values(row).map(param)
                            );
                            return { data: data?.[0] ?? null, error };
                        },
                    }),
                }),
            }),
        };
    }
}
