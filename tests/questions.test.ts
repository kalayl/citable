import test from 'node:test';
import assert from 'node:assert/strict';
import { askSites, pagesFor, type ReadSite } from '../lib/questions';
import { gapsAsText } from '../lib/questions-report';

const page = (origin: string, path: string, title: string, body: string) => ({ url: origin + path, status: 200, html: `<html><head><title>${title}</title></head><body><main>${body}</main></body></html>` });
const ME = 'https://mine.example', RIVAL = 'https://rival.example';
const read: ReadSite = async base => ({ found: 9, pages: base === ME
  ? [page(ME, '/', 'Bikes', '<h1>Bikes</h1><p>We sell bikes for town and country riding.</p>'), page(ME, '/shipping', 'Shipping', '<h2>Shipping</h2><p>We ship in the UK for £4.</p>')]
  : base === RIVAL ? [page(RIVAL, '/', 'Rival', '<h1>Rival</h1><p>Hello there friend.</p>'), page(RIVAL, '/repairs', 'Repairs', '<h2>Electric bike repairs</h2><p>We repair every make of electric bike.</p>')] : [] });

test('questions are grouped by who covers them, and different words for one thing still meet', async () => {
  const r = await askSites({ you: 'mine.example', them: 'rival.example', questions: ['How much does delivery cost?', 'Do you mend electric bikes?', 'Do you insure tandems?', 'Do you insure tandems?'] }, read);
  assert.deepEqual(r.rows.map(x => [x.group, x.you.level, x.them!.level]), [['ahead', 'yes', 'no'], ['behind', 'no', 'yes'], ['nobody', 'no', 'no']]);
  assert.equal(r.headline, 'You cover 1 of 3 questions. rival.example covers 1.'); assert.equal(r.rows[0].you.url, `${ME}/shipping`);
  const text = gapsAsText(r); assert.match(text, /1\. Do you mend electric bikes\?/); assert.match(text, /rival\.example covers it at https:\/\/rival\.example\/repairs/); assert.ok(!text.includes('every make')); assert.ok(!text.includes('delivery'));
});
test('one site alone works, and trouble is explained', async () => {
  const r = await askSites({ you: 'mine.example', questions: ['Do you sell bikes?'] }, read); assert.equal(r.them, null); assert.equal(r.headline, 'Your site covers 1 of 1 question');
  for (const [input, say] of [[{ you: 'mine.example', questions: [] }, /at least one/], [{ you: 'mine.example', questions: ['What is it?'] }, /only common words/], [{ you: 'localhost', questions: ['bikes'] }, /public web address/], [{ you: 'mine.example', them: 'www.mine.example', questions: ['bikes'] }, /same site/], [{ you: 'mine.example', questions: Array.from({ length: 21 }, (_, i) => `bike ${i}`) }, /up to 20/], [{ you: 'none.example', questions: ['bikes'] }, /couldn't read any pages/]] as [Parameters<typeof askSites>[0], RegExp][]) await assert.rejects(askSites(input, read), say);
});
test('every question gets its own pages before any gets a second helping', () => {
  const found = [...Array.from({ length: 40 }, (_, i) => `${ME}/delivery/${i}`), `${ME}/returns`]; const got = pagesFor(found, ['delivery', 'returns policy'], 4);
  assert.equal(got.length, 4); assert.ok(got.includes(`${ME}/returns`));
});
