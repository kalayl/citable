import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIT_METHOD_VERSION, getCachedAudit, isCurrentAudit } from '../lib/audit';
import type { AuditResult } from '../lib/types';
const old = { domain: 'example.farm', categories: [], topFixes: [], overallScore: 87, pagesCrawled: 3, crawledAt: '2026-10-21T03:28:03Z', url: 'https://example.farm' } satisfies AuditResult;
test('old cached reports remain old and cannot satisfy corrected method identity', async () => {
  assert.equal(isCurrentAudit(old), false);
  const state = globalThis as unknown as { __auditCache: Map<string, { result: AuditResult; at: number }> };
  state.__auditCache.set('example.farm', { result: old, at: Date.now() });
  assert.equal(await getCachedAudit('example.farm'), null);
  assert.equal(old.overallScore, 87);
  assert.equal((old as AuditResult).methodology, undefined);
  const current: AuditResult = { ...old, methodology: { version: AUDIT_METHOD_VERSION, sourceVersion: 'test-sha', kind: 'heuristic-readiness', pageUrls: ['https://example.farm/'], brandIdentity: { name: 'Example', sources: ['Organization.name'], reason: 'Observed' }, limitations: ['Not AI visibility outcomes'] } };
  state.__auditCache.set('example.farm', { result: current, at: Date.now() });
  assert.equal(await getCachedAudit('example.farm'), current);
  state.__auditCache.delete('example.farm');
});
