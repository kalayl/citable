import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIX_PICTURES } from '../components/Pictures';
import { SEARCHERS } from '../components/AccessMap';
import { CRAWLERS } from '../lib/crawlers';

test('every kind of fix has a picture', () => {
  const ids = [...readFileSync('lib/verdict.ts', 'utf8').matchAll(/fixes\.(?:reach|read|clear)\.push\(\{\s*id: "([a-z-]+)"/g)].map(m => m[1]);
  assert.ok(ids.length >= 9, ids.join());
  for (const id of ids) assert.ok(FIX_PICTURES[id], id);
});
test('the access map names every AI search crawler we check', () => {
  assert.deepEqual(SEARCHERS.map(s => s.token), CRAWLERS.filter(c => c.purpose === 'search').map(c => c.token));
});
