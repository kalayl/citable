import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { assertMigrationState, backup, hash, inspect, migrationBody, migrate, query, restoreVerify, reviewedMigrations, targetIdentity, validateTarget, verifyBackup, type Target } from '../scripts/database-operations';
const empty = { databaseHash: '', roleHash: '', schemaHash: '', tables: [], sequences: [], ledger: [], objects: 0 };
test('frozen migration roster, identity, populated unknown/destructive baseline and ledger guards', () => {
  const migrations = reviewedMigrations(); assert.equal(migrations.length, 10);
  assert.match(migrations[1].sql, /DELETE FROM scheduled_audits/);
  assert.equal(assertMigrationState(empty, migrations), 0);
  assert.throws(() => assertMigrationState({ ...empty, objects: 1 }, migrations), /unknown/);
  assert.throws(() => assertMigrationState({ ...empty, ledger: [{ file: migrations[0].file, sha256: 'wrong' }] }, migrations), /diverges/);
  assert.throws(() => assertMigrationState({ ...empty, ledger: [migrations[0]] }, migrations), /Partial/);
  const fingerprint = targetIdentity('postgresql://test:private@db.example/citable_staging_review?sslmode=require').fingerprint;
  assert.equal(fingerprint, targetIdentity('postgresql://test:different@db.example:5432/citable_staging_review').fingerprint);
  assert.throws(() => validateTarget({ kind: 'production', fingerprint, url: 'postgresql://test:private@db.example/citable_staging_review' }, true), /Production/);
  assert.throws(() => validateTarget({ kind: 'staging', fingerprint: 'a'.repeat(64), url: 'postgresql://test:private@db.example/citable_staging_review' }), /identity/);
  assert.throws(() => targetIdentity('postgres://test@db.example/db?options=unsafe'), /options/);
  // Blocker 1 regression: insecure SSL modes rejected
  assert.throws(() => targetIdentity('postgresql://test:***@db.example/citable_staging_review?sslmode=disable'), /Insecure SSL/);
  assert.throws(() => targetIdentity('postgresql://test:***@db.example/citable_staging_review?sslmode=allow'), /Insecure SSL/);
  assert.throws(() => targetIdentity('postgresql://test:***@db.example/citable_staging_review?sslmode=prefer'), /Insecure SSL/);
  assert.throws(() => targetIdentity('postgresql://test:***@db.example/citable_staging_review?channel_binding=disable'), /channel binding/);
  // Accepted SSL modes pass
  assert.equal(targetIdentity('postgresql://test:***@db.example/citable_staging_review?sslmode=verify-full').fingerprint, targetIdentity('postgresql://test:***@db.example/citable_staging_review?sslmode=require').fingerprint);
  const alteredRoot = mkdtempSync(resolve(tmpdir(), 'citable-hash-'));
  mkdirSync(resolve(alteredRoot, 'meta'));
  for (const file of ['reviewed-migrations.json', 'meta/_journal.json', ...migrations.map(m => m.file)]) writeFileSync(resolve(alteredRoot, file), readFileSync(resolve('drizzle', file)));
  writeFileSync(resolve(alteredRoot, migrations[8].file), migrations[8].sql + '\n-- unreviewed');
  assert.throws(() => reviewedMigrations(alteredRoot), /hash mismatch/);
});

test('actual dedicated local PostgreSQL: inspect, consistent backup/hash receipt, isolated migrate, distinct restore and fail-closed guards', { skip: process.env.TEST_DB_OPERATIONS !== 'true' }, async () => {
  const suffix = `${process.pid}_${Date.now()}`;
  const dbs = ['source', 'restored', 'empty_restore', 'unknown'].map(label => `citable_ops_test_${label}_${suffix}`);
  const targets: Target[] = dbs.map(localDb => ({ localDb, kind: 'test', fingerprint: hash(`local-peer:${localDb}:postgres`) }));
  const root = process.env.TEST_DB_OPERATIONS_ARTIFACTS ? resolve(process.env.TEST_DB_OPERATIONS_ARTIFACTS) : mkdtempSync(resolve(tmpdir(), 'citable-ops-'));
  mkdirSync(root, { recursive: true, mode: 0o700 });
  for (const db of dbs) execFileSync('/usr/sbin/runuser', ['-u', 'postgres', '--', 'createdb', db]);
  try {
    const [source, restored, emptyRestore, unknown] = targets;
    await assert.rejects(migrate(source, resolve(root, 'unauthorized'), 'wrong'), /authorization/);
    query(unknown, 'CREATE TABLE customer_data(id int); INSERT INTO customer_data VALUES(7)');
    await assert.rejects(migrate(unknown, resolve(root, 'unknown'), `migrate-isolated:${unknown.fingerprint}`), /unknown/);
    assert.equal(query(unknown, 'SELECT id FROM customer_data'), '7');
    const migrationDir = resolve(root, 'migration');
    assert.deepEqual(await migrate(source, migrationDir, `migrate-isolated:${source.fingerprint}`), { applied: true, count: 10 });
    assert.equal(inspect(source).ledger.length, 10);
    // Fresh migration intentionally has no backup. Capture a real archive first.
    const emptyBackupDir = resolve(root, 'empty-data-backup');
    await backup(source, emptyBackupDir);
    assert.equal(restoreVerify(emptyRestore, emptyBackupDir, resolve(root, 'empty-restore')).logicalSchemaRestoreVerified, true);
    query(source, `INSERT INTO visibility_projects(id,owner,config) VALUES('ops-receipt','fixture-owner','{}')`);
    const dataDir = resolve(root, 'data-backup'); const receipt = await backup(source, dataDir);
    assert.equal(receipt.dumpSha256, hash(readFileSync(resolve(dataDir, 'database.dump'))));
    assert.throws(() => restoreVerify(source, dataDir, resolve(root, 'same-refused')), /distinct/);
    assert.throws(() => restoreVerify(unknown, dataDir, resolve(root, 'populated-refused')), /empty/);
    assert.equal(restoreVerify(restored, dataDir, resolve(root, 'data-restore')).logicalSchemaRestoreVerified, true);
    assert.equal(query(restored, "SELECT id FROM visibility_projects WHERE id='ops-receipt'"), 'ops-receipt');
    await assert.rejects(migrate(source, resolve(root, 'replay'), `migrate-isolated:${source.fingerprint}`), /Already/);
    const authenticDump = readFileSync(resolve(dataDir, 'database.dump'));
    writeFileSync(resolve(dataDir, 'database.dump'), Buffer.from('tampered'));
    assert.throws(() => verifyBackup(dataDir), /hash\/receipt/);
    // Keep the authentic artifact intact after testing tamper refusal.
    writeFileSync(resolve(dataDir, 'database.dump'), authenticDump);
  } finally {
    for (const db of dbs) { try { execFileSync('/usr/sbin/runuser', ['-u', 'postgres', '--', 'psql', '-d', 'postgres', '-c', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${db}' AND pid<>pg_backend_pid()`]); } catch {} try { execFileSync('/usr/sbin/runuser', ['-u', 'postgres', '--', 'dropdb', '--if-exists', db]); } catch {} }
  }
});

test('reviewed migration wrappers do not commit the outer migration transaction', () => {
  const bodies = reviewedMigrations().map(m => migrationBody(m.sql));
  assert.equal(bodies.some(body => /^\s*(?:BEGIN|COMMIT);\s*$/m.test(body)), false);
  assert.ok(bodies.some(body => /BEGIN\s+RAISE EXCEPTION/.test(body)), 'PL/pgSQL blocks preserved');
  assert.ok(bodies.some(body => /CREATE OR REPLACE FUNCTION cleanup_rate_limits/.test(body)));
});
