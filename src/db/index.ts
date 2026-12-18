import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  pool: Pool | undefined;
};

const rawConnectionString = process.env.DATABASE_URL;

if (!rawConnectionString) {
  throw new Error("DATABASE_URL environment variable is not set.");
}

// Supabase Session pooler (:5432) only allows 15 clients total and exhausts under Vercel serverless.
// Automatically route Supabase pooler traffic through Transaction mode (:6543) which supports 200+ clients.
const connectionString = rawConnectionString.includes("pooler.supabase.com:5432")
  ? rawConnectionString.replace("pooler.supabase.com:5432", "pooler.supabase.com:6543")
  : rawConnectionString;

export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ssl:
      connectionString.includes("neon.tech") ||
      connectionString.includes("supabase.com") ||
      connectionString.includes("supabase.co")
        ? { rejectUnauthorized: false }
        : undefined,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pool = pool;
}

export const db = drizzle(pool, { schema });
