import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { testDatabase } from './helpers-db';
import { query, setRunner } from '../lib/store';
import { receive, readSent, type Check } from '../lib/visit-tracking';
import { cronLine, workerCode } from '../lib/visit-setup';
import { createWatch, deleteWatch, viewWatch } from '../lib/watch';
import { makeToken } from '../lib/watch-token';
import { POST } from '../app/api/visits/in/route';
process.env.AUTH_SECRET ??= 'test-secret-for-links-0123456789';

const BOT = 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)';
const drain = (o: { host?: string; ip?: string; status?: number; ua?: string; id?: string; path?: string } = {}) => ({ id: Math.random().toString(), source: 'static', host: 'shop-abc.vercel.app', timestamp: Date.now(), requestId: o.id ?? Math.random().toString(), statusCode: o.status ?? 200, path: '/fn', message: 'x',
  proxy: { timestamp: Date.now(), method: 'GET', host: o.host ?? 'shop.example', path: (o.path ?? '/a') + '?q=1', userAgent: [o.ua ?? BOT], statusCode: o.status ?? 200, clientIp: o.ip ?? '20.42.10.1' } });
const listed: Check = async items => Object.fromEntries(items.map(i => [`${i.token} ${i.address}`, i.address.startsWith('20.') ? 'listed' : 'unlisted']));

test('Vercel, Cloudflare and plain log lines all read, once each, for this site only', () => {
  const same = drain({ id: 'r1' });
  const list = readSent(JSON.stringify([same, { ...same, id: 'other', source: 'lambda' }, drain({ host: 'www.shop.example' }), drain({ host: 'shop-git-x.vercel.app' }), drain({ ua: 'Mozilla/5.0 Chrome' }), { source: 'build', message: 'OAI-SearchBot' }]), 'shop.example');
  assert.equal(list.length, 2); assert.deepEqual([list[0].token, list[0].status, list[0].path, list[0].addresses], ['OAI-SearchBot', 200, '/a', ['20.42.10.1']]);
  assert.equal(readSent([drain(), drain()].map(x => JSON.stringify(x)).join('\n'), 'shop.example').length, 2);
  const [worker] = readSent(JSON.stringify({ userAgent: BOT, host: 'shop.example', path: '/b', status: 403, ip: '20.1.1.1', at: '2026-12-20T10:00:00.000Z' }), 'shop.example'); assert.deepEqual([worker.status, worker.path, worker.at], [403, '/b', '2026-12-20T10:00:00.000Z']);
  assert.equal(readSent(`20.1.1.1 - - [28/Dec/2026:10:00:00 +0000] "GET /c HTTP/1.1" 200 12 "-" "${BOT}"\n1.2.3.4 - - [x] "GET / HTTP/1.1" 200 1 "-" "Chrome"`, 'shop.example').length, 1);
});
test('visits add up by day, addresses are never stored, and real refusals raise one alert', async () => {
  const db = await testDatabase();
  try {
    const { id } = await createWatch('shop.example', 'daily');
    assert.equal((await viewWatch(id))!.visits.lastHeard, null);
    assert.equal(await receive(id, JSON.stringify([drain({ ua: 'Chrome' })]), listed), 0); assert.ok((await viewWatch(id))!.visits.lastHeard);
    await receive(id, JSON.stringify([drain(), drain({ ip: '9.9.9.9' }), drain({ status: 403, path: '/x' })]), listed);
    await receive(id, JSON.stringify([drain({ status: 403, path: '/x' }), drain({ status: 403, path: '/y' })]), listed);
    await receive(id, JSON.stringify([drain({ status: 403, path: '/y' })]), listed);
    const view = (await viewWatch(id))!, v = view.visits.visitors[0]; assert.deepEqual([v.token, v.real, v.refused, v.otherName, v.refusedPages], ['OAI-SearchBot', 5, 4, 1, ['/x', '/y']]);
    assert.deepEqual([view.visits.days.length, view.visits.days.at(-1)!.real], [30, 5]);
    assert.equal(view.events.length, 1); assert.equal(view.events[0].urgent, true); assert.match(view.events[0].changes[0].text, /refused the real ChatGPT search/);
    assert.ok(!JSON.stringify([await query('SELECT * FROM ai_visits'), await query('SELECT * FROM watch_events')]).includes('20.42'));
    const post = (key: string, body: any) => POST(new Request(`https://llmscore.io/api/visits/in?key=${key}`, { method: 'POST', body }));
    assert.equal((await post(makeToken(id, 'open'), 'x')).status, 401, 'the private link must not double as the visits key'); assert.equal((await post(makeToken(id, 'visits'), gzipSync('nothing here'))).status, 200);
    await deleteWatch(id); assert.equal((await query('SELECT * FROM ai_visits')).length, 0); assert.equal(await receive(id, JSON.stringify([drain()]), listed), null);
  } finally { setRunner(null); await db.close(); }
});
test('the pieces to copy work as they are', () => {
  const a = 'https://llmscore.io/api/visits/in?key=abc.def'; assert.doesNotThrow(() => new Function(workerCode(a).replace('export default', 'return'))); assert.ok(cronLine(a).includes(`'${a}'`) && !cronLine(a).includes('%'));
});
