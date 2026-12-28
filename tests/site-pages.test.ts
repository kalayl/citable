import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import sitemap from '../app/sitemap';
import { failureCopy } from '../lib/failure-copy';
import { auditFailureResponse, AuditFailure } from '../lib/audit-failure';
import { OPERATOR, pageMetadata } from '../lib/page-metadata';
import { toReport } from '../lib/verdict';
import { NextResponse } from 'next/server';
import { attachSessionCookie } from '../lib/session-anon';

test('no site-wide canonical can turn every page into a copy of the homepage', () => {
  assert.doesNotMatch(readFileSync('app/layout.tsx', 'utf8'), /canonical/);
  assert.equal(pageMetadata('/compare', 'T', 'D').alternates?.canonical, 'https://llmscore.io/compare');
});
test('every public page is in the sitemap, private pages are not', () => {
  const urls = sitemap().map(entry => entry.url);
  assert.equal(new Set(urls).size, urls.length);
  for (const path of ['', '/compare', '/onboarding', '/bot', '/support', '/privacy', '/terms']) assert.ok(urls.includes('https://llmscore.io' + path), path);
  for (const slug of readdirSync('app/checks', { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)) assert.ok(urls.includes('https://llmscore.io/checks/' + slug), slug);
  for (const path of ['/signin', '/monitoring', '/visibility', '/schedules', '/sharing']) assert.ok(!urls.some(u => u.endsWith(path)), path);
});
test('failure messages say what happened to that site', () => {
  const copy = (kind: 'transport' | 'upstream_http' | 'timeout', stage: 'dns' | 'request', upstreamStatus: number | null = null) => {
    const { status, body } = auditFailureResponse(new AuditFailure({ kind, stage, upstreamStatus })); return failureCopy(body, status, 'shop.example').title; };
  assert.equal(copy('transport', 'dns'), "We couldn't find shop.example");
  assert.equal(copy('upstream_http', 'request', 403), 'shop.example refused our crawler');
  assert.equal(copy('timeout', 'request'), 'shop.example took too long to answer');
  assert.equal(failureCopy({}, 500).title, "The check didn't finish");
});
test('the page response leaves out the bulky evidence', () => {
  const verdict = { version: 'v' } as never;
  const small = toReport({ domain: 'a.example', url: 'https://a.example', crawledAt: 'now', pagesCrawled: 1, verdict, categories: [], topFixes: [], overallScore: 1, trackingEvidence: {} } as never);
  assert.deepEqual(Object.keys(small).sort(), ['crawledAt', 'domain', 'pagesCrawled', 'url', 'verdict']);
});
test('the legal pages are finished pages, and every contact goes to one address', () => {
  for (const file of ['privacy', 'terms', 'support', 'bot']) {
    const text = readFileSync(`app/${file}/page.tsx`, 'utf8');
    assert.ok(text.includes('SUPPORT_EMAIL'), file);
    assert.doesNotMatch(text, /approval|pending|draft|doesn&apos;t have a support address/i, file);
  }
});
test('a free check sets no visitor cookie', () => {
  const key = process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_SECRET_KEY;
  const res = NextResponse.json({}); attachSessionCookie(res, 'abcdefghijkl'); assert.equal(res.headers.get('set-cookie'), null);
  process.env.STRIPE_SECRET_KEY = 'test-only'; attachSessionCookie(res, 'abcdefghijkl'); assert.match(res.headers.get('set-cookie')!, /abcdefghijkl/);
  if (key) process.env.STRIPE_SECRET_KEY = key; else delete process.env.STRIPE_SECRET_KEY;
});
test('the site says which registered company runs it', () => {
  assert.match(OPERATOR.number, /^\d{8}$/);
  for (const file of ['app/privacy/page.tsx', 'app/terms/page.tsx', 'components/SiteFooter.tsx']) assert.ok(readFileSync(file, 'utf8').includes('OPERATOR.name'), file);
  assert.doesNotMatch(readFileSync('app/privacy/page.tsx', 'utf8'), /For the legal name/);
});
