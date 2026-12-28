import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildContext } from '../lib/audit';

const html = '<title>Home</title><a href="/about">About</a><a href="/news">News</a>';
const site = (landed: string) => async (url: string) => {
  const u = new URL(url), path = u.pathname;
  if (path.endsWith('.xml')) return { status: 404, text: '', finalUrl: url };
  return { status: 200, text: html, finalUrl: landed + path };
};
test('a site that moves visitors to www is read there, page by page', async () => {
  const ctx = await buildContext('https://site.example', 'site.example', undefined, site('https://www.site.example'));
  assert.equal(ctx.baseUrl, 'https://www.site.example');
  assert.deepEqual(ctx.panel!.selected, ['https://www.site.example/', 'https://www.site.example/about', 'https://www.site.example/news']);
  assert.equal(ctx.domain, 'site.example');
});
test('a site that moves somewhere else, a frozen list and a tracked site keep the address asked for', async () => {
  const asked = 'https://site.example';
  for (const landed of ['https://other.example', 'https://app.site.example', 'https://www.site.example.evil.example']) assert.equal((await buildContext(asked, 'site.example', undefined, site(landed))).baseUrl, asked, landed);
  assert.equal((await buildContext(asked, 'site.example', [asked + '/'], site('https://www.site.example'))).baseUrl, asked);
  assert.equal((await buildContext(asked, 'site.example', undefined, site('https://www.site.example'), true)).baseUrl, asked);
});
