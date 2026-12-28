import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {markdownLinkEntries} from '../lib/auditors/util';
import {auditLlmsTxt} from '../lib/auditors/llms-txt';
import {buildContext} from '../lib/audit';
const origin='https://regeno.farm';
test('Regeno blockquote introduction cannot suppress valid independent index entries',async()=>{
 const text=readFileSync('tests/fixtures/regeno-llms.txt','utf8');
 // 23 visible links, but the comma-separated contact prose is intentionally
 // outside the conservative standalone/colon-summary subset.
 assert.equal(markdownLinkEntries(text,origin+'/llms.txt').length,22);
 const urls:string[]=[];const result=await auditLlmsTxt({baseUrl:origin,domain:'regeno.farm',homepage:null,samplePages:[],sitemapUrls:[]},async()=>({status:200,text,finalUrl:origin+'/llms.txt'}),async url=>{urls.push(url);return 200;});
 assert.equal(urls.length,8);assert.equal(urls[0],origin+'/farm');assert.equal(urls[7],origin+'/farm-data');assert.ok(!result.issues.some(i=>i.message.includes('contains no HTTP')));
});
test('quoted links and quoted fences are not top-level entries',()=>{
 const text='# Manual\n> [Quoted](/quoted)\n> ```md\n> [Literal](/literal)\n> ```\n\n- [Real](/real): description';
 assert.deepEqual(markdownLinkEntries(text,origin+'/llms.txt'),[origin+'/real']);
});
for (const [name,text] of [
 ['lazy paragraph','> paragraph\n[Quoted lazy continuation](/retired)\n\n- [Independent](/real)'],
 ['nested quote','> > nested paragraph\n[Quoted lazy continuation](/retired)\n\n- [Independent](/real)'],
 ['three-space quote','   > paragraph\n[Quoted lazy continuation](/retired)\n\n- [Independent](/real)'],
 ['quoted fence','> ```md\n> [Literal](/retired)\n> ```\n\n- [Independent](/real)'],
 ['heading interruption','> paragraph\n[Quoted lazy continuation](/retired)\n## Index\n[Independent](/real)'],
 ['bullet interruption','> paragraph\n[Quoted lazy continuation](/retired)\n- [Independent](/real)'],
 ['ordered interruption','> paragraph\n[Quoted lazy continuation](/retired)\n1. [Independent](/real)'],
] as const) test(`actual auditor excludes ${name} and checks independent entry only`,async()=>{
 const checked:string[]=[];const result=await auditLlmsTxt({baseUrl:origin,domain:'regeno.farm',homepage:null,samplePages:[],sitemapUrls:[]},async()=>({status:200,text,finalUrl:origin+'/llms.txt'}),async url=>{checked.push(url);return url.endsWith('/retired')?410:200;});
 assert.deepEqual(checked,[origin+'/real']);assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);assert.ok(!result.issues.some(i=>i.severity==='critical'));assert.deepEqual(result.statusSamples?.map(s=>s.url),[origin+'/real']);
});
for (const marker of ['```','~~~']) for (const content of [
 '\n[Literal](/retired)',
 '\n## Heading inside code\n[Literal](/retired)',
 '\n- [Literal](/retired)\n1. [Other literal](/also-retired)',
]) test(`actual auditor excludes independent ${marker} fence after quote: ${JSON.stringify(content)}`,async()=>{
 const text=`> paragraph\n${marker}md\n${content}\n${marker}\n\n- [Independent](/real)`,checked:string[]=[];
 const result=await auditLlmsTxt({baseUrl:origin,domain:'regeno.farm',homepage:null,samplePages:[],sitemapUrls:[]},async()=>({status:200,text,finalUrl:origin+'/llms.txt'}),async url=>{checked.push(url);return url.endsWith('/real')?200:410;});
 assert.deepEqual(checked,[origin+'/real']);assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);assert.ok(!result.issues.some(i=>i.severity==='critical'));assert.deepEqual(result.statusSamples?.map(s=>s.url),[origin+'/real']);
});
test('actual auditor refuses indented quote/code without checking or penalizing example links',async()=>{
 const text='    > example\n    [Indented](/retired)\n\n- [Independent](/real)',checked:string[]=[];
 const result=await auditLlmsTxt({baseUrl:origin,domain:'regeno.farm',homepage:null,samplePages:[],sitemapUrls:[]},async()=>({status:200,text,finalUrl:origin+'/llms.txt'}),async url=>{checked.push(url);return 410;});
 assert.deepEqual(checked,[]);assert.equal(result.score,100);assert.deepEqual(result.topFixes,[]);assert.ok(!result.issues.some(i=>i.severity==='critical'));
});
test('non-one ordered item is not accepted as a quote paragraph interruption',()=>{
 assert.deepEqual(markdownLinkEntries('> paragraph\n2. [Quoted](/retired)\n\n- [Independent](/real)',origin+'/llms.txt'),[origin+'/real']);
});
test('ambiguous continuation/containers still fail closed',()=>{
 for(const text of ['> intro\n    [Indented](/code)\n[Real](/real)','<!--\n[Hidden](/hidden)\n-->\n[Real](/real)','- ```\n  [Literal](/literal)\n  ```\n[Real](/real)'])assert.deepEqual(markdownLinkEntries(text,origin+'/llms.txt'),[]);
});
test('same frozen panel retains all failure reasons and bounds concurrent page reads',async()=>{
 const selected=[origin+'/',...Array.from({length:9},(_,i)=>origin+'/page-'+i)];let active=0,peak=0;
 const ctx=await buildContext(origin,'regeno.farm',selected,async url=>{
 if(url.includes('sitemap'))return {status:404,text:'',finalUrl:url};
 if(url===origin+'/')return {status:200,text:'<title>Regeno</title>',finalUrl:url};
 active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;
 if(url.endsWith('0'))return {failure:{kind:'timeout',stage:'request',upstreamStatus:null}};
 if(url.endsWith('1'))return {status:503,text:'',finalUrl:url};
 if(url.endsWith('2'))return {status:200,text:'',finalUrl:url};
 return {status:200,text:'<title>Page</title>',finalUrl:url};});
 assert.equal(peak,3);assert.deepEqual(ctx.panel!.selected,selected);assert.equal(ctx.panel!.receipts.length,10);assert.equal(ctx.panel!.receipts.filter(r=>r.outcome==='failed').length,3);
 assert.equal(ctx.panel!.receipts[1].failure!.kind,'timeout');assert.equal(ctx.panel!.receipts[2].failure!.kind,'upstream_http');assert.equal(ctx.panel!.receipts[2].status,503);assert.equal(ctx.panel!.receipts[3].failure!.kind,'empty_body');
});
