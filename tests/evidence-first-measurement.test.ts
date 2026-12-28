import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atomicChecks,pairChecks,type AtomicCheck} from '../lib/audit-checks';
import {buildMeasurement,issueOutcome,atomicOutcome,categorySummary,LEGACY_WEIGHTS} from '../lib/audit-measurement';
import {auditJsonLd} from '../lib/auditors/json-ld';
import {textHash,type InputReceipt} from '../lib/audit-inputs';
import {AUDIT_METHOD_VERSION,isCurrentAudit} from '../lib/audit';
import {AuditResponseSchema} from '../lib/audit-contract';
import {CATEGORY_KEYS} from '../lib/audit-contract';
import {selectCategory,selectFix} from '../lib/audit-client';
import type {AuditResult,CrawlContext} from '../lib/types';
const url='https://example.test/';
const ctx=(html:string):CrawlContext=>({baseUrl:'https://example.test',domain:'example.test',homepage:{url,status:200,html},samplePages:[],sitemapUrls:[]});
const receipt=(html:string,outcome:InputReceipt['outcome']='observed'):InputReceipt=>({id:'page-1',consumer:'context',requestedUrl:url,finalUrl:url,mode:'GET',status:200,startedAt:'2026-10-21T00:00:00Z',finishedAt:'2026-10-21T00:00:01Z',evaluatedTextSha256:textHash(html),outcome,failure:null});
test('no failure list and a 100 legacy category are not a measurement pass',()=>{
 const category={key:'extractability',name:'Extractability',score:100,issues:[],topFixes:[]};
 const m=buildMeasurement([category],[]);
 assert.equal(m.observations.length,1);assert.equal(m.observations[0].outcome,'Unknown');
 assert.equal(categorySummary(category,m).includes('0 observed pass'),true);
 assert.equal('score' in m,false);assert.equal('value' in m.observations[0],false);
});
test('missing optional JSON-LD does not incur legacy penalty or priority fix; invalid JSON needs an existing block',async()=>{
 const html='<title>Reference</title>';const c=await auditJsonLd(ctx(html));
 assert.equal(c.score,100);assert.equal(c.topFixes.length,0);assert.equal(c.issues[0].optional,true);
 const checks=atomicChecks(ctx(html),[c],[receipt(html)]);
 assert.equal(checks.find(x=>x.checkId.startsWith('json-ld-invalid-json:'))?.state,'NOT_APPLICABLE');
 assert.equal(issueOutcome(c.issues[0],checks),'Advisory');
 const invalid='<script type="application/ld+json">{bad</script>';
 const d=await auditJsonLd(ctx(invalid));const ds=atomicChecks(ctx(invalid),[d],[receipt(invalid)]);
 assert.equal(issueOutcome(d.issues.find(i=>i.evidence?.rule==='json-ld-invalid-json')!,ds),'Confirmed issue');
 const good='<script type="application/ld+json">{}</script>';
 const gs=atomicChecks(ctx(good),[await auditJsonLd(ctx(good))],[receipt(good)]);
 assert.equal(atomicOutcome(gs.find(x=>x.checkId.startsWith('json-ld-invalid-json:'))!),'Observed pass');
 // JSON syntax pass is never a schema/content adequacy pass.
 assert.equal(buildMeasurement([d],gs).observations.find(x=>x.checkId==='json-ld:semantic-adequacy')?.outcome,'Unknown');
});
test('unknown receipt cannot confirm a failure or pass; status claims require matching observed response',()=>{
 const html='<title>Reference</title>';const c={key:'json-ld',name:'JSON-LD',score:100,issues:[],topFixes:[]};
 const checks=atomicChecks(ctx(html),[c],[receipt(html,'unknown')]);
 assert.ok(checks.every(x=>x.state==='UNKNOWN'));
 const status={...c,key:'sitemap',statusSamples:[{url,status:200,outcome:'ok' as const}]};
 assert.equal(atomicChecks(ctx(html),[status],[])[0].state,'UNKNOWN');
});
test('disappearing prerequisite cannot receive repair credit',()=>{
 const check:AtomicCheck={checkId:'json-ld-invalid-json:'+url,version:'atomic-bounded-v4',state:'FAIL',applicability:'observed',receiptIds:['page-1'],scope:[url],value:0};
 const full={domain:'example.test',url:'https://example.test',overallScore:90,categories:[],topFixes:[],crawledAt:'2026-10-21T00:00:02Z',pagesCrawled:1,trackingEvidence:{version:'native-inputs-v1',checks:[check],receipts:[receipt('bad')],limitations:[]}} satisfies AuditResult;
 const after:AuditResult={...full,trackingEvidence:{...full.trackingEvidence,checks:[{...check,state:'NOT_APPLICABLE',applicability:'not_applicable',value:null}]}};
 const row=pairChecks(full,after,[check.checkId])[0];assert.equal(row.acceptedDelta,null);assert.ok(row.reasons.includes('prerequisite_not_applicable'));
});
test('JSON API additive contract validates and retains historical compatibility without rewriting',()=>{
 const categories=CATEGORY_KEYS.map(key=>({key,name:key,score:100,issues:[],topFixes:[]}));
 const old:AuditResult={domain:'example.test',url:'https://example.test',overallScore:93,categories,topFixes:[],crawledAt:'2026-10-21T00:00:00Z',pagesCrawled:1};
 assert.equal(AuditResponseSchema.safeParse(old).success,true);assert.equal(isCurrentAudit(old),false);
 const measurement=buildMeasurement(categories,[]);const current={...old,measurement,legacyScore:{experimental:true as const,certification:false as const,riskIndicator:false as const,calculation:'fixed weighted sum',weights:LEGACY_WEIGHTS,limitations:[]},methodology:{version:AUDIT_METHOD_VERSION,sourceVersion:null,kind:'heuristic-readiness' as const,pageUrls:[url],brandIdentity:{name:null,sources:[],reason:'unknown'},limitations:[]}};
 assert.equal(AuditResponseSchema.safeParse(JSON.parse(JSON.stringify(current))).success,true);
 assert.equal(selectCategory(current,'json-ld').measurement,measurement);
 const invalid={...current,measurement:{...measurement,observations:[{...measurement.observations[0],value:0}]}};
 assert.equal(AuditResponseSchema.safeParse(invalid).success,false);
 assert.equal(old.overallScore,93);assert.equal(old.measurement,undefined);
});
