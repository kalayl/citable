import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import type {lookup} from 'node:dns/promises';
import {request as httpRequest} from 'node:http';
import {buildContext,runAudit} from '../lib/audit';
import {fetchTextObservation,pinnedFetch,withFetchSignal,type TextObservation} from '../lib/http';
import {AuditFailure,auditFailureResponse,type FetchFailure} from '../lib/audit-failure';
import {AuditClient,AuditClientError} from '../lib/audit-client';

// Saved independent homepage observations, NOT the erased production fetch results.
// 200 fixtures below test acceptance, not a claim that production returned these bodies.
const saved = [
 ['023','apnews.com',403], ['026','nytimes.com',403], ['027','washingtonpost.com',null],
 ['028','theatlantic.com',403], ['029','nature.com',null], ['033','etsy.com',403],
 ['034','ebay.com',403], ['040','wayfair.com',200], ['068','wwf.org',200],
 ['077','servicemasterclean.com',403], ['092','canva.com',403], ['096','wix.com',null],
 ['097','rakuten.co.jp',200],
] as const;
for (const [id,domain,status] of saved) test(`saved ${id}: core preserves independent homepage observation without inventing URL blame`,async()=>{
 const origin='https://'+domain;
 const read=async(url:string)=>url===origin+'/'?(status===null?null:{status,finalUrl:url,text:status===200?'<title>Saved successful homepage</title>':''}):null;
 const ctx=await buildContext(origin,domain,undefined,read);
 if(status===200){assert.ok(ctx.homepage);assert.equal(ctx.homepageFailure,undefined);return;}
 assert.equal(ctx.homepage,null);
 const failure:FetchFailure={kind:status===null?'unknown':'upstream_http',upstreamStatus:status,stage:null};
 assert.deepEqual(ctx.homepageFailure,failure);
 // Actual runAudit -> route serializer, not a classification-only test.
 await assert.rejects(runAudit(origin,{fresh:true},read),error=>{
  assert.ok(error instanceof AuditFailure);
  assert.deepEqual(auditFailureResponse(error),{status:502,body:{error:'Homepage could not be evaluated.',code:'homepage_'+failure.kind,failure}});
  return true;
 });
});
const origin='https://example.com';
const dns=(addresses=['93.184.216.34'])=>(async()=>addresses.map(address=>({address,family:4}))) as unknown as typeof lookup;
// Entire transport runs in memory. No actual DNS/socket/raw fetch fallback.
function transport(responses:{status?:number;location?:string;bytes?:number;error?:Error;hang?:boolean}[]){
 let calls=0;
 const request=((_url:URL,_options:unknown,respond:(res:unknown)=>void)=>{
  calls++;const req=new EventEmitter() as any;
  req.destroy=(error:Error)=>{req.emit('error',error);req.emit('close');};
  req.end=()=>{
   const response=responses.shift()!;
   if(response.hang)return;
   queueMicrotask(()=>{
    if(response.error){req.destroy(response.error);return;}
    const res=new EventEmitter() as any;res.statusCode=response.status;res.headers={location:response.location};
    res.destroy=(error:Error)=>{res.emit('error',error);req.emit('close');};
    respond(res);res.emit('data',Buffer.alloc(response.bytes??2));res.emit('end');req.emit('close');
   });
  };return req;
 }) as typeof httpRequest;
 return {request,calls:()=>calls};
}
async function coreFailure(observe:()=>Promise<TextObservation>,expected:FetchFailure,status:number){
 const raw=mock.method(globalThis,'fetch',async()=>{throw Error('Raw fetch forbidden');});
 try{
  const read=async(url:string)=>url===origin+'/'?observe():null;
  await assert.rejects(runAudit(origin,{fresh:true},read),error=>{
   assert.ok(error instanceof AuditFailure);assert.deepEqual(error.failure,expected);
   const response=auditFailureResponse(error);assert.equal(response.status,status);
   assert.equal(response.body.failure?.upstreamStatus,expected.upstreamStatus);
   assert.ok(!JSON.stringify(response).includes(origin));
   return true;
  });
  assert.equal(raw.mock.callCount(),0);
 }finally{raw.mock.restore();}
}
test('upstream 403/404/429/503, redirect-only and empty 200 are distinct from transport or guessed URL blame',async()=>{
 for(const status of [403,404,429,503,302,200]){
  const t=transport([{status,bytes:status===200?0:100}]);
  await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns(),t.request)),{kind:status===200?'empty_body':'upstream_http',upstreamStatus:status,stage:null},502);
  assert.equal(t.calls(),1);
 }
});
test('recognized DNS, TCP and TLS errors retain safe transport provenance; no raw messages escape',async()=>{
 for(const [stage,code] of [['dns','ENOTFOUND'],['dns','EAI_AGAIN'],['request','ECONNRESET'],['request','CERT_HAS_EXPIRED'],['request','ERR_TLS_CERT_ALTNAME_INVALID']] as const){
  const error=Object.assign(Error('private-host secret body'),{code});
  const t=transport([{error}]);const lookupFn=stage==='dns'?(async()=>{throw error;}) as unknown as typeof lookup:dns();
  await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',lookupFn,t.request)),{kind:'transport',upstreamStatus:null,stage},502);
 }
});
test('DNS/request deadlines classify timeout, not unsafe/HTTP or generic 500',async()=>{
 const t=transport([{hang:true}]);
 for(const stage of ['dns','request'] as const){
  const lookupFn=stage==='dns'?(async()=>new Promise(()=>{})) as unknown as typeof lookup:dns();
  await coreFailure(()=>fetchTextObservation(origin,5,(url,ms)=>pinnedFetch(url,ms,'GET',lookupFn,t.request)),{kind:'timeout',upstreamStatus:null,stage},504);
 }
});
test('mixed private DNS, unsafe redirects, cap and hop limits fail closed with distinct evidence',async()=>{
 const mixed=transport([]);
 await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns(['93.184.216.34','10.0.0.1']),mixed.request)),{kind:'unsafe',upstreamStatus:null,stage:'dns'},422);
 assert.equal(mixed.calls(),0);
 const redirect=transport([{status:302,location:'http://127.0.0.1/'}]);
 await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns(),redirect.request)),{kind:'unsafe',upstreamStatus:null,stage:'redirect'},422);
 assert.equal(redirect.calls(),1);
 const cap=transport([{status:200,bytes:2_000_001}]);
 await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns(),cap.request)),{kind:'response_too_large',upstreamStatus:null,stage:'request'},502);
 const hops=transport(Array.from({length:4},()=>({status:302,location:'/again'})));
 await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns(),hops.request)),{kind:'redirect_limit',upstreamStatus:null,stage:'redirect'},502);
 assert.equal(hops.calls(),4);
 await coreFailure(()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',dns([]),mixed.request)),{kind:'unknown',upstreamStatus:null,stage:'dns'},502);
});
test('missing HTTP status is unknown and cancellation remains distinct',async()=>{
 await coreFailure(async()=>({status:0,finalUrl:origin,text:''}),{kind:'unknown',upstreamStatus:null,stage:null},502);
 const controller=new AbortController();controller.abort();
 let calls=0;
 await coreFailure(()=>withFetchSignal(controller.signal,()=>fetchTextObservation(origin,100,(url,ms)=>pinnedFetch(url,ms,'GET',(async()=>{calls++;return [];}) as unknown as typeof lookup))),{kind:'cancelled',upstreamStatus:null,stage:'request'},503);
 assert.equal(calls,0);
});
test('unexpected core and transport errors remain HTTP 500 with no raw exception echo',async()=>{
 const error=new TypeError('private credential');
 await assert.rejects(runAudit(origin,{fresh:true},async()=>{throw error;}),e=>e===error);
 await assert.rejects(fetchTextObservation(origin,100,async()=>{throw error;}),e=>e===error);
 assert.deepEqual(auditFailureResponse(error),{status:500,body:{error:'Audit failed',code:'audit_failed'}});
});
test('outer 30s audit deadline remains a separate timeout, without extending deadline',async(t)=>{
 t.mock.timers.enable({apis:['setTimeout']});
 try{
  const pending=runAudit(origin,{fresh:true},async()=>new Promise(()=>{}));
  const rejected=assert.rejects(pending,error=>{
   assert.ok(error instanceof AuditFailure);
   assert.deepEqual(error.failure,{kind:'timeout',upstreamStatus:null,stage:'audit'});
   assert.equal(auditFailureResponse(error).status,504);return true;
  });
  t.mock.timers.tick(30000);await rejected;
 }finally{t.mock.timers.reset();}
});
test('CLI/MCP client retains non-success error envelope and safe apiCode for classified server failures',async()=>{
 for(const status of [422,502,504,500]){
  const response=auditFailureResponse(status===500?Error('internal'):new AuditFailure({kind:status===504?'timeout':status===422?'unsafe':'upstream_http',stage:null,upstreamStatus:403}));
  const client=new AuditClient({fetch:async()=>new Response(JSON.stringify(response.body),{status:response.status})});
  await assert.rejects(client.audit(origin),error=>{
   assert.ok(error instanceof AuditClientError);assert.equal(error.code,'http_error');assert.equal(error.status,status);assert.equal(error.apiCode,response.body.code);return true;
  });
 }
});
