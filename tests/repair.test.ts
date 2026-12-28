import test from 'node:test';
import assert from 'node:assert/strict';
import { crawlerAccess } from '../lib/crawlers';
import { caller, listRepos, openRepo, propose } from '../lib/github';
import { canWrite } from '../lib/github-pass';
import { allowListing, openRobots, ownAddress, pruneSitemap } from '../lib/repair';
import { difference, makePlan, pageFiles, type Files } from '../lib/repair-plan';
import type { Report } from '../lib/report';

const S = 'https://shop.example', urls = [`${S}/`, `${S}/a`];
const access = (text: string, token: string) => crawlerAccess(text, urls).find(c => c.token === token)!.access;
test('a corrected robots.txt lets AI search in and changes nothing for anyone else', () => {
  for (const text of ['User-agent: *\nDisallow: /\n', '# keep\nUser-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nCrawl-delay: 5\n\nSitemap: https://shop.example/sitemap.xml', 'User-agent: PerplexityBot\r\nDisallow: /\r\n\r\nUser-agent: Claude-SearchBot\r\nDisallow: /\r\nDisallow: /x\r\n', 'user-agent: OAI-SearchBot/1.0 # them\ndisallow: /']) {
    const out = openRobots(text, urls)!; assert.ok(out, text);
    for (const c of crawlerAccess(text, urls)) assert.equal(access(out, c.token), c.purpose === 'search' ? 'allowed' : c.access, `${c.token} in ${text}`);
  }
  const shared = openRobots('# keep\nUser-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\n\nSitemap: https://shop.example/s.xml', urls)!;
  assert.match(shared, /^# keep\nUser-agent: GPTBot\nDisallow: \//); assert.match(shared, /Sitemap: /); assert.ok(openRobots('User-agent: *\nDisallow: /admin', urls) === null);
  assert.match(openRobots('User-agent: *\nDisallow: /\nDisallow: /admin', urls)!, /User-agent: OAI-SearchBot\nUser-agent: Claude-SearchBot[\s\S]*Allow: \/\nDisallow: \/admin/);
  assert.ok(openRobots('User-agent: PerplexityBot\r\nDisallow: /\r\n', urls)!.replace(/\r\n/g, '').indexOf('\n') < 0, 'line endings are kept');
});
test('dead pages leave a sitemap, and the rest stays byte for byte', () => {
  const xml = `<?xml version="1.0"?>\n<urlset>\n  <url><loc>${S}/</loc></url>\n  <url>\n    <loc>${S}/gone?a=1&amp;b=2</loc>\n  </url>\n  <url><loc>${S}/b</loc></url>\n</urlset>\n`;
  assert.equal(pruneSitemap(xml, [`${S}/gone?a=1&b=2`]), `<?xml version="1.0"?>\n<urlset>\n  <url><loc>${S}/</loc></url>\n  <url><loc>${S}/b</loc></url>\n</urlset>\n`);
  assert.equal(pruneSitemap(xml, [`${S}/other`]), null); assert.equal(pruneSitemap(`<urlset><url><loc>${S}/x</loc></url></urlset>`, [`${S}/x`]), null, 'an empty sitemap is not a fix');
});
test('listing and canonical edits touch only their own tag', () => {
  assert.equal(allowListing('<head>\n  <meta name="robots" content="noindex">\n  <title>x</title>'), '<head>\n  <title>x</title>'); assert.equal(allowListing(`<meta content='noindex, max-snippet:50' name=robots>`), `<meta content="max-snippet:50" name=robots>`);
  assert.equal(allowListing('<meta name="description" content="noindex">'), null); assert.equal(ownAddress(`<link rel="stylesheet" href="/"><link rel="canonical" href="${S}/">`, `${S}/a?x=1`), `<link rel="stylesheet" href="/"><link rel="canonical" href="${S}/a">`);
  const start = Date.now(); allowListing('<meta '.repeat(60_000)); ownAddress('<link '.repeat(60_000), S); assert.ok(Date.now() - start < 1500);
});
const report = (fixes: { id: string; pages?: string[] }[]) => ({ domain: 'shop.example', verdict: { pagesRead: urls, fixes: fixes.map(f => ({ title: f.id, detail: 'detail', pages: [], ...f })) } }) as unknown as Report;
const files = (all: Record<string, string>): Files => ({ list: Object.keys(all), read: async p => all[p] ?? null });
test('the right file is found, and when there is none the plan says where to look', async () => {
  const shut = 'User-agent: *\nDisallow: /';
  const p = await makePlan(report([{ id: 'search-crawlers-blocked' }, { id: 'noindex', pages: [`${S}/a`] }, { id: 'canonical-home', pages: [`${S}/a`] }, { id: 'title-missing' }]), shut, files({ 'public/robots.txt': shut, 'docs/robots.txt': 'User-agent: *', 'node_modules/x/robots.txt': shut, 'public/a.html': `<meta name="robots" content="noindex"><link rel="canonical" href="${S}/">` }));
  assert.deepEqual(p.changes.map(c => [c.path, c.ask]), [['public/robots.txt', false], ['public/a.html', true]]); assert.equal(p.changes[1].after, `<link rel="canonical" href="${S}/a">`); assert.deepEqual(p.left.map(l => l.title), ['title-missing']);
  for (const [all, live, say] of [[{ 'app/robots.ts': '' }, shut, /made by app\/robots\.ts/], [{ 'readme.md': '' }, shut, /host or CDN adds it/], [{ 'public/robots.txt': 'User-agent: *\nAllow: /' }, shut, /already lets them in/]] as [Record<string, string>, string, RegExp][]) assert.match((await makePlan(report([{ id: 'search-crawlers-blocked' }]), live, files(all))).left[0].detail, say);
  assert.deepEqual(pageFiles(['public/blog/a.html', 'other/deep/nested/more/public/a.html', 'xa.html', 'dist/a.html', 'a/index.html'], `${S}/a`), ['a/index.html']);
});
test('a pull request is one commit on a new branch, and the main branch is never written to', async () => {
  const sent: [string, string, any][] = [];
  const fake = (async (url: string, init: any) => { const path = url.replace('https://api.github.com', ''); sent.push([init.method, path, init.body && JSON.parse(init.body)]);
    const data = path.startsWith('/user/repos') ? [{ full_name: 'me/old', permissions: { push: true } }, { full_name: 'me/shop', homepage: 'https://shop.example', permissions: { push: true } }, { full_name: 'x/read', permissions: {} }] : path === '/repos/me/shop' ? { default_branch: 'main', permissions: { push: true } } : path.includes('/git/ref/') ? { object: { sha: 'base' } } : path.includes('recursive') ? { tree: [{ type: 'blob', size: 9, path: 'public/robots.txt' }] } : path.includes('/contents/') ? { encoding: 'base64', content: Buffer.from('héllo').toString('base64') } : path.endsWith('/pulls') ? { html_url: 'https://github.com/me/shop/pull/1' } : { sha: 'new', tree: { sha: 'tree' } };
    return new Response(JSON.stringify(data), { status: init.method === 'POST' ? 201 : 200 }); }) as unknown as typeof fetch;
  const call = caller('t', fake); assert.deepEqual((await listRepos(call, 'www.shop.example')).map(r => r.name), ['me/shop', 'me/old']);
  const repo = await openRepo(call, 'me/shop'); assert.equal(await repo.files.read('public/robots.txt'), 'héllo'); sent.length = 0;
  assert.equal(await propose(call, 'me/shop', repo, { branch: 'llmscore/x', title: 't', body: 'b', files: [{ path: 'public/robots.txt', content: 'c' }] }), 'https://github.com/me/shop/pull/1');
  const writes = sent.filter(s => s[0] !== 'GET'); assert.deepEqual(writes.map(w => w[1]), ['/repos/me/shop/git/trees', '/repos/me/shop/git/commits', '/repos/me/shop/git/refs', '/repos/me/shop/pulls']); assert.equal(writes[2][2].ref, 'refs/heads/llmscore/x'); assert.ok(writes.every(w => w[0] === 'POST'));
  await assert.rejects(openRepo(call, 'me/shop/../../user'), /owner\/name/); await assert.rejects(openRepo(caller('t', (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch), 'me/shop'), /Connect again/);
});
test('only a permission to write counts as connected, and differences read plainly', () => {
  assert.ok(canWrite('read:user,public_repo')); assert.ok(canWrite('repo')); assert.ok(!canWrite('read:user user:email repo:status'));
  assert.deepEqual(difference('a\nb\nc\nd', 'a\nx\nc\nd').map(l => l.kind + l.text), ['samea', 'outb', 'inx', 'samec', 'samed']);
});
