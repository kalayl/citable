import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ExecFileSyncOptions } from 'node:child_process';

// Operator-only libpq transport. Never wired into the Next app or a request handler.
export type Target = { kind: 'test' | 'staging' | 'production' | 'production_init'; fingerprint: string; localDb?: string; url?: string };
export type Migration = { file: string; sha256: string; sql: string };
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const literal = (value: string) => `'${value.replace(/'/g, "''")}'`;
export function targetIdentity(url: string) {
  const u = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !u.hostname || !u.username || !/^\/[a-zA-Z0-9_-]+$/.test(u.pathname)) throw new Error('Invalid explicit PostgreSQL target');
  for (const key of u.searchParams.keys()) if (!['sslmode', 'channel_binding'].includes(key)) throw new Error('Connection options refused');
  // Blocker 1 fix: reject insecure SSL modes and channel binding values.
  const sslmode = u.searchParams.get('sslmode') || 'verify-full';
  if (!['verify-full', 'verify-ca', 'require'].includes(sslmode)) throw new Error('Insecure SSL mode refused: ' + sslmode);
  const channelBinding = u.searchParams.get('channel_binding') || 'prefer';
  if (!['prefer', 'require'].includes(channelBinding)) throw new Error('Unacceptable channel binding: ' + channelBinding);
  return { database: u.pathname.slice(1), fingerprint: hash(JSON.stringify([u.hostname.toLowerCase(), u.port || '5432', u.pathname.slice(1), decodeURIComponent(u.username)])), sslmode, channelBinding };
}
export function validateTarget(target: Target, mutation = false) {
  if (!['test', 'staging', 'production', 'production_init'].includes(target.kind)) throw new Error('Unknown target kind');
  const identity = target.localDb ? { database: target.localDb, fingerprint: hash(`local-peer:${target.localDb}:postgres`) } : targetIdentity(target.url || '');
  if (identity.fingerprint !== target.fingerprint || !/^[a-f0-9]{64}$/.test(target.fingerprint)) throw new Error('Target identity mismatch');
  if (target.localDb && (target.kind !== 'test' || !/^citable_ops_test_[a-z0-9_]+$/.test(target.localDb))) throw new Error('Local operations require a dedicated test database');
  if (target.kind === 'test' && !/^citable_ops_test_[a-z0-9_]+$/.test(identity.database)) throw new Error('Explicit disposable test name required');
  if (target.kind === 'staging' && !/^citable_staging_[a-z0-9_]+$/.test(identity.database)) throw new Error('Explicit isolated staging name required');
  if (target.kind === 'production_init' && !/^citable_production_[a-z0-9_]+$/.test(identity.database)) throw new Error('Explicit isolated production_init name required');
  // production_init allows ONLY initial empty-database migration (not ongoing production mutation).
  // The migrate() function's empty-schema guard ensures this path never upgrades a populated DB.
  if (mutation && target.kind === 'production') throw new Error('Production mutation is not authorized by this workflow');
  return identity;
}
function command(target: Target, tool: string, args: string[]) {
  validateTarget(target);
  // Blocker 5 fix: allowlist only the env vars a libpq child needs; excludes DATABASE_URL, POSTGRES_URL, DB_OPS_URL, etc.
  const env: Record<string, string | undefined> = {};
  for (const key of ['PATH', 'LANG', 'LC_ALL', 'LC_COLLATE', 'HOME', 'TERM']) if (process.env[key]) env[key] = process.env[key];
  env.TZ = 'UTC';
  env.PGCONNECT_TIMEOUT = '10'; env.PGOPTIONS = '-c statement_timeout=120000 -c lock_timeout=10000';
  if (target.localDb) return { bin: '/usr/sbin/runuser', args: ['-u', 'postgres', '--', tool, ...args, '-d', target.localDb], env };
  const u = new URL(target.url!);
  Object.assign(env, { PGHOST: u.hostname, PGPORT: u.port || '5432', PGDATABASE: u.pathname.slice(1), PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGSSLMODE: u.searchParams.get('sslmode') || 'verify-full', PGCHANNELBINDING: u.searchParams.get('channel_binding') || 'prefer' });
  return { bin: tool, args, env };
}
const execOpts = (env: Record<string, string | undefined>, input?: string | Buffer): ExecFileSyncOptions => ({ env: env as NodeJS.ProcessEnv, input, maxBuffer: 128 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], timeout: 180000 });
function run(target: Target, tool: string, args: string[], input?: string | Buffer): Buffer {
  const c = command(target, tool, args);
  try { return execFileSync(c.bin, c.args, execOpts(c.env, input)) as Buffer; }
  catch { throw new Error(`${tool} failed; details suppressed to protect connection/data`); }
}
export function query(target: Target, sql: string) { return run(target, 'psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', sql]).toString().trim(); }
export function reviewedMigrations(root = resolve('drizzle')): Migration[] {
  const manifest = JSON.parse(readFileSync(resolve(root, 'reviewed-migrations.json'), 'utf8')) as { migrations: { file: string; sha256: string }[] };
  const journal = JSON.parse(readFileSync(resolve(root, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] };
  if (manifest.migrations.length !== 10 || journal.entries.length !== 10) throw new Error('Migration roster changed; review required');
  return manifest.migrations.map((entry, index) => {
    if (journal.entries[index].idx !== index || entry.file !== journal.entries[index].tag + '.sql' || !entry.file.startsWith(String(index).padStart(4, '0'))) throw new Error('Migration order mismatch');
    const bytes = readFileSync(resolve(root, entry.file));
    if (hash(bytes) !== entry.sha256) throw new Error('Reviewed migration hash mismatch');
    return { ...entry, sql: bytes.toString() };
  });
}
export interface Inspection { databaseHash: string; roleHash: string; schemaHash: string; tables: { schema: string; name: string; count: number; dataHash: string }[]; sequences: { schema: string; name: string; lastValue: string | null }[]; ledger: { file: string; sha256: string }[]; objects: number }
const catalogSQL = `SELECT coalesce(jsonb_agg(x ORDER BY x::text),'[]'::jsonb)::text FROM (
 SELECT jsonb_build_array('relation',n.nspname,c.relname,c.relkind,c.relrowsecurity) x FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 UNION ALL SELECT jsonb_build_array('column',n.nspname,c.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid)) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE a.attnum>0 AND NOT a.attisdropped AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 UNION ALL SELECT jsonb_build_array('function',n.nspname,p.proname,pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND p.prokind IN ('f','p')
 UNION ALL SELECT jsonb_build_array('constraint',n.nspname,c.relname,k.conname,pg_get_constraintdef(k.oid)) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 UNION ALL SELECT jsonb_build_array('trigger',n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
 UNION ALL SELECT jsonb_build_array('index',schemaname,tablename,indexname,indexdef) FROM pg_indexes WHERE schemaname NOT LIKE 'pg_%' AND schemaname<>'information_schema'
 UNION ALL SELECT jsonb_build_array('namespace',nspname) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema' AND nspname<>'public'
) items;`;
const quote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
export function inspect(target: Target, snapshot?: string): Inspection {
  const identity = validateTarget(target);
  // Blocker 8 fix: pin session settings for portable data hashes across PG versions and locales.
  const sessionSettings = "SET DateStyle=ISO,MDY; SET TimeZone='UTC'; SET extra_float_digits=0;";
  const read = (sql: string) => query(target, snapshot ? `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET TRANSACTION SNAPSHOT ${literal(snapshot)};${sessionSettings}${sql}; COMMIT;` : `${sessionSettings}${sql}`);
  const actual = JSON.parse(read("SELECT json_build_object('database',current_database(),'role',current_user)::text"));
  if (actual.database !== identity.database) throw new Error('Connected database identity mismatch');
  const catalog = read(catalogSQL);
  const names = JSON.parse(read("SELECT coalesce(json_agg(json_build_object('schema',schemaname,'name',tablename) ORDER BY schemaname,tablename),'[]') FROM pg_tables WHERE schemaname NOT LIKE 'pg_%' AND schemaname<>'information_schema'")) as { schema: string; name: string }[];
  const tables = names.map(table => {
    const rows = read(`SELECT row_to_json(t)::text FROM ${quote(table.schema)}.${quote(table.name)} t ORDER BY row_to_json(t)::text COLLATE "C"`);
    return { ...table, count: rows ? rows.split('\n').length : 0, dataHash: hash(rows) };
  });
  // Blocker 4 fix: capture sequence state for restore verification.
  const sequences = JSON.parse(read("SELECT coalesce(json_agg(json_build_object('schema',schemaname,'name',sequencename,'lastValue',last_value) ORDER BY schemaname,sequencename),'[]') FROM pg_sequences WHERE schemaname NOT LIKE 'pg_%' AND schemaname<>'information_schema'")) as { schema: string; name: string; lastValue: string | null }[];
  const ledger = names.some(t => t.schema === 'citable_ops' && t.name === 'migration_ledger') ? JSON.parse(read("SELECT coalesce(json_agg(json_build_object('file',file,'sha256',sha256) ORDER BY ordinal),'[]') FROM citable_ops.migration_ledger")) : [];
  return { databaseHash: hash(actual.database), roleHash: hash(actual.role), schemaHash: hash(catalog), tables, sequences, ledger, objects: JSON.parse(catalog).length };
}
export function assertMigrationState(before: Inspection, migrations: Migration[]) {
  if (!before.ledger.length) {
    if (before.objects || before.tables.length) throw new Error('Populated or unknown schema refused, including destructive 0001; no baseline adoption');
    return 0;
  }
  if (before.ledger.length > migrations.length || before.ledger.some((entry, index) => entry.file !== migrations[index].file || entry.sha256 !== migrations[index].sha256)) throw new Error('Migration ledger diverges from reviewed hashes');
  // Existing databases require independent schema review before future upgrades. Current roster is frozen.
  if (before.ledger.length !== migrations.length) throw new Error('Partial existing baseline requires independent review; no automatic customer migration');
  return migrations.length;
}
function save(dir: string, name: string, value: unknown) { writeFileSync(resolve(dir, name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' }); }
export type BackupReceipt = { version: 1; id: string; targetFingerprint: string; kind: Target['kind']; createdAt: string; dumpSha256: string; inspection: Inspection; file: 'database.dump' };
export async function backup(target: Target, directory: string): Promise<BackupReceipt> {
  validateTarget(target); mkdirSync(directory, { mode: 0o700 });
  const c = command(target, 'psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1']);
  const child: ChildProcess = spawn(c.bin, c.args, { env: c.env as NodeJS.ProcessEnv, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stderr?.resume();
  if (!child.stdin || !child.stdout) throw new Error('Snapshot process IO unavailable');
  const stdin = child.stdin, stdout = child.stdout;
  try {
    const snapshot = await new Promise<string>((accept, reject) => {
      let text = ''; const timer = setTimeout(() => { reject(new Error('Snapshot export timed out')); }, 15000);
      stdout.on('data', chunk => { text += chunk.toString(); const match = text.match(/(?:^|\n)([0-9A-F]+-[0-9A-F]+-\d+)\n/); if (match) { clearTimeout(timer); accept(match[1]); } });
      child.once('error', () => { clearTimeout(timer); reject(new Error('Snapshot export failed')); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Snapshot exporter closed early')); });
      stdin.write('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();\n');
    });
    const inspection = inspect(target, snapshot);
    const dump = run(target, 'pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--snapshot=' + snapshot]);
    writeFileSync(resolve(directory, 'database.dump'), dump, { mode: 0o600, flag: 'wx' });
    // pg_restore list has no connection and must consume bytes on stdin for peer-user access.
    try { execFileSync('pg_restore', ['--list'], { input: dump, stdio: ['pipe', 'pipe', 'pipe'] }); } catch { throw new Error('Backup archive validation failed'); }
    const receipt: BackupReceipt = { version: 1, id: randomUUID(), targetFingerprint: target.fingerprint, kind: target.kind, createdAt: new Date().toISOString(), dumpSha256: hash(dump), inspection, file: 'database.dump' };
    save(directory, 'backup-receipt.json', receipt); return receipt;
  } finally {
    try { stdin.end('ROLLBACK;\n'); } catch {}
    // Blocker 2 fix: bounded wait for child exit, then SIGTERM, then SIGKILL. Prevents leaking idle-in-transaction backends.
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((resolve) => {
        const killTimer = setTimeout(() => {
          try { child.kill('SIGTERM'); } catch {}
          setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 2000);
        }, 5000);
        child.once('exit', () => { clearTimeout(killTimer); resolve(); });
      });
    }
  }
}
export function verifyBackup(directory: string): { receipt: BackupReceipt; dump: Buffer } {
  const receipt = JSON.parse(readFileSync(resolve(directory, 'backup-receipt.json'), 'utf8')) as BackupReceipt;
  const dump = readFileSync(resolve(directory, 'database.dump'));
  if (receipt.version !== 1 || receipt.file !== 'database.dump' || receipt.dumpSha256 !== hash(dump)) throw new Error('Backup hash/receipt mismatch');
  return { receipt, dump };
}
export function restoreVerify(target: Target, directory: string, output: string) {
  validateTarget(target, true);
  const { receipt, dump } = verifyBackup(directory);
  if (target.kind !== 'test' || target.fingerprint === receipt.targetFingerprint) throw new Error('Restore requires a distinct explicit disposable test target');
  const before = inspect(target);
  if (before.objects || before.tables.length) throw new Error('Restore target must be empty; never clean/drop existing data');
  mkdirSync(output, { mode: 0o700 });
  run(target, 'pg_restore', ['--exit-on-error', '--single-transaction', '--no-owner', '--no-acl'], dump);
  const after = inspect(target);
  // Blocker 4 fix: renamed to logicalSchemaRestoreVerified and documented what is NOT verified.
  // Verifies: logical schema (tables, columns, functions, constraints, triggers, indexes),
  // table data hashes, sequence state, migration ledger.
  // Does NOT verify: permissions/grants/ownership (--no-owner --no-acl), RLS policies, views,
  // extensions, database-level settings, default privileges. permissionsRestored:false is honest.
  const logicalSchemaRestoreVerified = after.schemaHash === receipt.inspection.schemaHash
    && JSON.stringify(after.tables) === JSON.stringify(receipt.inspection.tables)
    && JSON.stringify(after.sequences) === JSON.stringify(receipt.inspection.sequences)
    && JSON.stringify(after.ledger) === JSON.stringify(receipt.inspection.ledger);
  save(output, 'restore-receipt.json', { version: 1, sourceReceiptId: receipt.id, dumpSha256: receipt.dumpSha256, targetFingerprint: target.fingerprint, logicalSchemaRestoreVerified, inspection: after, createdAt: new Date().toISOString(), permissionsRestored: false, notVerified: ['permissions/grants/ownership', 'RLS policies', 'views', 'extensions', 'database-level settings', 'default privileges'] });
  if (!logicalSchemaRestoreVerified) throw new Error('Restored schema/data/sequence/ledger mismatch');
  return { logicalSchemaRestoreVerified, sourceReceiptId: receipt.id };
}
export async function migrate(target: Target, directory: string, authorization: string) {
  validateTarget(target, true);
  if (authorization !== `migrate-isolated:${target.fingerprint}`) throw new Error('Exact isolated migration authorization required');
  const migrations = reviewedMigrations();
  const before = inspect(target); const offset = assertMigrationState(before, migrations);
  if (offset === migrations.length) throw new Error('Already at reviewed head; no mutation or duplicate backup needed');
  // Empty databases need no backup. pg_dump must be at least the server major version.
  const isEmpty = offset === 0 && before.objects === 0 && before.tables.length === 0;
  let receipt: BackupReceipt | null = null;
  let backupSha256 = 'empty-database-no-backup-needed';
  if (!isEmpty) {
    receipt = await backup(target, directory); verifyBackup(directory);
    if (JSON.stringify(receipt!.inspection) !== JSON.stringify(before)) throw new Error('Database changed before backup; review required');
    backupSha256 = receipt!.dumpSha256;
    const current = inspect(target);
    if (JSON.stringify(current) !== JSON.stringify(before)) throw new Error('Database changed after backup; migration refused');
  } else {
    mkdirSync(directory, { mode: 0o700, recursive: true });
  }
  // Blocker 7 documentation: migration requires exclusive target control (no app connections).
  // The empty-database guard ensures this for fresh provisions. Never run migrations against a DB
  // with active app connections - concurrent DDL can bypass the guard. Operate on freshly
  // provisioned databases with no env vars pointing to them until migration is complete.
  // Transactional empty-schema guard closes inspection/apply race. This path never upgrades a populated DB.
  const guard = `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema') OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema') OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname NOT IN ('public','information_schema')) THEN RAISE EXCEPTION 'unknown database'; END IF; END $$;`;
  // Strip only standalone file transaction wrappers, preserving PL/pgSQL blocks.
  // Otherwise a nested COMMIT releases the guard/lock before the roster is applied.
  const sql = `BEGIN; SELECT pg_advisory_xact_lock(469985); ${guard} CREATE SCHEMA citable_ops; CREATE TABLE citable_ops.migration_ledger(ordinal integer PRIMARY KEY,file text UNIQUE NOT NULL,sha256 text NOT NULL,backup_sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now());\n` + migrations.map((m, index) => `${migrationBody(m.sql)}\nINSERT INTO citable_ops.migration_ledger(ordinal,file,sha256,backup_sha256) VALUES(${index},${literal(m.file)},${literal(m.sha256)},${literal(backupSha256)});`).join('\n') + '\nCOMMIT;';
  try { query(target, sql); } catch (error) { save(directory, 'migration-receipt.json', { applied: false, targetFingerprint: target.fingerprint, backupReceiptId: receipt?.id || 'none', migrationHashes: migrations.map(({ file, sha256 }) => ({ file, sha256 })) }); throw error; }
  const after = inspect(target);
  save(directory, 'migration-receipt.json', { applied: true, targetFingerprint: target.fingerprint, backupReceiptId: receipt?.id || 'none', backupSha256, migrationHashes: after.ledger, inspection: after, createdAt: new Date().toISOString(), acceptance: 'operator-libpq-only-not-application-transport' });
  return { applied: true, count: after.ledger.length };
}

// Preserve function blocks while removing only file-level transaction wrappers.
export function migrationBody(sql: string): string {
  return sql.replace(/^\s*(?:BEGIN|COMMIT);\s*$/gm, '');
}
