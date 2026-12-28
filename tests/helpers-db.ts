/** A real Postgres inside the test process, so storage is tested without a server. */
import { PGlite } from '@electric-sql/pglite';
import { setRunner, type Row } from '../lib/store';
export async function testDatabase() {
  const db = new PGlite();
  setRunner(async (text, params) => params ? { rows: (await db.query<Row>(text, params as any[])).rows } : { rows: ((await db.exec(text)).at(-1)?.rows ?? []) as Row[] });
  return db;
}
