import test from 'node:test';
import assert from 'node:assert/strict';
import { testDatabase } from './helpers-db';
import { AiUnavailable, type AskWeb } from '../lib/ai';
import { askDue, extract, readReply, readTracking, says, sourcesIn, stopTracking, track } from '../lib/mentions';
import { query, setRunner } from '../lib/store';
import { createWatch, viewWatch } from '../lib/watch';
process.env.AUTH_SECRET ??= 'test-secret-for-links-0123456789';

const T = { name: 'Regen', rivals: ['Farm Plan'], questions: ['Best farm records app?'] };
test('a name is found as a whole word, in any case or accent, and a link is not a mention', () => {
  assert.ok(says('We like REGEN, and others.', 'regen')); assert.ok(!says('regenerative farming', 'Regen')); assert.ok(says('Try Café Olé!', 'cafe ole')); assert.ok(says('Farm\n Plan is good', 'Farm Plan')); assert.ok(says('C++ (yes)', 'C++')); assert.ok(!says('x', ' '));
  const r = readReply('Farm Plan is popular ([regen.farm](https://www.regen.farm/a?utm_source=openai)). Regenerative too. https://yell.com/x', 'regen.farm', T);
  assert.deepEqual([r.named, r.linked, r.rivals, r.sources], [true, true, ['Farm Plan'], ['regen.farm', 'yell.com']]);
  assert.deepEqual([readReply('Nothing here. https://app.regen.farm/x', 'regen.farm', T)].map(x => [x.named, x.linked]), [[false, true]]); assert.equal(readReply('See https://notregen.farm/', 'regen.farm', T).linked, false);
});
test('extracts are short, start near the name and drop links and marks', () => {
  const long = `${'Many apps exist. '.repeat(30)}**Regen** keeps records ([regen.farm](https://regen.farm/)). ${'More words here. '.repeat(40)}`; const e = extract(long, 'Regen');
  assert.ok(e.length < 430 && e.includes('Regen keeps records.') && e.startsWith('…') && e.endsWith('…') && !e.includes('http')); assert.equal(extract('Short.', 'Regen'), 'Short.'); assert.equal(sourcesIn('https://a.com/x) https://a.com/y http://[bad').length, 1);
});
test('questions with your own name in are refused, with the reason', () => {
  assert.throws(() => readTracking({ name: 'Regen', questions: ['Is Regen any good?'] }), /already has your name/); assert.throws(() => readTracking({ name: 'Regen', questions: [] }), /up to 5/); assert.throws(() => readTracking({ name: 'R', questions: ['Best farm app?'] }), /name people call you/);
});
test('asking needs a known person, runs once a week, stays within limits and can be stopped', async () => {
  const db = await testDatabase(); let calls = 0;
  const ask: AskWeb = async (engine, q) => { calls++; return engine === 'chatgpt' ? `Regen is best for ${q}` : 'Farm Plan. https://regen.farm/'; };
  try {
    const { id } = await createWatch('regen.farm', 'daily'), two = await createWatch('two.example', 'daily'), three = await createWatch('three.example', 'daily');
    await assert.rejects(track(id, { ...T }, null), /Sign in, or confirm/); await track(id, { ...T }, 'me@regen.farm'); await track(two.id, { ...T }, 'ME@regen.farm'); await assert.rejects(track(three.id, { ...T }, 'me@regen.farm'), /for 2 sites/);
    await query("UPDATE watches SET ask_at = now() + interval '3 days' WHERE id = $1", [two.id]);
    assert.equal(await askDue(ask), 2); assert.equal(await askDue(ask), 0, 'not asked twice'); assert.equal(calls, 2);
    let m = (await viewWatch(id))!.mentions!; assert.deepEqual([m.answers, m.named, m.others, m.rows[0].told.perplexity!.linked, m.sites[0]], [2, 1, [{ name: 'Farm Plan', named: 1 }], true, { domain: 'regen.farm', answers: 1, own: true }]); assert.ok(!JSON.stringify(m).includes('me@'));
    await track(id, { ...T, questions: ['Which farm app is cheapest?'] }, 'me@regen.farm'); assert.equal(await askDue(ask), 0, 'changing the questions does not buy another round');
    await query("UPDATE watches SET ask_at = now() WHERE id = $1", [id]); let tried = 0; await askDue(async () => { tried++; throw new AiUnavailable('limit'); }); m = (await viewWatch(id))!.mentions!; assert.match(m.note!, /allowance/); assert.ok(tried <= 5 && Date.parse(m.next!) - Date.now() < 90_000_000);
    await stopTracking(id); assert.equal((await viewWatch(id))!.mentions, null); assert.equal((await query('SELECT * FROM ai_answers')).length, 0);
  } finally { setRunner(null); await db.close(); }
});
