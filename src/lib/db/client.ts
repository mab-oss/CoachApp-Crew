import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type SqlClient = ReturnType<typeof postgres>;
type Database = ReturnType<typeof drizzle<typeof schema>>;

let sqlClient: SqlClient | null = null;
let database: Database | null = null;

export function getDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add a PostgreSQL connection string (Neon, Supabase, or local Postgres) to .env.local.",
    );
  }
  if (!sqlClient) {
    sqlClient = postgres(url, {
      max: 4,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
    });
  }
  if (!database) {
    database = drizzle(sqlClient, { schema });
  }
  return database;
}

export function getSql(): SqlClient {
  getDb();
  if (!sqlClient) throw new Error("Database client unavailable");
  return sqlClient;
}

export type { Database };
