import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tameHtml } from '../lib/html-guard';
import { pinnedRequest, stripTags, type PinnedResponse } from '../lib/http';
import { headerNoindex, pageBlocks, blocksAsText } from '../lib/page-reading';
import { staticElements } from '../lib/auditors/static-elements';
import { NAMES_TESTED, readAnswer, testServerAccess } from '../lib/server-access';
import { checkAddresses, forgetLists, inRanges, parseRanges } from '../lib/address-lists';
import { readLine, summariseVisits, addressKey, VISITORS, type Visit } from '../lib/visits';
import { archiveRecord, forgetArchive, readCrawl } from '../lib/archive';
import { choosePages, findAnswer } from '../lib/answers';
import { asksUsToStayOut } from '../lib/crawlers';
import { FetchFault } from '../lib/audit-failure';
import { buildVerdict } from '../lib/verdict';
import { POST } from '../app/api/visits/route';
import { page } from './e2e/fixtures';
import { createServer } from 'node:http';
import { request } from 'node:http';

test('ordinary and untidy pages pass the guard untouched', () => {
  for (const html of ['<!doctype html><html><head><title>A</title></head><body><p>One<p>Two<ul><li>a<li>b</ul><br><img src=x></body></html>', '<div><b>unclosed</div>'.repeat(50), '<script>if (a < b && c > d) {}</script><p>x</p>', '<!-- note --><div data-x=\'{"a":"<b>"}\'>y</div>', '5 < 6', '', '<table><tr><td>1<td>2</table>'.repeat(300)]) assert.equal(tameHtml(html), html);
});
test('pages built to hang the parser are read in moments', () => {
  const fill = (s: string) => s.repeat(Math.floor(600_000 / s.length));
  for (const html of [fill('<div>'), fill('<b>'), fill('<div><span>a</div>'), fill('<'), fill('<a '), fill('<a href='), fill('<h2>'), fill('<!--'), fill('<title>'), fill('<p><b>'), fill('<div>') + fill('</div>')]) {
    const started = Date.now(), tame = tameHtml(html);
    staticElements(tame, 'h1'); pageBlocks(tame); stripTags(html); tame.match(/<h2[^>]*>([\s\S]*?)<\/h2>/gi);
    assert.ok(Date.now() - started < 5000, `${html.slice(0, 12)} took ${Date.now() - started} ms`);
  }
});
test('text after a hostile run is still read', () => {
  assert.match(blocksAsText(pageBlocks(tameHtml('<i>'.repeat(400) + '<h1>Still here</h1><p>Words</p>'))), /Still here[\s\S]*Words/);
});
test('text is read in order, with headings, and without menus being mistaken for answers', () => {
  const blocks = pageBlocks('<nav>Menu</nav><h2>Why &amp; how</h2><p>One <i>two</i><br>three</p><script>no()</script><template>no</template>');
  assert.deepEqual(blocks.map(b => [b.text, b.heading, b.furniture]), [['Menu', 0, true], ['Why & how', 2, false], ['One two', 0, false], ['three', 0, false]]);
});
test('X-Robots-Tag counts only when it speaks to search', () => {
  for (const tags of [['noindex'], ['none'], ['googlebot: noindex'], ['max-snippet: 5, noindex'], ['nofollow', 'NOINDEX']]) assert.equal(headerNoindex(tags), true, tags.join());
  for (const tags of [[], ['nofollow'], ['otherbot: noindex, nofollow'], ['googlebot: nofollow, otherbot: noindex'], ['unavailable_after: 25 Jun 2030 15:00:00 GMT']]) assert.equal(headerNoindex(tags), false, tags.join());
  const v = buildVerdict({ ctx: { baseUrl: 'https://a.example', domain: 'a.example', homepage: { ...page('https://a.example', '/'), robotsTags: ['noindex'] }, samplePages: [], sitemapUrls: [] }, categories: [], robots: { status: 200, text: '' } });
  assert.deepEqual([v.fixes[0].id, v.status], ['noindex-header', 'fix']);
});
test('the reader keeps separate headers apart, stops at its limit and notes redirects', async () => {
  const server = createServer((req, res) => { if (req.url === '/old') { res.writeHead(301, { location: '/new' }); return res.end(); } res.setHeader('X-Robots-Tag', ['googlebot: nofollow', 'noindex']); res.end('x'.repeat(5000)); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const { port } = server.address() as { port: number };
  // The address check still sees a public address; only the final connection is pointed at the local test server.
  const lookupFn = (async () => [{ address: '93.184.216.34', family: 4 }]) as never;
  const requestFn = ((url: URL, options: object, cb: never) => request({ ...options, lookup: undefined, host: '127.0.0.1', port, path: url.pathname, servername: undefined } as never, cb)) as never;
  try {
    const res = await pinnedRequest('http://site.example/old', { lookupFn, requestFn, maxBytes: 1000, truncate: true });
    assert.deepEqual([res.status, res.text.length, res.truncated, res.robotsTags, res.hops, res.finalUrl], [200, 1000, true, ['googlebot: nofollow', 'noindex'], ['http://site.example/old'], 'http://site.example/new']);
    await assert.rejects(pinnedRequest('http://site.example/new', { lookupFn, requestFn, maxBytes: 1000 }), FetchFault);
    await assert.rejects(pinnedRequest('http://site.example/', { lookupFn: (async () => [{ address: '10.0.0.1', family: 4 }]) as never, requestFn }), FetchFault);
  } finally { server.close(); }
});

const answered = (status: number, headers: Record<string, string> = {}, text = ''): PinnedResponse => ({ status, headers, text, finalUrl: 'https://a.example/', robotsTags: [], waitedMs: 1, bytes: 0, truncated: false, hops: [] });
test('a server refusal needs the name, twice, with the plain request working before and after', async () => {
  const seen: (string | undefined)[] = [];
  const r = await testServerAccess('https://a.example/', '', async (_, agent) => { seen.push(agent); return answered(agent?.includes('PerplexityBot') ? 403 : 200); });
  assert.deepEqual(r!.names.filter(n => n.answer === 'refused').map(n => n.token), ['PerplexityBot']);
  assert.ok(seen.every(a => !a || (a.includes('LLMScoreBot') && a.includes('https://llmscore.io/bot') && a.includes('access test for'))), 'every request says who we are');
  assert.ok(!seen.some(a => /Googlebot|bingbot/i.test(a ?? '')));
  let calls = 0; const once = await testServerAccess('https://a.example/', '', async (_, agent) => answered(agent?.includes('Claude-User') && ++calls === 1 ? 403 : 200));
  assert.equal(once!.names.find(n => n.token === 'Claude-User')!.answer, 'unclear');
  let plain = 0; const tired = await testServerAccess('https://a.example/', '', async (_, agent) => answered(agent ? 403 : ++plain === 1 ? 200 : 403));
  assert.ok(tired!.names.every(n => n.answer === 'unclear'), 'a site that starts refusing everyone is not blocking by name');
});
test('names robots.txt keeps out are never used, and no answer means no finding', async () => {
  const seen: string[] = [];
  await testServerAccess('https://a.example/', 'User-agent: OAI-SearchBot\nUser-agent: Claude-User\nDisallow: /', async (_, agent) => { if (agent) seen.push(agent); return answered(200); });
  assert.equal(seen.length, NAMES_TESTED.length - 2); assert.ok(!seen.join().includes('OAI-SearchBot'));
  assert.equal(await testServerAccess('https://a.example/', 'User-agent: *\nDisallow: /', async () => { throw new Error('must not ask'); }), null);
  assert.equal(await testServerAccess('https://a.example/', '', async () => { throw new FetchFault({ kind: 'timeout', stage: 'request', upstreamStatus: null }, 'x'); }), null);
});
test('a challenge page is told apart from a page, a refusal and a fault', () => {
  assert.equal(readAnswer(answered(200)), 'served'); assert.equal(readAnswer(answered(402)), 'refused'); assert.equal(readAnswer(answered(403, { 'cf-mitigated': 'challenge' })), 'challenged');
  assert.equal(readAnswer(answered(403, {}, '<script src="/cdn-cgi/challenge-platform/x">')), 'challenged'); assert.equal(readAnswer(answered(200, {}, '/cdn-cgi/challenge-platform/')), 'served');
  for (const s of [429, 500, 503, 404]) assert.equal(readAnswer(answered(s)), 'unclear');
});
test('a refusal by the server is a fix to confirm, not a block', () => {
  const ctx = { baseUrl: 'https://a.example', domain: 'a.example', homepage: page('https://a.example', '/'), samplePages: [], sitemapUrls: [] };
  const v = buildVerdict({ ctx, categories: [], robots: { status: 200, text: '' }, server: { url: 'https://a.example/', names: [{ token: 'OAI-SearchBot', label: 'ChatGPT search', answer: 'refused', status: 403 }] } });
  assert.deepEqual([v.status, v.headline, v.fixes[0].id, v.fixes[0].askIfDeliberate], ['fix', 'The server may be turning AI search away', 'server-refuses', true]); assert.match(v.fixes[0].detail, /may still let the real crawler in/);
});
test('only a rule for our own name keeps us out', () => {
  assert.equal(asksUsToStayOut('User-agent: LLMScoreBot\nDisallow: /', '/a'), true); assert.equal(asksUsToStayOut('User-agent: LLMScoreBot/1.0\nDisallow: /private', '/a'), false);
  assert.equal(asksUsToStayOut('User-agent: *\nDisallow: /', '/'), false); assert.equal(asksUsToStayOut(null, '/'), false);
});

const combined = (ip: string, agent: string, status: number | string = 200, path = '/x', tail = '') => `${ip} - - [10/Oct/2026:13:55:36 +0100] "GET ${path} HTTP/1.1" ${status} 5 "-" "${agent}"${tail}`;
test('visits are read from common log formats, and lookalikes are left out', () => {
  assert.deepEqual(readLine(combined('20.42.10.176', 'Mozilla/5.0; compatible; OAI-SearchBot/1.4', 403, '/p?token=secret')), { token: 'OAI-SearchBot', addresses: ['20.42.10.176'], proxied: false, status: 403, path: '/p', at: '2026-10-10T12:55:36.000Z' });
  assert.equal(readLine('{"timestamp":"2026-12-01T10:00:00.123Z","clientIp":"2600:1f28:365:8000::12","path":"/a","statusCode":200,"userAgent":["CCBot/2.0"]}')!.addresses[0], '2600:1f28:365:8000::12');
  const cloudflare = readLine('{"ClientIP":"66.249.66.1","ClientRequestURI":"/b","EdgeResponseStatus":429,"ClientRequestUserAgent":"Mozilla/5.0 (compatible; Googlebot/2.1)"}')!; assert.deepEqual([cloudflare.token, cloudflare.status, cloudflare.path], ['Googlebot', 429, '/b']);
  const iis = readLine('2026-12-01 10:00:01 W3SVC 10.0.0.1 GET /c - 443 - 40.77.167.1 Mozilla/5.0+(compatible;+bingbot/2.0;) - 200 0 0 15')!; assert.deepEqual([iis.token, iis.status, iis.proxied], ['Bingbot', 200, true]);
  for (const line of [combined('1.2.3.4', 'Mozilla/5.0 Chrome', 200, '/blog/what-is-gptbot'), combined('1.2.3.4', 'LLMScoreBot/1.0; access test for ClaudeBot'), combined('1.2.3.4', 'NotGPTBotty'), '', 'x'.repeat(50_000)]) assert.equal(readLine(line), null, line.slice(0, 80));
  const started = Date.now(); readLine('"' .repeat(8000) + 'GPTBot'); readLine('1:'.repeat(4000) + 'GPTBot'); assert.ok(Date.now() - started < 1000);
});
test('addresses are matched against ranges, and nonsense lists are ignored', () => {
  const ranges = parseRanges(JSON.stringify({ prefixes: [{ ipv4Prefix: '20.42.10.176/28' }, { ipv6Prefix: '2600:1f28:365:8000::/56' }, { ipv4Prefix: '0.0.0.0/0' }, { ipv4Prefix: 'bad' }] }))!;
  assert.deepEqual(['20.42.10.191', '20.42.10.192', '2600:1f28:365:8011::1', '2600:1f28:366::1', '::ffff:20.42.10.180', 'x'].map(a => inRanges(a, ranges)), [true, false, true, false, true, false]);
  assert.equal(parseRanges('{"prefixes":[]}'), null); assert.equal(parseRanges('null'), null); assert.throws(() => parseRanges('<html>'));
});
test('a list that cannot be read never makes a visitor look fake', async () => {
  forgetLists(); let reads = 0;
  const items = [{ token: 'GPTBot', address: '20.42.10.176' }, { token: 'ClaudeBot', address: '1.1.1.1' }, { token: 'Meta-ExternalAgent', address: '1.1.1.1' }];
  const read = async (url: string) => { reads++; return url.includes('gptbot') ? JSON.stringify({ prefixes: [{ ipv4Prefix: '20.42.10.176/28' }] }) : null; };
  const answers = await checkAddresses(items, read);
  assert.deepEqual(Object.values(answers), ['listed', 'unknown', 'unknown']); await checkAddresses(items, read); assert.equal(reads, 2, 'lists are kept, and a failed one is not retried at once');
  forgetLists();
});
test('the summary leads with real crawlers being refused, and an address from a proxy is labelled', () => {
  const visits = [combined('20.42.10.176', 'OAI-SearchBot', 403), combined('9.9.9.9', 'OAI-SearchBot'), combined('10.0.0.1', 'PerplexityBot', 200, '/', ' "3.3.3.3"'), combined('-', 'GPTBot')].map(readLine) as Visit[];
  const r = summariseVisits(visits, { [addressKey('OAI-SearchBot', '20.42.10.176')]: 'listed', [addressKey('OAI-SearchBot', '9.9.9.9')]: 'unlisted', [addressKey('PerplexityBot', '3.3.3.3')]: 'listed' }, 4);
  assert.equal(r.headline, 'Your server is turning away ChatGPT search'); assert.equal(r.findings[0].status, 'blocked');
  const by = Object.fromEntries(r.visitors.map(v => [v.token, v])); assert.deepEqual([by['OAI-SearchBot'].real, by['OAI-SearchBot'].notListed, by.PerplexityBot.real, by.PerplexityBot.viaProxy, by.GPTBot.unproven], [1, 1, 0, 1, 1]);
  assert.equal(summariseVisits([], {}, 9).headline, 'No AI crawler names in this log');
});
test('every list address belongs to the company that runs the crawler', () => { for (const v of VISITORS) if (v.list) assert.match(new URL(v.list).hostname, /(^|\.)(openai|claude|perplexity|google|bing|apple|mistral|duckduckgo|commoncrawl)\.(com|ai|org)$/); });
test('the visits address refuses anything but crawler names with real addresses', async () => {
  const post = (body: unknown) => POST(new Request('http://localhost/api/visits', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
  for (const body of ['x', {}, { visitors: [] }, { visitors: [{ token: 'Chrome', address: '1.1.1.1' }] }, { visitors: [{ token: 'GPTBot', address: 'example.com' }] }, { visitors: [null] }]) assert.equal((await post(body)).status, 400);
});

test('the archive is asked one crawl at a time, politely, and remembered', async () => {
  forgetArchive(); const asked: string[] = []; let busy = 0;
  const get = async (url: string) => { assert.equal(++busy, 1, 'never two at once'); asked.push(url); await new Promise(r => setTimeout(r, 1)); busy--;
    if (url.endsWith('collinfo.json')) return { status: 200, text: JSON.stringify([1, 2, 3, 4].map(i => ({ id: `C${i}`, name: `Crawl ${i}`, 'cdx-api': `https://index.commoncrawl.org/C${i}-index` }))) };
    return url.includes('C1') ? { status: 200, text: '{"url":"https://a.example/","status":"200","timestamp":"20261104120000"}\n{"url":"https://a.example/b","status":"403","timestamp":"20261103120000"}\n{"url":"https://a.example/robots.txt","status":"200","timestamp":"20261102120000"}' } : { status: 404, text: '{"message": "No Captures found for: a.example/*"}' }; };
  const [r] = await Promise.all([archiveRecord('www.a.example', get, 0), archiveRecord('www.a.example', get, 0)]);
  assert.deepEqual([r!.crawls.length, r!.crawls[0].pages, r!.crawls[0].refused, r!.crawls[0].robots, r!.crawls[0].lastSeen, r!.unread], [3, 1, 1, 200, '2026-11-04', 0]); assert.equal(asked.length, 4); assert.match(asked[1], /url=a\.example%2F\*/);
  forgetArchive(); assert.equal(await archiveRecord('b.example', async () => ({ status: 503, text: '' }), 0), null); forgetArchive();
  assert.equal(readCrawl('x', 'x', 'junk\n{').pages, 0);
});
test('the best passage wins over a page that only mentions a word', () => {
  const o = 'https://farm.example', pages = [page(o, '/about', '', '<h1>About</h1><p>We care about the cost of living.</p>'), page(o, '/delivery', '<title>Delivery costs</title>', '<nav>delivery cost price</nav><h1>Delivery</h1><h2>Price</h2><p>Deliveries cost £4 within 20 miles.</p>')];
  const a = findAnswer(pages, 'How much does delivery cost?'); assert.deepEqual([a.passages[0].url, a.passages[0].heading, a.cover, a.passages[0].titleShares.length], [`${o}/delivery`, 'Price', 1, 2]);
  assert.equal(findAnswer(pages, 'xylophone lessons').passages.length, 0);
  assert.deepEqual(choosePages([`${o}/about`, `${o}/%E0%A4%A`, `${o}/help/deliveries`], 'delivery cost', 1), [`${o}/help/deliveries`]);
});
