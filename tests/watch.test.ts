process.env.AUTH_SECRET ||= 'test-secret-not-real-000000';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { testDatabase } from './helpers-db';
import { report, page } from './e2e/fixtures';
import { changes, snapshot } from '../lib/watch-changes';
import { idOf, makeToken, newId, readToken } from '../lib/watch-token';
import { checkSoon, confirmEmail, createWatch, deleteWatch, removeEmail, runDue, sendAlerts, setEmail, setFrequency, viewWatch, type Tools } from '../lib/watch';
import type { Mail } from '../lib/email';
import { AuditFailure } from '../lib/audit-failure';
import { setRunner, query } from '../lib/store';
import { GET as run } from '../app/api/watch/run/route';
import { GET, DELETE } from '../app/api/watch/route';
import { POST as confirmRoute } from '../app/api/watch/confirm/route';
import { GET as stopLink, POST as stopClick } from '../app/api/watch/stop/route';

const o = 'https://shop.example', good = report('shop.example', [page(o, '/'), page(o, '/jam')]);
const blocked = report('shop.example', [page(o, '/'), page(o, '/jam')], 'User-agent: OAI-SearchBot\nUser-agent: PerplexityBot\nDisallow: /');
let db: PGlite; const mail: Mail[] = [];
let site = good; let gone: string[] = []; let audits = 0;
const tools: Tools = { audit: async () => { audits++; return site; }, missing: async url => gone.includes(url), send: async m => { mail.push(m); return 'sent'; } };
const due = (id: string) => query("UPDATE watches SET next_run_at = now() - interval '1 second' WHERE id = $1", [id]);
before(async () => { db = await testDatabase(); });
after(async () => { setRunner(null); await db.close(); });

test('changes are told in plain words, and only real trouble is urgent', () => {
  const a = snapshot(good), b = snapshot(blocked, a);
  assert.deepEqual(changes(a, a), []);
  assert.deepEqual(changes(a, b).map(c => [c.kind, c.text, c.urgent]), [['worse', 'robots.txt now turns away ChatGPT search and Perplexity', true]]);
  const c = snapshot(good, b); assert.deepEqual(changes(b, c).map(x => [x.kind, x.urgent]), [['better', false]]); assert.deepEqual(c.resolved, ['search-crawlers-blocked']);
  assert.deepEqual(changes(a, a, [`${o}/jam`]).map(x => [x.text, x.urgent, x.pages]), [['One page has gone', true, [`${o}/jam`]]]);
  const twins = snapshot(report('shop.example', [page(o, '/', '<title>T</title>'), page(o, '/jam', '<title>T</title>')]), a);
  assert.equal(changes(a, twins)[0].urgent, false, 'a shared title is worth listing, not an email');
  const undone = changes({ ...a, resolved: ['title-repeated'] }, twins)[0]; assert.equal(undone.urgent, true); assert.match(undone.text, /^This is back:/);
});
test('a server test skipped because robots.txt now blocks is not called good news', () => {
  const a = { ...snapshot(good), blocked: ['server:PerplexityBot'] }, b = { ...snapshot(good), blocked: ['PerplexityBot'] };
  assert.deepEqual(changes(a, b).map(c => c.kind), ['worse']);
});
test('private links are signed for one use and cannot be altered', () => {
  const id = newId(), token = makeToken(id, 'open');
  assert.equal(readToken(token, 'open'), id); assert.equal(idOf(token), id);
  for (const bad of [makeToken(id, 'stop'), makeToken(id, 'confirm:a@b.example'), token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'), `${newId()}.${token.split('.')[1]}`, '', null, 'x'.repeat(5000)]) assert.equal(readToken(bad, 'open'), null);
});
test('a watched site is checked, compared, emailed about once and can be left', async () => {
  const { id, domain } = await createWatch('https://Shop.example/path', 'daily'); assert.equal(domain, 'shop.example');
  await runDue(tools); let v = (await viewWatch(id))!; assert.equal(v.status, 'good'); assert.equal(v.events.length, 0); assert.equal(v.checks.length, 1);
  assert.ok(Date.parse(v.nextRun) - Date.now() > 23 * 3600_000);
  assert.equal((await runDue(tools)).checked, 0, 'nothing is due twice');

  assert.equal(await setEmail(id, ' Me@Shop.example ', tools.send), 'sent'); assert.equal(mail.length, 1); assert.match(mail[0].text, /watch\?confirm#/); assert.match(mail[0].text, /Poppelmann/);
  site = blocked; await due(id); audits = 0; await runDue(tools); assert.equal(audits, 2, 'bad news is checked twice'); assert.equal(mail.length, 1, 'nothing is sent before the address is confirmed');
  site = good; await due(id); await runDue(tools);
  assert.equal(await confirmEmail(id, 'someone@else.example'), false); assert.equal(await confirmEmail(id, 'me@shop.example'), true);
  site = blocked; await due(id); await runDue(tools); assert.equal(mail.length, 2); assert.equal(mail[1].subject, 'shop.example: robots.txt now turns away ChatGPT search and Perplexity'); assert.match(mail[1].stopUrl!, /\/api\/watch\/stop\?t=/);
  await sendAlerts(tools.send); await due(id); await runDue(tools); assert.equal(mail.length, 2, 'the same news is sent once');
  v = (await viewWatch(id))!; assert.equal(v.events[0].emailed, true); assert.equal(v.headline, blocked.verdict.headline);

  await setFrequency(id, 'weekly'); await removeEmail(id); v = (await viewWatch(id))!; assert.deepEqual([v.frequency, v.email, v.emailConfirmed], ['weekly', null, false]);
  assert.equal(await checkSoon(id), false, 'a check just ran');
  await deleteWatch(id); assert.equal(await viewWatch(id), null); assert.equal((await query('SELECT count(*)::int AS n FROM watch_events'))[0].n, 0);
});
test('a fault seen once and gone on the second look is not reported', async () => {
  const { id } = await createWatch('shop.example', 'daily'); site = good; await runDue(tools); await due(id);
  let n = 0; await runDue({ ...tools, audit: async () => ++n === 1 ? blocked : good });
  const v = (await viewWatch(id))!; assert.equal(n, 2); assert.deepEqual([v.events.length, v.status], [0, 'good']); await deleteWatch(id);
});
test('one failed check is retried in an hour, and two in a row are news', async () => {
  const { id } = await createWatch('shop.example', 'weekly'); await runDue(tools); const down: Tools = { ...tools, audit: async () => { throw new AuditFailure({ kind: 'timeout', upstreamStatus: null, stage: 'request' }); } };
  await due(id); await runDue(down); let v = (await viewWatch(id))!; assert.equal(v.events.length, 0); assert.ok(Date.parse(v.nextRun) - Date.now() < 3_700_000); assert.ok(v.problem);
  await due(id); await runDue(down); await due(id); await runDue(down); v = (await viewWatch(id))!; assert.equal(v.events.length, 1); assert.match(v.events[0].changes[0].text, /twice in a row/);
  await due(id); await runDue(tools); v = (await viewWatch(id))!; assert.equal(v.events[0].changes[0].text, 'We can read the site again'); assert.equal(v.problem, null); await deleteWatch(id);
});
test('an email that fails is tried again, but not for ever, and a broken account is not hidden', async () => {
  const { id } = await createWatch('shop.example', 'daily'); await runDue(tools); await setEmail(id, 'a@b.example', tools.send); await confirmEmail(id, 'a@b.example');
  site = blocked; await due(id); let tries = 0; const failing: Tools = { ...tools, send: async () => { tries++; return 'failed'; } };
  await runDue(failing); for (let i = 0; i < 8; i++) await sendAlerts(failing.send); assert.equal(tries, 5); assert.equal((await viewWatch(id))!.events[0].emailed, false);
  assert.equal(await setEmail(id, 'new@b.example', async () => 'off'), 'off'); assert.equal((await viewWatch(id))!.email, 'a@b.example'); site = good; await deleteWatch(id);
});
test('nobody can be flooded with confirmation emails', async () => {
  const { id } = await createWatch('shop.example', 'daily'); let n = 0;
  await assert.rejects(async () => { for (let i = 0; i < 6; i++) { await setEmail(id, 'flood@b.example', async () => { n++; return 'sent'; }); } }, /three emails today/); assert.equal(n, 3);
  for (const bad of ['x', 'a@b', 'a b@c.example', '<a@b.example>', 'a@b.example,c@d.example']) await assert.rejects(setEmail(id, bad, tools.send), /look like an email/); await deleteWatch(id);
});
test('the web addresses need the right link, and email links do only their own job', async () => {
  const { id } = await createWatch('shop.example', 'daily'), ask = (token: string, path = '') => new Request(`https://llmscore.io/api/watch${path}`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal((await GET(ask(makeToken(id, 'stop')))).status, 401); assert.equal((await GET(ask(makeToken(id, 'open')))).status, 200);
  await setEmail(id, 'a@b.example', tools.send); const confirm = makeToken(id, 'confirm:a@b.example');
  assert.equal((await GET(ask(confirm))).status, 401, 'a confirmation link cannot read the page');
  const post = (token: string) => confirmRoute(new Request('https://llmscore.io/api/watch/confirm', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '203.0.114.7' } }));
  assert.equal((await post(makeToken(id, 'confirm:x@b.example'))).status, 401); assert.equal((await (await post(confirm)).json()).token, makeToken(id, 'open'));
  const stop = `https://llmscore.io/api/watch/stop?t=${makeToken(id, 'stop')}`, seen = await stopLink(new Request(stop));
  assert.equal(seen.status, 302); assert.equal((await viewWatch(id))!.emailConfirmed, true, 'opening the link changes nothing by itself');
  assert.equal((await stopClick(new Request(stop, { method: 'POST' }))).status, 200); assert.equal((await viewWatch(id))!.email, null); assert.equal((await post(confirm)).status, 404);
  assert.equal((await DELETE(ask(makeToken(id, 'open')))).status, 200); assert.equal((await GET(ask(makeToken(id, 'open')))).status, 404);
});
test('anyone may call the schedule, because it only does due work', async () => { assert.deepEqual(await (await run()).json(), { checked: 0, sent: 0, asked: 0 }); });
