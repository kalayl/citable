import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inferBrandIdentity, identityAttr, mentionsBrand, siteOrganizationNodes } from '../lib/auditors/brand-identity';
import { finalize } from '../lib/auditors/util';
import type { CrawlContext } from '../lib/types';
const ctx = (html: string): CrawlContext => ({ domain: 'example.farm', baseUrl: 'https://example.farm', homepage: { url: 'https://example.farm/', status: 200, html }, samplePages: [], sitemapUrls: [] });
const json = (node: object) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`;
test('external @id and unassociated partners cannot become the site brand', () => {
  for (const node of [{ '@type': 'Organization', '@id': 'https://partner.example/#org', name: 'Partner' }, { '@type': 'Organization', name: 'Partner' }, { '@type': 'Organization', url: 'https://example.farm/', '@id': 'https://partner.example/#org', name: 'Partner' }]) assert.equal(inferBrandIdentity(ctx(json(node))).name, null);
});
test('data-property/type/content and attribute-looking strings never fabricate identity', () => {
  for (const html of ['<meta data-property="og:site_name" content="Partner">', '<meta property="og:site_name" data-content="Partner">', '<meta data-other=\'property="og:site_name"\' content="Partner">', '<script data-type="application/ld+json">{"@type":"Organization","name":"Partner","url":"/"}</script>']) assert.equal(inferBrandIdentity(ctx(html)).name, null);
  assert.equal(identityAttr('<meta content="property=\'og:site_name\'" data-property="x">', 'property'), null);
});
test('standard named and numeric entities retain consistent Unicode brand identity', () => {
  const html = json({ '@type': 'Organization', name: 'Café ©', url: '/' }) + '<meta property="og:site_name" content="Caf&eacute; &copy;">';
  assert.equal(inferBrandIdentity(ctx(html)).name, 'Café ©');
  assert.equal(mentionsBrand('Caf&eacute; &#169; Home', 'Café ©'), true);
  assert.equal(mentionsBrand('Acmeology Home', 'Acme'), false);
});
test('site-associated graph/type-array sameAs excludes partners', () => {
  const html = json({ '@graph': [{ '@type': ['Thing', 'Organization'], name: 'Acme', url: '/', sameAs: ['https://social.example/acme'] }, { '@type': 'Organization', name: 'Partner', '@id': 'https://partner.example/', sameAs: ['https://social.example/partner'] }] });
  assert.deepEqual(siteOrganizationNodes(ctx(html)).map(n => n.name), ['Acme']);
});
test('optional observations cannot become prioritized fixes', () => {
  const result = finalize('test', 'test', 50, [{ severity: 'warning', message: 'Optional brand signal', fix: 'Consider brand text', optional: true }, { severity: 'critical', message: 'Missing title', fix: 'Add title' }]);
  assert.deepEqual(result.topFixes, ['Add title']);
});
