import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHECK_DOCUMENTATION} from '../lib/check-documentation';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {CheckDocumentation} from '../app/checks/shared';
test('all eleven public articles render bounded instructions, calculations and sources without universal good/bad panels',()=>{
 assert.equal(CHECK_DOCUMENTATION.length,11);
 for(const doc of CHECK_DOCUMENTATION){
  const html=renderToStaticMarkup(createElement(CheckDocumentation,{slug:doc.slug}));
  for(const text of ['Context and prerequisites','How to review the observation','Illustrative example','experimental legacy calculation','Sources','Not applicable','Observed pass']) assert.ok(html.includes(text),doc.slug+' '+text);
  assert.equal((html.match(/<h1 /g)||[]).length,1);
  assert.ok(!html.includes('tone="good"')&&!html.includes('tone="bad"'));
  for(const s of doc.sources)assert.ok(html.includes(s.url));
 }
 const robots=CHECK_DOCUMENTATION.find(d=>d.slug==='robots')!;
 assert.ok(robots.sources.some(s=>s.url==='https://developers.openai.com/api/docs/bots'));
 assert.match(robots.review,/GPTBot as a training crawler and OAI-SearchBot as a search crawler/);
 assert.match(CHECK_DOCUMENTATION.find(d=>d.slug==='ai-visibility')!.calculation,/75\/100/);
});
test('numeric public surfaces disclose legacy calculations without aggregate risk/color labels',()=>{
 for(const file of ['components/AuditWidget.tsx','components/ReportView.tsx','components/Verdict.tsx','app/compare/page.tsx','app/page.tsx'])assert.ok(!/overallScore|\/100|\.score\b/.test(readFileSync(file,'utf8')),file+' shows a plain verdict, never a score');
 for(const file of ['app/shared/[token]/page.tsx','app/schedules/page.tsx']){
  const source=readFileSync(file,'utf8');assert.ok(source.includes('LegacyScoreNote'),file);
  assert.ok(!/return ["'](?:Strong|Critical|at risk)["']|score >= (?:60|80)/.test(source),file);
 }
 const share=readFileSync('app/api/share/route.ts','utf8');
 assert.ok(share.includes('outcomeCounts'));assert.ok(!share.includes('scope:')&&!share.includes('receiptIds:'));
});
