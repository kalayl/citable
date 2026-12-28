import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRelease, compareRobots, releaseText, type ReleaseTools, type Seen } from '../lib/release-check';
import { hostIn, previewWorkflow, robotsWorkflow } from '../lib/release-workflow';

const LIVE = 'https://shop.example', NEW = 'https://new.host.example';
const text = '<p>' + 'We mend bicycles and sell parts for them in our shop on the high street. '.repeat(6) + '</p>';
const html = (body = text, head = '') => `<html><head><title>x</title>${head}</head><body><h1>Shop</h1>${body}</body></html>`;
type Side = Record<string, string | number | { html?: string; tags?: string[]; to?: string; status?: number }>;
function tools(live: Side, fresh: Side, robots: string | null = ''): ReleaseTools {
  const side = (s: Side, origin: string) => (path: string): Seen | null => {
    const got = s[path] ?? (path === '/robots.txt' ? { status: 404 } : 404);
    if (got === 0) return null;
    const o = typeof got === 'string' ? { html: got } : typeof got === 'number' ? { status: got } : got;
    return { url: o.to ?? origin + path, status: o.status ?? 200, html: o.html ?? '', robotsTags: o.tags ?? [] };
  };
  return { see: async url => { const u = new URL(url); return side(u.origin === LIVE ? live : fresh, u.origin)(u.pathname); },
    map: async base => ({ robots, origin: base, paths: Object.keys(base === LIVE ? live : fresh).filter(p => p !== '/robots.txt') }) };
}
const go = (live: Side, fresh: Side, robots: string | null = '') => checkRelease({ live: 'shop.example', preview: NEW }, tools(live, fresh, robots));
const site: Side = { '/': html(), '/a': html(), '/b': html() };

test('an unchanged release passes, and a preview-wide noindex header is ignored', async () => {
  assert.equal((await go(site, site)).status, 'pass');
  const tag = (h: string) => ({ html: h, tags: ['noindex'] });
  const r = await go(site, { '/robots.txt': { html: 'User-agent: *\nAllow: /', tags: ['noindex'] }, '/': tag(html()), '/a': tag(html()), '/b': tag(html()) });
  assert.equal(r.status, 'pass'); assert.match(r.notes.join(), /which is normal/); assert.equal(r.compared.length, 3);
});
test('a noindex header on some pages only stops the release', async () => {
  const r = await go(site, { ...site, '/a': { html: html(), tags: ['noindex'] } });
  assert.equal(r.status, 'stop'); assert.deepEqual(r.problems.map(p => [p.id, p.pages]), [['noindex', [`${LIVE}/a`]]]);
});
test('robots.txt that shuts out AI search stops it, unless the live site already does the same', async () => {
  const shut: Side = { ...site, '/robots.txt': 'User-agent: *\nDisallow: /' };
  const r = await go(site, shut); assert.equal(r.status, 'stop'); assert.match(r.headline, /would block AI search/); assert.match(releaseText(r), /every AI search crawler/);
  const same = await go(site, shut, 'User-agent: *\nDisallow: /'); assert.equal(same.status, 'pass'); assert.match(same.notes.join(), /already blocked on the live site/);
});
test('new Disallow rules name the pages, and blocking training is only a note', () => {
  const urls = [`${LIVE}/`, `${LIVE}/a`, `${LIVE}/b`];
  const hides = compareRobots('User-agent: *\nDisallow: /b', 'User-agent: *\nDisallow: /a\nDisallow: /b', urls); assert.deepEqual(hides.problems[0].pages, [`${LIVE}/a`]);
  const training = compareRobots('', 'User-agent: GPTBot\nDisallow: /', urls); assert.equal(training.problems.length, 0); assert.match(training.notes.join(), /doesn't affect AI search/);
});
test('missing, empty, sign-in and copied pages stop it only when new', async () => {
  const live: Side = { ...site, '/c': html(), '/d': html(), '/old': 404, '/e': '<html><body><div id="root"></div><script src="x"></script></body></html>' };
  const r = await go(live, { '/': html(), '/a': 404, '/b': '<html><body><div id="root"></div><script src="x"></script></body></html>', '/c': { html: html(), to: `${NEW}/login` }, '/d': html(text, `<link rel="canonical" href="${LIVE}/">`), '/e': live['/e'] });
  assert.deepEqual(r.problems.map(p => [p.id, p.pages]), [['pages-gone', [`${LIVE}/a`]], ['empty', [`${LIVE}/b`]], ['sign-in', [`${LIVE}/c`]], ['canonical-home', [`${LIVE}/d`]]]);
});
test('a preview we cannot fairly compare is a setup problem, never a pass', async () => {
  for (const [home, say] of [[401, /locked/], [{ to: 'https://vercel.com/sso-api' , html: 'x' }, /locked/], [{ to: `${LIVE}/`, html: html() }, /sends visitors to the live site/], [0, /didn't answer/]] as [Side[string], RegExp][]) {
    const r = await go(site, { ...site, '/': home }); assert.equal(r.status, 'setup'); assert.match(r.headline, say);
  }
  const unread = await go({ '/': 403 }, site); assert.equal(unread.status, 'setup'); assert.match(unread.headline, /couldn't read the live site/);
});
test('a site that is not live yet is judged on its own', async () => {
  const r = await checkRelease({ preview: NEW }, tools({}, { ...site, '/b': html(text, '<meta name="robots" content="noindex">') })); assert.deepEqual(r.problems[0].pages, [`${NEW}/b`]);
});
test('robots.txt alone can be checked, and bad addresses are refused', async () => {
  const r = await checkRelease({ live: 'shop.example', robots: 'User-agent: OAI-SearchBot\nDisallow: /' }, tools(site, {})); assert.equal(r.status, 'stop'); assert.match(r.problems[0].title, /ChatGPT/);
  for (const bad of [{ preview: 'http://10.0.0.1' }, { live: 'shop.example' }, { live: 'shop.example', preview: 'https://shop.example' }]) await assert.rejects(checkRelease(bad, tools(site, site)), /address|robots/);
});
test('nothing typed on the page can add to the script in the file', () => {
  for (const bad of ['x.com"; curl evil', '$(id).com', 'a.com\n  evil: true', '']) assert.equal(hostIn(bad), 'yourdomain.com');
  assert.equal(hostIn('https://Shop.Example/a?b'), 'shop.example');
  for (const file of [previewWorkflow('shop.example'), robotsWorkflow('shop.example')]) { assert.match(file, /LIVE: https:\/\/shop\.example\n/); assert.ok(!/run: \|[\s\S]*\$\{\{/.test(file)); }
});
