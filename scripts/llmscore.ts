#!/usr/bin/env node
import {AuditClient,AuditClientError,CATEGORY_KEYS,auditError,type CategoryKey,type AuditRequest} from '../lib/audit-client';
import { LEGACY_NOTICE } from '../lib/audit-measurement';
const HELP='LLMScore API-backed heuristic readiness audit (fix = recommendations only)\nUsage:\n  npm run --silent cli -- audit URL [--json] [options]\n  npm run cli -- category URL CATEGORY [options]\n  npm run cli -- fix URL CATEGORY ISSUE_INDEX [options]\nOptions: --json, --fresh, --panel-urls JSON, --api-url ORIGIN, --timeout-ms 1..120000\nDefault API: LLMSCORE_API_URL or http://localhost:3000. No fallback or automatic retries.\nCategories: '+CATEGORY_KEYS.join(', ')+'\nExit: 0 success/help, 2 input, 3 API/HTTP/contract, 4 quota/unavailable, 5 timeout, 6 issue missing, 130 cancelled.\nEvery operation requests a full audit and is subject to API admission/rate limits.';
function invalid(message:string):never{throw new AuditClientError('invalid_input',message);}
function provenance(value:Record<string,unknown>):string{const m=value.methodology as Record<string,unknown>|undefined;return 'Crawled: '+value.crawledAt+'; pages: '+value.pagesCrawled+'\nMethod: '+(m?.version??'unknown')+'; source: '+(m?.sourceVersion??'unknown')+'\n'+((m?.limitations as string[]|undefined)??['Methodology unavailable; equivalence unverified.']).join('\n')+'\nUse --json for all API fields and exact panel receipts.';}
function render(data:unknown):string{
 const value=data as Record<string,unknown>;
 if('recommendationOnly' in value){const issue=value.issue as Record<string,unknown>;return value.domain+': '+value.category+' issue '+value.issueIndex+' (recommendation only)\n'+(issue.outcome||'Unknown')+': '+issue.message+'\n'+(issue.locked?'Instructions locked by API.':issue.fix||'No fix instruction supplied.')+'\n'+['codeExample','before','after'].filter(k=>!issue.locked&&typeof issue[k]==='string').map(k=>k+': '+issue[k]).join('\n')+'\n'+LEGACY_NOTICE+'\nMethodology: https://llmscore.io/onboarding\n'+provenance(value);}
 const categories=('category' in value?[value.category]:value.categories) as Array<Record<string,unknown>>;
 return value.domain+(value.overallScore===undefined?'':': '+value.overallScore+'/100 (experimental legacy)')+'\n'+categories.map(c=>c.key+': legacy '+c.score+'/100\n'+(c.issues as Array<Record<string,unknown>>).map((i,n)=>'  ['+n+'] '+(i.outcome||'Unknown')+': '+i.message+(i.locked?' [instructions locked]':'')+'\n      '+(i.fix||'No fix instruction supplied.')).join('\n')).join('\n')+'\n'+LEGACY_NOTICE+'\nMethodology: https://llmscore.io/onboarding\n'+provenance(value);
}
async function main(){
 const args=process.argv.slice(2),json=args.includes('--json'),controller=new AbortController(),cancel=()=>controller.abort();process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
 try{
  if(!args.length||(args.length===1&&['--help','-h'].includes(args[0]))){console.log(HELP);return;}
  const positional:string[]=[],flags=new Map<string,string|boolean>();
  for(let n=0;n<args.length;n++){const a=args[n];if(!a.startsWith('--')){positional.push(a);continue;}if(!['--json','--fresh','--api-url','--timeout-ms','--panel-urls'].includes(a)||flags.has(a))invalid('Unknown or duplicate option: '+a);if(['--json','--fresh'].includes(a))flags.set(a,true);else{const value=args[++n];if(!value||value.startsWith('--'))invalid('Missing value for '+a);flags.set(a,value);}}
  const [command,url,category,index]=positional,count=command==='audit'?2:command==='category'?3:command==='fix'?4:0;if(!count||positional.length!==count)invalid('Use audit URL, category URL CATEGORY, or fix URL CATEGORY ISSUE_INDEX. See --help.');
  const timeout=flags.get('--timeout-ms') as string|undefined;if(timeout!==undefined&&!/^\d+$/.test(timeout))invalid('--timeout-ms must be an integer.');
  let panelUrls:string[]|undefined;if(flags.has('--panel-urls')){try{panelUrls=JSON.parse(flags.get('--panel-urls') as string);}catch{invalid('--panel-urls must be a JSON array.');}if(!Array.isArray(panelUrls))invalid('--panel-urls must be a JSON array.');}
  const client=new AuditClient({baseUrl:flags.get('--api-url') as string|undefined,timeoutMs:timeout===undefined?undefined:Number(timeout)}),request:AuditRequest={url,...(flags.has('--fresh')?{fresh:true}:{}),...(flags.has('--panel-urls')?{panelUrls}:{} )};
  if(command==='fix'&&!/^\d+$/.test(index))invalid('ISSUE_INDEX must be a non-negative integer.');
  const options={signal:controller.signal},data=command==='audit'?await client.audit(request,options):command==='category'?await client.category(request,category as CategoryKey,options):await client.fix(request,category as CategoryKey,Number(index),options);
  console.log(json?JSON.stringify(data,null,2):render(data));
 }catch(error){const e=auditError(error);console.error(json?JSON.stringify(e.toJSON()):'LLMScore '+e.code+': '+e.message+(e.retryAfterSeconds===undefined?'':' Retry after '+e.retryAfterSeconds+' seconds.'));process.exitCode=e.code==='invalid_input'?2:['rate_limited','audit_temporarily_unavailable'].includes(e.code)?4:e.code==='timeout'?5:e.code==='issue_not_found'?6:e.code==='cancelled'?130:3;}finally{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);}
}
main().catch(()=>{console.error('LLMScore unexpected CLI failure.');process.exitCode=3;});
