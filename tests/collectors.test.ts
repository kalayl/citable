import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseObservation, requestMetadata, BrightDataCollector } from '../lib/collectors/brightdata';
import { type CollectionInput, CollectorError, retryAfter } from '../lib/collectors/types';
const input: CollectionInput = { surface: 'chatgpt_search', prompt: 'Which tools?', promptVersion: 'v1', repeat: 1, locale: { country: 'gb', promptLanguage: 'en', device: 'desktop' }, requestedAt: '2026-10-20T00:00:00Z' };
test('search requested is not search observed; zero sources are not censored', () => {
 const request = requestMetadata(input); assert.match(JSON.stringify(request), /"require_sources":false/); assert.ok(!JSON.stringify(request).includes('language'));
 const o = parseObservation(JSON.stringify({answer_text:'Hello',web_search_triggered:false,country:'gb'}),input,'s_test',request);
 assert.equal(o.status,'search_not_triggered'); assert.equal(o.observed.interfaceLanguage,null); assert.equal(o.observed.answerLanguage,null); assert.equal(o.provenance.rawSha256.length,64);
});
test('inline and supporting links remain separate; HTML stays inert; unsafe URLs excluded', () => {
 const raw = JSON.stringify({answer_text:'Hello',answer_html:'<html lang="en-GB"><script>bad()</script>',web_search_triggered:true,citations:[{url:'https://source.test'}],links_attached:[{url:'https://source.test'},{url:'javascript:bad()'}]});
 const o = parseObservation(raw,input,null,{}); assert.equal(o.citations[0].relation,'inline'); assert.equal(o.citations[1].relation,'attached'); assert.equal(o.observed.interfaceLanguage,'en-GB'); assert.equal(o.raw,raw); assert.equal(o.status,'partial');
});
test('Google overview nested paragraphs resolve explicit indexes, not array offsets', () => {
 const i = {...input,surface:'google_ai_overview' as const}; const request = requestMetadata(i,'serp'); assert.match(JSON.stringify(request), /search\?q=/); assert.ok(!JSON.stringify(request).includes('parsed_light'));
 const o = parseObservation(JSON.stringify({ai_overview:{texts:[{type:'list',list:[{snippet:'Hello',reference_indexes:[7]}]}],references:[{index:7,href:'https://source.test',title:'Source'}]}}),i,null,request);
 assert.equal(o.status,'ok'); assert.equal(o.citations[0].paragraph,0); assert.equal(o.citations[0].relation,'inline');
 assert.equal(parseObservation('{"organic":[]}',i,null,request).status,'no_overview'); assert.equal(parseObservation('{}',i,null,request).status,'partial');
});
test('Perplexity published sources are supporting, not fabricated inline citations', () => {const o = parseObservation('{"answer_text":"Hello","sources":[{"url":"https://source.test"}]}',{...input,surface:'perplexity_search'},'s_test',{}); assert.equal(o.citations[0].relation,'supporting'); assert.equal(o.observed.search,null);});
test('malformed and oversize evidence rejected; locale mismatch excluded', () => { assert.throws(()=>parseObservation('x',input,null,{})); assert.throws(()=>parseObservation('x'.repeat(1_000_001),input,null,{})); assert.equal(parseObservation('{"answer_text":"Hi","web_search_triggered":true,"country":"us"}',input,null,{}).status,'partial'); });
test('async submit once, bounded 202 continuation, no paid retry after timeout', async () => {
 let calls=0; const adapter=new BrightDataCollector('fixture',undefined,async()=>{calls++;return Response.json({snapshot_id:'s_test'});}); assert.equal((await adapter.submit(input)).kind,'snapshot'); assert.equal(calls,1);
 const pending=new BrightDataCollector('fixture',undefined,async()=>new Response('',{status:202,headers:{'retry-after':'99999'}})); assert.deepEqual(await pending.poll(input,'s_test',{}),{kind:'pending',retryAfter:3600});
 const bad=new BrightDataCollector('fixture',undefined,async()=>{throw new Error('timeout');}); await assert.rejects(bad.submit(input),(e:unknown)=>e instanceof CollectorError && e.uncertain); assert.equal(retryAfter('invalid'),60);
});
