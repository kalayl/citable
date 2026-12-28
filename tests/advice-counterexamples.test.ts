import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { auditOgCards } from '../lib/auditors/og-cards';
import { auditJsonLd } from '../lib/auditors/json-ld';
import { auditContentGaps } from '../lib/auditors/content-gaps';
import { auditExtractability } from '../lib/auditors/extractability';
import { auditInternalLinks } from '../lib/auditors/internal-links';
import { auditCanonicals } from '../lib/auditors/canonicals';
import { auditAiVisibility } from '../lib/auditors/ai-visibility';
import { auditLlmsTxt } from '../lib/auditors/llms-txt';
import { auditLlmsFull } from '../lib/auditors/llms-full';
import { auditRobots } from '../lib/auditors/robots';
import { metadataValues, titleValues, organizationNodes, inferBrandIdentity } from '../lib/auditors/brand-identity';
import { pageEvidence, finalize, priorityFixes } from '../lib/auditors/util';
import { withFetchSignal, headCheck } from '../lib/http';
import { validateAuditResponse, CATEGORY_KEYS } from '../lib/audit-contract';
import type { CrawlContext, CategoryResult, Issue } from '../lib/types';
const context = (html: string, extra: Partial<CrawlContext> = {}): CrawlContext => ({ baseUrl: 'https://example.test', domain: 'example.test', homepage: { url: 'https://example.test/', status: 200, html }, samplePages: [], sitemapUrls: [], ...extra });
const read = (text: string, status = 200) => async () => ({ text, status, finalUrl: 'https://example.test/fixture' });
const offlineAi = (ctx: CrawlContext) => { const abort = new AbortController(); abort.abort(); return withFetchSignal(abort.signal, () => auditAiVisibility(ctx)); };
const og = '<title>Example</title><meta content=Example property=og:title><meta content=Summary name=og:description><meta property=og:image content="card.png">';
for (const status of [0,403,429,500,503,302]) test(`OG status ${status} is unknown without a dead-link prescription`, async () => {
  const result = await auditOgCards(context(og), async () => status);
  assert.equal(result.score, 100); assert.deepEqual(result.topFixes, []);
  assert.ok(result.issues.some(i => i.optional && i.evidence?.confidence === 'unknown'));
  assert.equal(result.statusSamples![0].status, status || null);
  assert.equal(result.statusSamples![0].outcome, status === 302 ? 'redirect' : 'unknown');
});
for (const status of [404,410,200]) test(`OG confirmed status ${status} retains bounded status evidence`, async () => {
  const result = await auditOgCards(context(og), async () => status);
  assert.equal(result.statusSamples![0].outcome, status === 200 ? 'ok' : 'missing');
  assert.equal(result.topFixes.length, status === 200 ? 0 : 1);
  const issue = result.issues.find(i => i.evidence?.scope === 'bounded-url-status')!;
  assert.equal(issue.evidence!.sources[0].status, status);
  assert.ok(issue.evidence!.sources[0].observedAt);
  assert.equal(issue.evidence!.sources[0].evaluatedTextSha256, undefined);
});
test('OG actual cancellation is unknown before DNS, with no fallback', async () => {
  const abort = new AbortController(); abort.abort();
  const result = await withFetchSignal(abort.signal, () => auditOgCards(context(og)));
  assert.equal(result.statusSamples![0].status, null); assert.equal(result.topFixes.length, 0);
});
for (const [image, expected] of [['card.png','https://final.test/docs/card.png'],['/card.png','https://final.test/card.png'],['//cdn.test/card.png','https://cdn.test/card.png']]) test(`OG resolves ${image} against final page URL`, async () => {
  const html = og.replace('card.png',image); const urls: string[] = [];
  const result = await auditOgCards(context(html,{homepage:{url:'https://final.test/docs/index',status:200,html}}),async url => { urls.push(url); return 200; });
  assert.deepEqual(urls,[expected]); assert.equal(result.statusSamples![0].url,expected);
});
test('intentional OG title divergence stays held, optional and penalty-free',async()=>{
  const result=await auditOgCards(context(og.replace('<title>Example</title>','<title>Long editorial documentation</title>')),async()=>200);
  assert.equal(result.score,100); assert.equal(result.topFixes.length,0);
  assert.ok(result.issues.some(i=>i.optional&&/held for review/.test(i.message)&&!i.fix));
});
for (const wrapper of ['<!-- BODY -->','<template>BODY</template>','<textarea>BODY</textarea>','<script>const example = `BODY`;</script>','<style>BODY</style>','<xmp>BODY</xmp>','<iframe>BODY</iframe>','<noembed>BODY</noembed>','<noframes>BODY</noframes>']) test(`shared metadata/title/schema/canonical inert exclusions: ${wrapper.split('>')[0]}`,async()=>{
  const body='<meta name=description content=Fake><meta property=og:site_name content=Fake><title>Fake</title><script type=application/ld+json>{"@type":"Organization","name":"Fake","url":"/"}</script><link rel=canonical href="/">';
  const html=wrapper.replace('BODY',wrapper.startsWith('<script>') ? body.replace('</script>', '<\\/script>') : body);
  assert.deepEqual(metadataValues(html,'name','description'),[]);assert.deepEqual(titleValues(html),[]);assert.deepEqual(organizationNodes(html),[]);assert.equal(inferBrandIdentity(context(html)).name,null);
  assert.ok((await auditJsonLd(context(html))).issues.some(i=>/No JSON-LD/.test(i.message)));
  assert.ok((await auditCanonicals(context(html))).issues.some(i=>/no canonical/.test(i.message)));
});
test('attribute order/unquoted metadata and schema are real parser observations',async()=>{
  const html='<meta content="Accurate summary" name=description><title>Example</title><script type=application/ld+json>{"@type":["Organization","WebSite"],"@graph":[{"@type":"Article"}]}</script><link href="/" rel="alternate canonical">';
  assert.equal((await auditContentGaps(context(html))).score,100);
  assert.ok(!(await auditContentGaps(context(html))).issues.some(i=>/no meta description|missing meta descriptions/.test(i.message)));
  assert.ok((await auditJsonLd(context(html))).issues.some(i=>/Organization type string observed/.test(i.message)));
  assert.ok((await auditCanonicals(context(html))).issues.some(i=>/match page/.test(i.message)));
});
test('valid typeless JSON-LD is not absence, invalid JSON remains critical',async()=>{
  const valid=await auditJsonLd(context('<script type=application/ld+json>{"@id":"/#id"}</script>'));
  assert.ok(!valid.issues.some(i=>/No JSON-LD/.test(i.message)));assert.equal(valid.topFixes.length,0);assert.equal(valid.score,100);
  const invalid=await auditJsonLd(context('<script type=application/ld+json>{bad}</script>'));
  assert.ok(invalid.issues.some(i=>i.severity==='critical'&&/invalid JSON/.test(i.message)));assert.equal(invalid.topFixes.length,1);
});
test('true missing title, metadata and JSON-LD remain observations with exact source hashes',async()=>{
  const ctx=context('<main>Status available</main>');
  for(const result of [await auditContentGaps(ctx),await auditJsonLd(ctx),await offlineAi(ctx)]) {
    const issues=result.issues.filter(i=>i.evidence?.sources.length);
    assert.ok(issues.length);for(const issue of issues) {
      assert.equal(issue.evidence!.sources[0].url,ctx.homepage!.url);
      assert.equal(issue.evidence!.sources[0].evaluatedTextSha256,createHash('sha256').update(ctx.homepage!.html).digest('hex'));
      assert.equal(issue.evidence!.sources[0].observedAt,undefined);
    }
  }
});
test('H1/nav/paragraph need are optional, footer is not an opening prescription, no paragraph is unknown',async()=>{
  for(const html of ['<main>Complete utility</main>','<main>Brief instruction</main><footer><p>'+Array(81).fill('legal').join(' ')+'</p></footer>']) {
    const result=await auditExtractability(context(html));assert.equal(result.score,100);assert.equal(result.topFixes.length,0);
    assert.ok(!result.issues.some(i=>/Opening paragraphs are concise|pages open/.test(i.message)));
    assert.ok(result.issues.some(i=>/First parser-observed paragraph|No eligible static paragraph/.test(i.message)&&i.optional));
    const links=await auditInternalLinks(context(html));assert.equal(links.score,100);assert.equal(links.topFixes.length,0);
  }
});
test('missing optional llms files and robots do not prescribe creation or training access',async()=>{
  for(const status of [404,410,200]) for(const audit of [auditLlmsTxt,auditLlmsFull,auditRobots]) {
    const result=await audit(context(''),read('',status));assert.equal(result.topFixes.length,0);assert.ok(result.issues.every(i=>i.optional));assert.equal(result.score,100);
    assert.doesNotMatch(JSON.stringify(result),/discover.*efficient|ingest.*one fetch|explicitly allows AI/);
  }
});
test('llms site counts/duplicates and full entity/example/repetition text do not establish corruption',async()=>{
  const result=await auditLlmsTxt(context(''),read(`# Example
Our website contains 100 pages.
[A](https://example.test/a)
[B](https://example.test/b)
[A again](https://example.test/a)`),async()=>200);
  assert.equal(result.score,100);assert.equal(result.topFixes.length,0);assert.ok(result.issues.some(i=>/count scope/.test(i.message)&&i.optional));
  for(const text of [`# Encoding reference
Use &#38; &#60; &#62; &#34; literally.`,`# CODE: CODE
Â£ â‚¬ â€™ â€œ Ã©`]) {
    const full=await auditLlmsFull(context(''),read(text));assert.equal(full.score,100);assert.equal(full.topFixes.length,0);assert.doesNotMatch(JSON.stringify(full),/Encoding artifacts detected|broken export template|Fix character encoding/);
  }
});
test('confirmed llms 404 and malformed HTML-file response remain actionable',async()=>{
  assert.equal((await auditLlmsTxt(context(''),read(`# Example
[A](https://example.test/a)`),async()=>404)).topFixes.length,1);
  assert.equal((await auditLlmsFull(context(''),read('<html>fallback</html>'))).topFixes.length,1);
});
for(const sameAs of ['https://identity.test/id',['https://identity.test/id','https://reference.test/x','https://other.test/y']]) test(`sameAs ${typeof sameAs} means declared identifiers, not verified social profiles`,async()=>{
  const html='<script type=application/ld+json>'+JSON.stringify({'@type':'Organization',name:'Example',url:'/',sameAs})+'</script>';
  const result=await offlineAi(context(html));assert.ok(result.issues.some(i=>/declared sameAs identifier/.test(i.message)));assert.doesNotMatch(JSON.stringify(result),/sameAs social profile|No sameAs/);
});
test('About patterns are bounded to final origin and pathname segment, not fetched content',async()=>{
  for(const url of ['https://external.test/about','https://final.test/aboutness','https://example.test/about','https://final.test/page?ref=/about']) {
    const result=await offlineAi(context('<title>Example</title>',{homepage:{url:'https://final.test/',status:200,html:'<title>Example</title>'},sitemapUrls:[url]}));
    assert.ok(!result.issues.some(i=>/pattern observed in sitemap/.test(i.message)));
  }
  const result=await offlineAi(context('',{homepage:{url:'https://final.test/',status:200,html:''},sitemapUrls:['https://final.test/about-us']}));
  assert.ok(result.issues.some(i=>/pattern observed in sitemap.*unverified/.test(i.message)));
});
for(const path of ['/docs','/Docs/','http://example.test/Docs','/Docs?x=1']) test(`canonical exact target distinguishes ${path}`,async()=>{
  const html=`<link rel=canonical href="${path}">`;const result=await auditCanonicals(context(html,{homepage:{url:'https://example.test/Docs',status:200,html}}));
  assert.ok(result.issues.some(i=>/different exact URL/.test(i.message)&&i.optional));assert.ok(!result.issues.some(i=>/match page/.test(i.message)));
});
for(const pattern of ['/*','/']) test(`robots ${pattern} cannot support nonblocking access beyond scope`,async()=>{
  const result=await auditRobots(context(''),read(`User-agent: GPTBot
Disallow: ${pattern}
Sitemap: https://example.test/sitemap.xml`));
  assert.ok(result.issues.some(i=>/root-blocking.*GPTBot/.test(i.message)&&i.optional));assert.equal(result.topFixes.length,0);assert.equal(result.score,100);
  assert.ok(!result.issues.some(i=>i.severity==='pass'&&/allowed|nonblocking|full-root/.test(i.message)));
});
test('priority uses severity and evidenced sample scope, not unrelated category score or optional ambiguity',()=>{
  const evidence=(urls:string[]):NonNullable<Issue['evidence']>=>({rule:'fixture',scope:'sampled-static-html',confidence:'observed',sources:urls.map(url=>({url}))});
  const defect:Issue={severity:'critical',message:'Invalid JSON',fix:'Fix JSON',evidence:evidence(['https://example.test/a'])};
  const optional:Issue={severity:'critical',message:'Unknown image',fix:'Unsupported',optional:true};
  const broad:Issue={severity:'critical',message:'Missing titles',fix:'Add titles',evidence:evidence(['https://example.test/a','https://example.test/b'])};
  const categories:CategoryResult[]=[finalize('OG','og-cards',0,[optional,{severity:'warning',message:'Missing metadata',fix:'Review metadata'}]),finalize('JSON','json-ld',90,[defect]),finalize('Titles','ai-visibility',100,[broad])];
  assert.deepEqual(priorityFixes(categories).map(i=>i.message),['Missing titles','Invalid JSON','Missing metadata']);
  assert.deepEqual(priorityFixes(categories.map(c=>({...c,score:100-c.score}))),priorityFixes(categories));
  const tied=finalize('Test','test',0,[{...defect,message:'First'},{...defect,message:'Second'}]);assert.deepEqual(tied.topFixes,['Fix JSON','Fix JSON']);assert.equal(tied.issues[0].message,'First');
});
test('static claim timestamps only appear with an actual matching existing receipt',()=>{
  const ctx=context('<title>Example</title>');const hash=createHash('sha256').update(ctx.homepage!.html).digest('hex');
  ctx.panel={version:'fixture',selection:'frozen-rerun',selected:[ctx.homepage!.url],excluded:[],receipts:[{requestedUrl:ctx.homepage!.url,finalUrl:ctx.homepage!.url,status:200,outcome:'ok',evaluatedTextSha256:hash}],startedAt:'2026-10-21T01:00:00Z',finishedAt:'2026-10-21T01:01:00Z',panelSha256:'fixture',limitations:[]};
  assert.equal(pageEvidence(ctx,'title-test',[ctx.homepage!]).sources[0].observedAt,ctx.panel.finishedAt);
  ctx.panel.receipts[0].evaluatedTextSha256='different';assert.equal(pageEvidence(ctx,'title-test',[ctx.homepage!]).sources[0].observedAt,undefined);
});

test('anchored robots wildcard does not establish unrestricted effective access',async()=>{const result=await auditRobots(context(''),read('User-agent: GPTBot\nDisallow: /*$'));assert.ok(result.issues.some(i=>i.optional&&/effective path policy.*unverified/.test(i.message)));assert.equal(result.topFixes.length,0);});

test('all 11 actual injected categories retain additive public API evidence shape',async()=>{
  const ctx=context(og+'<meta name=description content=Summary>');
  const categories=await Promise.all([auditLlmsTxt(ctx,read('',404)),auditLlmsFull(ctx,read('',404)),auditJsonLd(ctx),auditRobots(ctx,read('',404)),auditExtractability(ctx),auditCanonicals(ctx),auditOgCards(ctx,async()=>404),auditInternalLinks(ctx),offlineAi(ctx),auditContentGaps(ctx)]);
  // Sitemap is a shape fixture only; its unchanged pinned status behavior is covered in provenance tests.
  categories.push(finalize('Sitemap','sitemap',100,[]));
  assert.deepEqual([...categories.map(c=>c.key)].sort(),[...CATEGORY_KEYS].sort());
  const result={domain:ctx.domain,url:ctx.baseUrl,overallScore:50,categories,topFixes:priorityFixes(categories),crawledAt:new Date().toISOString(),pagesCrawled:1};
  assert.equal(validateAuditResponse(result),result);assert.ok(result.categories.some(c=>c.issues.some(i=>i.evidence)));
});
for(const status of [405,501]) test(`HEAD ${status} uses pinned GET fallback only`,async()=>{
  const calls:string[]=[];const result=await headCheck('https://example.test/card',100,async(_url,_timeout,method)=>{calls.push(method??'GET');return {status:calls.length===1?status:200,text:'',finalUrl:'https://example.test/card'};});
  assert.equal(result,200);assert.deepEqual(calls,['HEAD','GET']);
});

test('llms entries use redirected base, exact query and slash destinations',async()=>{
  const urls:string[]=[];const text='# Manual\n[Chapter](chapter?ref=John3:16)\n- [CDN](//cdn.test/manual?x=1)\n[Root](/manual/?x=1)\n[Angle](<../verse?ref=John3:16>)\n[Paren](chapter_(one))';
  const result=await auditLlmsTxt(context(''),async()=>({text,status:200,finalUrl:'https://final.test/docs/llms.txt?old=1'}),async url=>{urls.push(url);return 200;});
  assert.deepEqual(urls,['https://final.test/docs/chapter?ref=John3:16','https://cdn.test/manual?x=1','https://final.test/manual/?x=1','https://final.test/verse?ref=John3:16','https://final.test/docs/chapter_(one)']);assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);
});
test('llms prose, fenced/indented examples, images and unsupported schemes are not entries',async()=>{
  const text='# Reference\nVisit https://example.test/retired\nUse [retired](https://example.test/retired) as an example.\n```sh\n[Retired](https://example.test/retired)\n```\n~~~markdown\n[Retired](https://example.test/retired)\n~~~\n    [Retired](https://example.test/retired)\n`[Retired](https://example.test/retired)`\n![Image](https://example.test/retired)\n[Email](mailto:a@example.test)\n[Script](javascript:alert(1))\n[File](file:///retired)';
  const urls:string[]=[];const result=await auditLlmsTxt(context(''),read(text),async url=>{urls.push(url);return 410;});assert.deepEqual(urls,[]);assert.deepEqual(result.topFixes,[]);assert.equal(result.score,100);
});
for(const audit of [auditLlmsTxt,auditLlmsFull]) test(`${audit.name} HTML examples are not leading documents`,async()=>{
  for(const text of ['# HTML Reference\n```html\n<html lang="en"><body>Example</body></html>\n```','HTML syntax: <html lang="en">','~~~html\n<html>Example</html>\n~~~']) {const result=await audit(context(''),read(text));assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);}
  const result=await audit(context(''),read('\ufeff \n<!-- fallback -->\n<!DOCTYPE html>\n<html lang=en><body>Not found</body></html>'));assert.equal(result.score,10);assert.ok(result.issues.some(i=>i.severity==='critical'));
});
for(const status of [404,410,0,403,429,500,200]) test(`llms actual-entry ${status} carries bounded check evidence`,async()=>{
  const start=Date.now();const result=await auditLlmsTxt(context(''),read('# Manual\n[Page](/page/?ref=John3:16)'),async()=>status);const issue=result.issues.find(i=>i.evidence?.rule==='llms-txt-entry-status')!;
  assert.ok(issue);assert.equal(issue.evidence!.scope,'bounded-url-status');const source=issue.evidence!.sources[0];assert.equal(source.url,'https://example.test/page/?ref=John3:16');assert.equal(source.status,status||null);assert.equal(source.evaluatedTextSha256,undefined);assert.ok(Date.parse(source.observedAt!)>=start&&Date.parse(source.observedAt!)<=Date.now());assert.equal(issue.evidence!.confidence,[404,410,200].includes(status)?'observed':'unknown');assert.equal(result.topFixes.length,[404,410].includes(status)?1:0);
});
test('llms checks at most eight unique exact entries',async()=>{
  const urls:string[]=[];const result=await auditLlmsTxt(context(''),read('# Manual\n'+Array.from({length:12},(_,i)=>`[Page ${i}](/page/${i})`).join('\n')),async url=>{urls.push(url);return 404;});assert.equal(urls.length,8);assert.equal(result.issues.find(i=>i.evidence)?.evidence?.sources.length,8);
});
for(const url of ['https://example.test/verse?ref=John3:16','https://example.test/page?utm_source=manual&fbclid=selector']) test(`canonical parameter names are optional and penalty-free: ${url}`,async()=>{
  const html=`<link rel=canonical href="${url}">`;const result=await auditCanonicals(context(html,{homepage:{url,status:200,html}}));assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);assert.ok(result.issues.some(i=>i.optional&&/parameter-name/.test(i.message)));assert.doesNotMatch(JSON.stringify(result),/Strip tracking|fragment indexing|contain tracking parameters/);
});
for(const [html,rule] of [['<title>Manual</title>','canonical-absent'],['<link rel=canonical>','canonical-href-missing'],['<link rel=canonical href="   ">','canonical-href-missing'],['<link rel=canonical href="http://[">','canonical-href-unparseable']]) test(`canonical distinguishes ${rule}: ${html}`,async()=>{
  const result=await auditCanonicals(context(html));const issue=result.issues.find(i=>i.evidence?.rule===rule)!;assert.ok(issue);assert.equal(issue.evidence!.confidence,'observed');assert.equal(issue.evidence!.sources[0].evaluatedTextSha256,createHash('sha256').update(html).digest('hex'));if(rule!=='canonical-absent')assert.ok(!result.issues.some(i=>i.evidence?.rule==='canonical-absent'||/have no canonical tag/.test(i.message)));if(rule==='canonical-href-unparseable')assert.ok(issue.message.includes('http://['));assert.ok(!result.issues.some(i=>/Canonical URLs match|All .*have canonical tags/.test(i.message)));
});
test('canonical mixed samples attach only affected pages to each distinct rule',async()=>{
  const ctx=context('<title>Absent</title>',{samplePages:[{url:'https://example.test/empty',status:200,html:'<link rel=canonical href="">'},{url:'https://example.test/invalid',status:200,html:'<link rel=canonical href="http://[">'},{url:'https://example.test/valid',status:200,html:'<link rel=canonical href="/valid">'}]});const result=await auditCanonicals(ctx);for(const [rule,url] of [['canonical-absent','https://example.test/'],['canonical-href-missing','https://example.test/empty'],['canonical-href-unparseable','https://example.test/invalid']])assert.deepEqual(result.issues.find(i=>i.evidence?.rule===rule)?.evidence?.sources.map(s=>s.url),[url]);
});
const reviewRead=(text:string)=>async()=>({text,status:200,finalUrl:'https://review.test/llms.txt'});
const reviewCtx=()=>context('');
for(const audit of [auditLlmsTxt,auditLlmsFull])for(const indent of ['    ','\t'])test(`${audit.name} must not prescribe replacement of leading indented HTML syntax example: ${JSON.stringify(indent)}`,async()=>{const result=await audit(reviewCtx(),reviewRead(indent+'<html><body>Example</body></html>\n\n# HTML syntax reference'));assert.deepEqual(result.topFixes,[]);assert.ok(!result.issues.some(i=>i.severity==='critical'));});
for(const [name,text]of [['list-contained-fence','# Syntax reference\n- ```markdown\n  [Retired endpoint](/retired)\n  ```'],['HTML-comment','# Guide\n<!--\n[Retired endpoint](/retired)\n-->']])test(`must not HEAD-check ${name} literal or hidden link as actual entry`,async()=>{const checked:string[]=[];const result=await auditLlmsTxt(reviewCtx(),reviewRead(text),async url=>{checked.push(url);return 410;});assert.deepEqual(checked,[]);assert.deepEqual(result.topFixes,[]);});
for(const status of [404,410])test(`actual entry ${status} remains actionable with exact URL/status evidence`,async()=>{const result=await auditLlmsTxt(reviewCtx(),reviewRead('# Guide\n[Guide](/guide?x=1)'),async()=>status);assert.equal(result.topFixes.length,1);const issue=result.issues.find(i=>i.evidence?.rule==='llms-txt-entry-status')!;assert.equal(issue.severity,'critical');assert.equal(issue.evidence!.sources[0].url,'https://review.test/guide?x=1');assert.equal(issue.evidence!.sources[0].status,status);assert.equal(issue.evidence!.sources[0].evaluatedTextSha256,undefined);});
