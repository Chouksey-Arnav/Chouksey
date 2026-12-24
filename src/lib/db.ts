import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { env } from "./env";

type Sql = postgres.Sql<{ date: string }>;
const store = globalThis as unknown as { kitchenSql?: Sql };

function connect(): Sql {
  const url = env("DATABASE_URL");
  const local = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  return postgres(url, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false, // required by Supabase's transaction pooler
    // One query at a time per connection. Overlapping queries can hang or return another query's
    // rows through that pooler, and most pages here run several at once.
    max_pipeline: 1,
    query_timeout: 25, // seconds; the database gives up at 15, so this only fires if the pooler goes silent
    ssl: local ? false : { ca: readFileSync(path.join(process.cwd(), "certs/supabase-ca.crt"), "utf8") },
    connection: { search_path: "kitchen" },
    // Keep calendar dates as plain "YYYY-MM-DD" text so time zones can never shift a meal.
    types: { date: { to: 1082, from: [1082], serialize: (v: string) => v, parse: (v: string) => v } },
  });
}

/** Lazily connected so that building the app needs no database. */
export const db = (): Sql => (store.kitchenSql ??= connect());
