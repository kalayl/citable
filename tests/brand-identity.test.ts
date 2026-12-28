import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { auditAiVisibility } from '../lib/auditors/ai-visibility';
import { auditJsonLd } from '../lib/auditors/json-ld';
import { withFetchSignal } from '../lib/http';
import type { CrawlContext } from '../lib/types';

function context(html: string, domain = 'example.farm', samples: string[] = []): CrawlContext {
  return { domain, baseUrl: `https://${domain}`, homepage: { url: `https://${domain}/`, status: 200, html }, samplePages: samples.map((html, i) => ({ url: `https://${domain}/${i}`, status: 200, html })), sitemapUrls: [] };
}
async function audit(ctx: CrawlContext) {
  // Abort pinned auxiliary requests before DNS; stub only external entity lookups.
  const ctrl = new AbortController(); ctrl.abort();
  const stub = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 404 }));
  try { return await withFetchSignal(ctrl.signal, () => auditAiVisibility(ctx)); }
  finally { stub.mock.restore(); }
}
const org = (name: string, url = 'https://example.farm/') => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Organization', name, url })}</script>`;
const site = (name: string) => `<meta content="${name}" property="og:site_name">`;

test('actual Regeno titles and Organization never produce literal-domain rewrite recommendations', async () => {
  const pages = ['home', 'product', 'cattle'].map(name => readFileSync(new URL(`./fixtures/brand-identity/regeno-${name}.html`, import.meta.url), 'utf8'));
  const result = await audit(context(pages[0], 'regeno.farm', pages.slice(1)));
  assert.ok(result.issues.some(i => i.severity === 'pass' && /Brand name in 3\/3 page titles/.test(i.message)));
  assert.ok(!result.issues.some(i => /domain brand|Brand name "regeno.farm"/.test(i.message)));
  assert.ok(result.issues.filter(i => /Brand name missing/.test(i.message)).every(i => /not a metadata defect/.test(i.fix)));
});
test('observed brand beats unrelated domain and multi-part suffix without domain special casing', async () => {
  for (const domain of ['unrelated.co.uk', 'brandless.farm', 'docs.host.example']) {
    const result = await audit(context(`<title>Acme &amp; Sons | Home</title>${site('Acme &amp; Sons')}${org('Acme & Sons', `https://${domain}/`)}<meta content="Acme &amp; Sons helps" name="description">`, domain));
    assert.ok(result.issues.some(i => i.severity === 'pass' && /Brand name in 1\/1/.test(i.message)));
    assert.ok(!result.issues.some(i => /domain brand|Brand name missing/.test(i.message)));
  }
});
test('conflicting and absent identity are uncertainty, not forced title or entity rewrites', async () => {
  for (const html of [`<title>Welcome</title>${org('Acme')}${site('Other')}`, '<title>Welcome</title>', `<title>Welcome</title>${org('Acme')}${org('Other')}`]) {
    const result = await audit(context(html));
    assert.ok(result.issues.some(i => /identity.*uncertain/i.test(i.message) && i.fix === ''));
    assert.ok(!result.issues.some(i => /Include your brand name|consistent with your domain/.test(i.fix)));
  }
});
test('confirmed identity still detects absent brand titles and descriptions', async () => {
  const result = await audit(context(`<title>Home</title>${org('Acme')}${site('Acme')}<meta name="description" content="Tools for everyone">`));
  assert.ok(result.issues.some(i => i.severity === 'warning' && i.optional && /0\/1 page titles/.test(i.message)));
  assert.ok(result.issues.some(i => /Brand name missing/.test(i.message)));
});
test('missing title and missing Organization remain legitimate defects without identity', async () => {
  const ctx = context('<h1>Welcome</h1>');
  const result = await audit(ctx);
  assert.ok(result.issues.some(i => i.severity === 'critical' && /Missing <title>/.test(i.message)));
  assert.ok(result.issues.some(i => i.severity === 'warning' && i.optional && /No Organization schema/.test(i.message)));
  assert.ok((await auditJsonLd(ctx)).issues.some(i => /No JSON-LD/.test(i.message)));
});
test('graph and array Organization types are recognized; unrelated entities do not choose identity', async () => {
  const html = '<title>Acme Home</title>' + site('Acme') + '<script type="application/ld+json">' + JSON.stringify({ '@graph': [{ '@type': ['Thing', 'Organization'], name: 'Acme', url: 'https://example.farm/' }, { '@type': 'Organization', name: 'Partner', url: 'https://partner.example/' }] }) + '</script>';
  const result = await audit(context(html));
  assert.ok(result.issues.some(i => /Organization schema with name "Acme"/.test(i.message)));
  assert.ok(result.issues.some(i => i.severity === 'pass' && /Brand name in 1\/1/.test(i.message)));
});
