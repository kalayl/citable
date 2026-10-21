import type {AuditResult,CrawlContext,CategoryResult} from './types';
import type {InputReceipt} from './audit-inputs';
import {textHash} from './audit-inputs';
import {jsonLdBlocks,staticElements} from './auditors/static-elements';
import {metadataValues,titleValues} from './auditors/brand-identity';
export type CheckState='PASS'|'FAIL'|'UNKNOWN'|'NOT_APPLICABLE';
export interface AtomicCheck {checkId:string;version:string;state:CheckState;applicability:'observed'|'unknown'|'not_applicable';receiptIds:string[];scope:string[];value:number|null;reasonCodes?:string[];ruleId?:string}
export function acquisitionBounds(result:AuditResult):{start:number;end:number}|null {
 const receipts=result.trackingEvidence?.receipts,p=result.methodology?.panel;
 if(!receipts?.length||!p)return null;
 const start=Date.parse(p.startedAt),crawl=Date.parse(result.crawledAt),panelEnd=Date.parse(p.finishedAt);
 if(![start,crawl,panelEnd].every(Number.isFinite)||panelEnd<start||crawl<panelEnd)return null;
 for(const r of receipts){const s=Date.parse(r.startedAt),e=Date.parse(r.finishedAt);if(![s,e].every(Number.isFinite)||s<start||e<s||e>crawl)return null;}
 return {start:Math.min(start,...receipts.map(r=>Date.parse(r.startedAt))),end:Math.max(crawl,panelEnd,...receipts.map(r=>Date.parse(r.finishedAt)))};
}
/** Explicit bounded observations. Omitted semantic coverage is represented, not silently passed. */
export function atomicChecks(ctx:CrawlContext,categories:CategoryResult[],receipts:InputReceipt[]):AtomicCheck[]{
 const pages=[ctx.homepage,...ctx.samplePages].filter(p=>p!==null),checks:AtomicCheck[]=[];
 for(const category of categories){
  for(const sample of category.statusSamples||[]){const deps=receipts.filter(r=>(r.consumer===category.key&&r.requestedUrl===sample.url)||(category.key==='og-cards'&&pages.some(p=>p.url===r.finalUrl))||(category.key==='llms-txt'&&r.consumer==='llms-txt'&&r.requestedUrl.endsWith('/llms.txt'))||(category.key==='sitemap'&&r.consumer==='context'&&/sitemap/.test(r.requestedUrl)));const observed=deps.some(r=>r.outcome==='observed'&&r.requestedUrl===sample.url&&r.status===sample.status);const derived=sample.status===200?'ok':[404,410].includes(sample.status??0)?'missing':'unknown';const state:CheckState=!observed||sample.outcome!==derived?'UNKNOWN':derived==='ok'?'PASS':derived==='missing'?'FAIL':'UNKNOWN';checks.push({checkId:`${category.key}:url-status:${sample.url}`,version:'atomic-bounded-v4',state,applicability:state==='UNKNOWN'?'unknown':'observed',receiptIds:deps.map(r=>r.id),scope:deps.map(r=>`${r.mode}:${r.requestedUrl}->${r.finalUrl||'unknown'}`),value:state==='UNKNOWN'?null:state==='PASS'?1:0,reasonCodes:state==='UNKNOWN'?['required_input_or_status_unknown']:[`observed_http_${sample.status}`]});}
  for(const page of pages){
   const canonical=staticElements(page.html,'link').filter(n=>n.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('canonical'));
   const blocks=jsonLdBlocks(page.html),rules=category.key==='json-ld'?['json-ld-invalid-json','json-ld-block-absent']:category.key==='canonicals'?['canonical-absent','canonical-href-missing','canonical-href-unparseable']:category.key==='ai-visibility'?['title-absent']:category.key==='og-cards'?['og-title-absent','og-description-absent','og-image-absent']:[];
   for(const rule of rules){
    const deps=receipts.filter(r=>r.finalUrl===page.url&&r.evaluatedTextSha256===textHash(page.html));let state:CheckState='UNKNOWN';
    const observedInput=deps.length>0&&deps.every(r=>r.outcome==='observed');
    if(observedInput){
     if(rule==='json-ld-invalid-json')state=!blocks.length?'NOT_APPLICABLE':blocks.some(b=>{try{JSON.parse(b);return false;}catch{return true;}})?'FAIL':'PASS';
     else if(rule==='canonical-absent')state=canonical.length?'PASS':'UNKNOWN';
     else if(rule==='json-ld-block-absent')state=blocks.length?'PASS':'UNKNOWN';
     else if(rule==='canonical-href-missing')state=!canonical.length?'NOT_APPLICABLE':!canonical[0].getAttribute('href')?.trim()?'FAIL':'PASS';
     else if(rule==='canonical-href-unparseable'){const hrefs=canonical.slice(0,1).map(n=>n.getAttribute('href')?.trim()).filter(Boolean);state=!hrefs.length?'NOT_APPLICABLE':hrefs.some(h=>{try{new URL(h!,page.url);return false;}catch{return true;}})?'FAIL':'PASS';}
     else if(rule==='title-absent')state=titleValues(page.html).some(Boolean)?'PASS':'FAIL';
     else if(rule.startsWith('og-')&&rule.endsWith('-absent')){const field=rule.slice(3,-7);state=[...metadataValues(page.html,'property','og:'+field),...metadataValues(page.html,'name','og:'+field)].some(v=>v.trim())?'PASS':'UNKNOWN';}
    }
    checks.push({checkId:`${rule}:${page.url}`,version:'atomic-bounded-v4',state,applicability:state==='NOT_APPLICABLE'?'not_applicable':state==='UNKNOWN'?'unknown':'observed',receiptIds:deps.map(r=>r.id),scope:deps.map(r=>`${r.mode}:${r.requestedUrl}->${r.finalUrl||'unknown'}`),value:state==='PASS'?1:state==='FAIL'?0:null,...(state==='UNKNOWN'?{reasonCodes:[observedInput&&['json-ld-block-absent','canonical-absent','og-title-absent','og-description-absent','og-image-absent'].includes(rule)?'optional_convention_absent':'required_input_unknown']}: {})});
   }
  }
  // Unsupported emitted observations get individual UNKNOWN dependency rows.
  // They cannot become repaired merely because a later issue is absent.
  for(const issue of category.issues){
   const rule=issue.evidence?.rule||`${category.key}:emitted:${textHash(issue.message).slice(0,24)}`;
   const sources=issue.evidence?.sources.map(s=>s.url)||pages.map(p=>p.url);
   for(const url of sources.length?sources:[ctx.baseUrl]){
    const checkId=`${rule}:${url}`;if(checks.some(c=>c.checkId===checkId))continue;
    const deps=receipts.filter(r=>r.consumer===category.key||r.finalUrl===url||r.requestedUrl===url);
    checks.push({checkId,ruleId:rule,version:'atomic-bounded-v4',state:'UNKNOWN',applicability:'unknown',receiptIds:deps.map(r=>r.id),scope:deps.map(r=>`${r.mode}:${r.requestedUrl}->${r.finalUrl||'unknown'}`),value:null,reasonCodes:['rule_evaluator_not_implemented','emitted_observation_not_repair_proof']});
   }
  }
 }
 return checks;
}
export interface PairRow {checkId:string;before:CheckState;after:CheckState;targeted:boolean;comparable:boolean;reasons:string[];rawDelta:number|null;acceptedDelta:number|null;beforeReceiptIds:string[];afterReceiptIds:string[];changedInput:boolean}
export function pairChecks(before:AuditResult,after:AuditResult,targeted:string[]):PairRow[]{
 const b=before.trackingEvidence,a=after.trackingEvidence;
 if(!b||!a)return [{checkId:'legacy:atomic-observations-unavailable',before:'UNKNOWN',after:'UNKNOWN',targeted:false,comparable:false,reasons:['legacy_no_atomic_receipts'],rawDelta:null,acceptedDelta:null,beforeReceiptIds:[],afterReceiptIds:[],changedInput:false}];
 return [...new Set([...b.checks,...a.checks].map(c=>c.checkId))].sort().map(checkId=>{
  const x=b.checks.find(c=>c.checkId===checkId),y=a.checks.find(c=>c.checkId===checkId),reasons:string[]=[];
  if(before.methodology?.version!==after.methodology?.version||!before.methodology?.sourceVersion||before.methodology.sourceVersion!==after.methodology?.sourceVersion||b.version!==a.version)reasons.push('method_or_source_mismatch');
  if(!x||!y||x.version!==y.version)reasons.push('check_missing_or_version');
  if(x&&y&&JSON.stringify([...x.scope].sort())!==JSON.stringify([...y.scope].sort()))reasons.push('input_scope_changed');
  const br=(x?.receiptIds||[]).map(id=>b.receipts.find(r=>r.id===id)),ar=(y?.receiptIds||[]).map(id=>a.receipts.find(r=>r.id===id));
  if(!br.length||!ar.length||[...br,...ar].some(r=>!r||r.outcome!=='observed')||x?.state==='UNKNOWN'||y?.state==='UNKNOWN')reasons.push('required_input_unknown');
  if(x?.applicability!=='observed'||y?.applicability!=='observed'||x?.state==='NOT_APPLICABLE'||y?.state==='NOT_APPLICABLE')reasons.push('prerequisite_not_applicable');
  const boundsB=acquisitionBounds(before),boundsA=acquisitionBounds(after);
  if(!boundsB||!boundsA||boundsA.start<=boundsB.end||boundsA.end>Date.now())reasons.push('chronology_invalid');
  const delta=x?.value!=null&&y?.value!=null?y.value-x.value:null;
  return {checkId,before:x?.state||'UNKNOWN',after:y?.state||'UNKNOWN',targeted:targeted.includes(checkId),comparable:!reasons.length,reasons,rawDelta:delta,acceptedDelta:reasons.length?null:delta,beforeReceiptIds:x?.receiptIds||[],afterReceiptIds:y?.receiptIds||[],changedInput:JSON.stringify(br.map(r=>r?.evaluatedTextSha256))!==JSON.stringify(ar.map(r=>r?.evaluatedTextSha256))};
 });
}
