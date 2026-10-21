import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inferBrandIdentity, siteOrganizationNodes } from '../lib/auditors/brand-identity';
import { auditInternalLinks } from '../lib/auditors/internal-links';
import { auditAiVisibility } from '../lib/auditors/ai-visibility';
import { auditJsonLd } from '../lib/auditors/json-ld';
import { auditContentGaps } from '../lib/auditors/content-gaps';
import { withFetchSignal } from '../lib/http';
import type { CrawlContext, CategoryResult } from '../lib/types';

const context = (html: string, url = 'https://www.example.test/'): CrawlContext => ({ domain: 'example.test', baseUrl: 'https://example.test', homepage: { url, status: 200, html }, samplePages: [], sitemapUrls: [] });
const offlineAi = (ctx: CrawlContext) => { const controller = new AbortController(); controller.abort(); return withFetchSignal(controller.signal, () => auditAiVisibility(ctx)); };
const linkCount = (result: CategoryResult) => Number(result.issues.find(i => /^\d+ internal links on homepage$/.test(i.message))?.message.split(' ')[0] ?? 0);
const portfolio = `<title>Bruno's</title><meta name="description" content="Bruno Simon's creative portfolio"><meta itemprop="name" content="Bruno Simon"><meta property="og:title" content="Bruno Simon"><meta property="og:site_name" content="Three.js Journey">`;

test('independently corroborated personal portfolio declaration conflicts with course site name, not a replacement guessed brand', async () => {
  const ctx = context(portfolio);
  const identity = inferBrandIdentity(ctx);
  assert.equal(identity.name, null);
  assert.equal(identity.organizationName, null);
  assert.match(identity.reason, /conflict/i);
  assert.match(identity.reason, /Three\.js Journey/);
  assert.match(identity.reason, /Bruno Simon/);
  const ai = await offlineAi(ctx);
  assert.ok(ai.issues.some(i => /Brand identity is uncertain:.*conflict.*Brand-presence checks were not evaluated/i.test(i.message) && i.fix === ''));
  assert.ok(!ai.issues.some(i => /page titles|Brand name missing|Observed self-declared brand identity/.test(i.message)));
});

test('generic descriptive titles and unsupported alternatives do not fabricate conflict or identity', () => {
  for (const html of [
    '<title>3.15.0 Documentation</title><meta property="og:site_name" content="Python documentation"><meta name="description" content="Language reference">',
    '<title>Home</title><meta property="og:site_name" content="Acme"><meta property="og:title" content="Tools for everyone"><meta name="description" content="Useful tools">',
    portfolio.replace('<meta itemprop="name" content="Bruno Simon">', ''),
    portfolio.replace('<meta property="og:title" content="Bruno Simon">', ''),
    portfolio.replace("Bruno Simon's creative portfolio", 'Course description'),
    portfolio.replace("<title>Bruno's</title>", '<title>Home</title>'),
    portfolio.replace('<meta itemprop="name" content="Bruno Simon">', '<!-- <meta itemprop="name" content="Bruno Simon"> -->'),
  ]) assert.notEqual(inferBrandIdentity(context(html)).name, null);
  for (const html of ['<title>Bruno Simon</title>', portfolio.replace('<meta property="og:site_name" content="Three.js Journey">', '')]) assert.equal(inferBrandIdentity(context(html)).name, null);
});

test('DOM links accept full URL fragments and unquoted attributes, normalize and deduplicate', async () => {
  const ctx = context('<nav><a href="https://www.example.test/events/#upcoming">Events</a><a href="/events/#past">Past</a><a href=/emergencies/nepal>Emergency</a><a href="/events/?track=1">Duplicate</a></nav>');
  assert.equal(linkCount(await auditInternalLinks(ctx)), 2);
});

test('parser-observed anchors exclude common inert markup, fragment-only, assets, protocols and origin impostors', async () => {
  const ctx = context(`<nav><a href="/real?x=1&amp;y=2#part">Real</a><a href='/real/'>Duplicate</a><a href=#part>Local fragment</a><a href=" #part ">Whitespace fragment</a><a href="/file.PDF?download#page">Asset</a><a href="https://www.example.test.evil.test/a">Impostor</a><a href="https://example.test/a">Different origin</a><a href="http://www.example.test/a">Different scheme</a><a href="mailto:a@example.test">Mail</a><a href="javascript:alert(1)">JS</a><a data-href="/fake">Not href</a><a title='href="/fake2"'>Not href</a><!-- <a href="/comment"> --><script>const fake='<a href="/script">';</script><style>a:before{content:'<a href="/style">'}</style><textarea><a href="/textarea">Text</a></textarea><title><a href="/title">Title text</a></title><template><a href="/template">Template</a><template><a href="/nested-template">Nested</a></template></template><xmp><a href="/xmp">Text</a></xmp><iframe><a href="/iframe">Fallback</a></iframe><noembed><a href="/noembed">Fallback</a></noembed><noframes><a href="/noframes">Fallback</a></noframes></nav>`);
  assert.equal(linkCount(await auditInternalLinks(ctx)), 1);
  assert.equal(linkCount(await auditInternalLinks(context('<nav><a href="#only">Only</a></nav>'))), 0);
});

test('coherent personal declarations remain observed evidence without a guessed replacement', () => {
  assert.equal(inferBrandIdentity(context(portfolio.replace('Three.js Journey', 'Bruno Simon'))).name, 'Bruno Simon');
  assert.equal(inferBrandIdentity(context(portfolio.replace(/Bruno/g, 'Alex').replace(/Simon/g, 'Taylor'))).name, null);
});

test('portable nonstandard MDN declaration retains user-facing qualification', async () => {
  const ctx = context('<title>JavaScript reference</title><meta name="og:site_name" content="MDN Web Docs">');
  assert.equal(inferBrandIdentity(ctx).name, 'MDN Web Docs');
  const ai = await offlineAi(ctx);
  assert.ok(ai.issues.some(i => /MDN Web Docs.*name attribute, nonstandard self-declaration.*ownership and applicability are unverified/.test(i.message) && i.optional));
});

test('portable subtype and exact sameAs evidence is positive in identity, AI and JSON-LD categories', async () => {
  for (const [subtype, name, count] of [['CollegeOrUniversity', 'University of Cambridge', 2], ['NGO', 'Oxfam International', 5]] as const) {
    const sameAs = Array.from({ length: count }, (_, n) => `https://profiles.example/${n}`);
    const ctx = context(`<script type="application/ld+json">${JSON.stringify({ '@type': subtype, name, url: '/', sameAs })}</script>`);
    assert.equal(inferBrandIdentity(ctx).organizationName, name);
    assert.deepEqual(siteOrganizationNodes(ctx)[0].sameAs, sameAs);
    assert.ok((await auditJsonLd(ctx)).issues.some(i => i.message === 'Organization schema present' && i.severity === 'pass'));
    const ai = await offlineAi(ctx);
    assert.ok(ai.issues.some(i => i.message === `Organization schema with name "${name}" found` && i.severity === 'pass'));
    assert.ok(ai.issues.some(i => count === 2 ? /^Only 2 sameAs links observed/.test(i.message) : i.message === '5 sameAs social profile links in Organization schema'));
  }
});

test('portable portfolio no-FAQ and absolute identity-link observations are affirmative results', async () => {
  const ctx = context('<title>Portfolio</title><h2>Projects</h2><p>Designer and engineer biography.</p><a href="https://www.example.test/about/">About</a><a href="https://www.example.test/contact/">Contact</a>');
  const gaps = await auditContentGaps(ctx);
  assert.ok(gaps.issues.some(i => i.message === 'No FAQ or Q&A format content detected on sampled pages' && i.optional && i.severity === 'warning'));
  assert.ok(!gaps.issues.some(i => i.severity === 'pass' && /FAQ|Q&A|Question-heading/.test(i.message)));
  const ai = await offlineAi(ctx);
  assert.ok(ai.issues.some(i => i.message === 'About/Contact/help URL pattern linked from sampled homepage; purpose and page content are unverified' && i.severity === 'pass'));
});

// Optional exact saved-input replay: portable tests above need no external workspace.
// Set CITABLE_SAVED_FACTUAL_DIR to the preserved batch directory; never fetch or recreate it.
const savedBase = process.env.CITABLE_SAVED_FACTUAL_DIR;
function saved(id: string): CrawlContext {
  const html = readFileSync(`${savedBase}/raw/${id}/homepage.html`, 'utf8');
  const gt = JSON.parse(readFileSync(`${savedBase}/raw/${id}/groundtruth.json`, 'utf8'))[0];
  const result = JSON.parse(readFileSync(`${savedBase}/raw/${id}/result.json`, 'utf8'));
  assert.equal(createHash('sha256').update(html).digest('hex'), gt.evaluatedTextSha256, `${id}: exact captured homepage hash`);
  assert.equal(gt.status, 200);
  return { baseUrl: result.url, domain: result.domain, homepage: { url: gt.finalUrl, status: gt.status, html }, samplePages: [], sitemapUrls: [] };
}
for (const [id, count] of [['011',101],['055',28],['065',47],['067',54],['072',74],['074',111],['081',2],['082',0],['091',92],['093',106]] as const) {
  test(`exact saved ${id}: ${count} unique normalized static internal targets and bounded factual evidence`, { skip: !savedBase }, async () => {
    const ctx = saved(id);
    assert.equal(linkCount(await auditInternalLinks(ctx)), count);
    const ai = await offlineAi(ctx);
    const identity = inferBrandIdentity(ctx);
    if (id === '082') {
      assert.equal(identity.name, null);
      assert.match(identity.reason, /conflict.*Three\.js Journey.*Bruno Simon/i);
      assert.ok(ai.issues.some(i => /Brand identity is uncertain:.*conflict.*not evaluated/i.test(i.message)));
      assert.ok(!ai.issues.some(i => /page titles|Brand name missing|Observed self-declared brand identity/.test(i.message)));
    }
    if (id === '011') {
      assert.equal(identity.name, 'MDN Web Docs');
      assert.ok(identity.sources.includes('og:site_name (name attribute, nonstandard self-declaration)'));
      assert.match(identity.reason, /self-declared.*unverified/i);
      assert.ok(ai.issues.some(i => /MDN Web Docs.*name attribute, nonstandard self-declaration.*ownership and applicability are unverified/.test(i.message) && i.optional));
    }
    if (id === '055' || id === '067') {
      const name = id === '055' ? 'University of Cambridge' : 'Oxfam International';
      const subtype = id === '055' ? 'CollegeOrUniversity' : 'NGO';
      const count = id === '055' ? 2 : 5;
      const nodes = siteOrganizationNodes(ctx);
      assert.equal(identity.organizationName, name);
      assert.ok(nodes.some(n => n.name === name && (Array.isArray(n['@type']) ? n['@type'].includes(subtype) : n['@type'] === subtype)));
      assert.equal(new Set(nodes.flatMap(n => Array.isArray(n.sameAs) ? n.sameAs : [])).size, count);
      assert.ok(ai.issues.some(i => i.message === `Organization schema with name "${name}" found` && i.severity === 'pass'));
      assert.ok(ai.issues.some(i => id === '055' ? /^Only 2 sameAs links observed/.test(i.message) : i.message === '5 sameAs social profile links in Organization schema'));
      const schema = await auditJsonLd(ctx);
      assert.ok(schema.issues.some(i => i.message === 'Organization schema present' && i.severity === 'pass'));
      assert.ok(!ai.issues.some(i => /^No (Organization|sameAs)/.test(i.message)));
    }
    if (id === '065' || id === '093') {
      assert.ok(ai.issues.some(i => i.severity === 'pass' && i.message === 'About/Contact/help URL pattern linked from sampled homepage; purpose and page content are unverified'));
    }
    if (id === '081') {
      const gaps = await auditContentGaps(ctx);
      assert.ok(gaps.issues.some(i => i.message === 'No FAQ or Q&A format content detected on sampled pages' && i.severity === 'warning' && i.optional));
      assert.ok(!gaps.issues.some(i => i.severity === 'pass' && /FAQ|Q&A|Question-heading/.test(i.message)));
    }
  });
}
