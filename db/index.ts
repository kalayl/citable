import { appDatabaseUrl, getAppPool } from "./transport";
import { drizzle, type VercelPgDatabase } from "drizzle-orm/vercel-postgres";
import * as schema from "./schema";

/**
 * Drizzle client over Vercel Postgres.
 *
 * `dbAvailable()` reports whether a Postgres connection string is configured.
 * All storage layers (credits, pins, audit cache) gracefully fall back to
 * in-memory stores when the DB isn't configured (local dev without Postgres).
 */

export type Db = VercelPgDatabase<typeof schema>;

export function dbAvailable(): boolean {
  return Boolean(appDatabaseUrl());
}

let _db: Db | null = null;

export function getDb(): Db | null {
  if (!dbAvailable()) return null;
  if (!_db) {
    _db = drizzle(getAppPool()!, { schema });
  }
  return _db;
}

export { schema };
