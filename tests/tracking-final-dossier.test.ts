import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {PgDialect} from 'drizzle-orm/pg-core';
import {withIntegrationContext} from '../lib/test-integration-context';
import {evaluationPayload,storedGateSummary} from '../lib/tracking-evaluation';
import {POST as capture} from '../app/api/audit/[domain]/history/route';
import {POST as record} from '../app/api/audit/[domain]/history/records/route';
import {POST as evaluate} from '../app/api/audit/[domain]/history/evaluations/route';
import {AUDIT_METHOD_VERSION} from '../lib/audit';
import {textHash} from '../lib/audit-inputs';
const db=process.env.TEST_TRACKING_DB||'citable_monitoring_test_tracking_followup_20261021';
const out=process.env.TEST_TRACKING_OUT||'/root/dev/regeno-os/projects/llmscore/post-batch-failure-triage-2026-10-21/release/plan-binding-followup';
const quote=(s:string)=>"'"+s.replace(/'/g,"''")+"'";
const pg=(sql:string)=>{assert.match(db,/^citable_monitoring_test_tracking_[a-z0-9_]+$/);return execFileSync('/usr/sbin/runuser',['-u','postgres','--','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-d',db,'-c',sql],{encoding:'utf8'}).trim();};
async function execute(query:any){const q=new PgDialect().sqlToQuery(query),sql=q.sql.replace(/\$(\d+)/g,(_,n)=>q.params[+n-1]===null?'NULL':quote(String(q.params[+n-1])));return {rows:JSON.parse(pg(/^\s*INSERT/.test(sql)?`WITH r AS (${sql} ${/RETURNING/i.test(sql)?'':'RETURNING id'}) SELECT coalesce(json_agg(r),'[]') FROM r`:`SELECT coalesce(json_agg(r),'[]') FROM (${sql}) r`))};}
test('actual PG HTTP frozen exact plans PASS and site/rubric/target/control/version/chronology negatives reject or BLOCK',async()=>{
 const owner='plan-binding-'+randomUUID(),key='isolated-plan-binding-key-12345678901234';
 const previousSource=process.env.VERCEL_GIT_COMMIT_SHA;
 process.env.NATIVE_TRACKING_EVALUATOR_SIGNING_SECRET=key;process.env.VERCEL_GIT_COMMIT_SHA='isolated-plan-source';
 let repaired=false,extraControl=false;
 const ctx=<T>(f:()=>Promise<T>)=>withIntegrationContext({owner,email:owner+'@example.com',databaseName:db,execute,auditTransport:async u=>{assert.equal(new URL(u).hostname,'regeno.farm');return {status:u.endsWith('/')?200:404,finalUrl:u,text:u.endsWith('/')?'<title>Regeno</title>'+(extraControl?'<meta property="og:title" content="Regeno">':'')+'<script type="application/ld+json">'+(repaired?'{}':'{bad}')+'</script>':''};}},f);
 const params={params:Promise.resolve({domain:'regeno.farm'})};
 const request=(suffix:string,data:unknown)=>new Request('http://localhost/api/audit/regeno.farm/history'+suffix,{method:'POST',headers:{origin:'http://localhost','content-type':'application/json'},body:JSON.stringify(data)});
 const sign=(data:any)=>{const expiresAt=new Date(Date.now()+60000).toISOString(),nonce='operator:'+randomUUID();return {expiresAt,nonce,signature:createHmac('sha256',key).update(evaluationPayload(owner,'regeno.farm',data,expiresAt,nonce)).digest('hex')};};
 const submit=(data:any)=>ctx(()=>evaluate(request('/evaluations',{evaluation:data,authority:sign(data)}),params));
 const claim=(rule:string)=>({rule,url:'https://regeno.farm/',checkVersion:'atomic-bounded-v3'});
 const makePlan=()=>({kind:'validation_plan',planVersion:'frozen-exact-claims-v1',purpose:'controlled_fix',sites:['regeno.farm'],frozenAt:new Date().toISOString(),rubricVersion:'atomic-bounded-v3',plannedUnits:1,controlledFix:{methodVersion:AUDIT_METHOD_VERSION,sourceVersion:'isolated-plan-source',inputVersion:'native-inputs-v1',comparatorVersion:'atomic-pairs-v1',targets:[claim('json-ld-invalid-json')],controls:[claim('json-ld-block-absent'),claim('title-absent')],controlPolicy:'exact_all_baseline_passing'},note:'Typed scope frozen before measurement, offline only'});
 const proofs:any[]=[];
 const refuse=async(name:string,data:any)=>{const response=await submit(data);assert.equal(response.status,400,name+': '+await response.clone().text());proofs.push({name,status:response.status,body:await response.json()});};
 const accept=async(data:any)=>{const response=await submit(data);assert.equal(response.status,201,await response.clone().text());return response.json();};
 const runPair=async()=>{
  const bResponse=await ctx(()=>capture(request('',{action:'baseline',consent:true,requestKey:randomUUID()}),params));assert.equal(bResponse.status,201,await bResponse.clone().text());const b=await bResponse.json();
  await new Promise(r=>setTimeout(r,15));const implementedAt=new Date().toISOString();
  const ir=await ctx(()=>record(request('/records',{action:'intervention',baselineId:b.snapshotId,checkIds:['json-ld-invalid-json:https://regeno.farm/'],targetUrls:['https://regeno.farm/'],changeNote:'Repair JSON preserving script',hypothesis:'Preregistered parser repair',rollbackNote:'Restore {bad}',implementedAt,confirm:true,consent:true}),params));assert.equal(ir.status,201,await ir.clone().text());const i=await ir.json();
  repaired=true;await new Promise(r=>setTimeout(r,15));
  const ar=await ctx(()=>capture(request('',{action:'retest',consent:true,requestKey:randomUUID(),baselineId:b.snapshotId,interventionId:i.recordId}),params));assert.equal(ar.status,201,await ar.clone().text());const a=await ar.json();
  const cr=await ctx(()=>record(request('/records',{action:'comparison',baselineId:b.snapshotId,postId:a.snapshotId,interventionId:i.recordId}),params));assert.equal(cr.status,201,await cr.clone().text());const c=await cr.json();return {b,a,i,c,implementedAt};
 };
 const dossier=(p:any,c:any)=>({kind:'fix_evaluation',planId:p.recordId,planSha256:p.planSha256,receiptIds:[],comparisonIds:[c.recordId],note:'No raw browser or operator counts'});
 try{
  await refuse('llmscore plan on regeno route',{...makePlan(),sites:['llmscore.io']});
  await refuse('unsupported signed rubric',{...makePlan(),rubricVersion:'unsupported-rubric'});
  for(const field of ['methodVersion','inputVersion','comparatorVersion','sourceVersion'])await refuse('unsupported '+field,{...makePlan(),controlledFix:{...makePlan().controlledFix,[field]:'unsupported-version'}});
  await refuse('unsupported check version',{...makePlan(),controlledFix:{...makePlan().controlledFix,targets:[{...claim('json-ld-invalid-json'),checkVersion:'atomic-bounded-v2'}]}});
  await refuse('freeform targets',{...makePlan(),controlledFix:{...makePlan().controlledFix,targets:[{checkId:'json',anything:true}]}});
  await refuse('wrong URL host',{...makePlan(),controlledFix:{...makePlan().controlledFix,targets:[{...claim('json-ld-invalid-json'),url:'https://llmscore.io/'}]}});
  await refuse('planned denominator mismatch',{...makePlan(),plannedUnits:2});
  await refuse('target control overlap',{...makePlan(),controlledFix:{...makePlan().controlledFix,controls:[claim('json-ld-invalid-json')]}});
  await refuse('legacy count only plan',((p:any)=>{delete p.controlledFix;return p;})(makePlan()));
  await refuse('raw browser PASS',{...makePlan(),pass:true});
  const plan=makePlan(),p=await accept(plan);
  const ogPlan=makePlan();ogPlan.controlledFix.targets=[claim('og-image-absent')];const og=await accept(ogPlan);
  const missingControlPlan=makePlan();missingControlPlan.controlledFix.controls=[claim('title-absent')];const missingControl=await accept(missingControlPlan);
  const extraControlPlan=makePlan();extraControlPlan.controlledFix.controls.push(claim('og-title-absent'));const extraPlanned=await accept(extraControlPlan);
  await new Promise(r=>setTimeout(r,20));const pair=await runPair();
  const d=dossier(p,pair.c),result=await accept(d);
  assert.equal(result.gates.intendedFixes.state,'PASS');assert.equal(result.gates.intendedFixes.numerator,1);assert.equal(result.gates.intendedFixes.denominator,1);
  assert.equal(result.gates.unaffectedChecks.state,'PASS');assert.equal(result.gates.unaffectedChecks.numerator,0);assert.equal(result.gates.unaffectedChecks.denominator,2);
  await refuse('retrospective JSON targeting when OG planned',dossier(og,pair.c));
  await refuse('unexpected observed control set',dossier(missingControl,pair.c));
  await refuse('unexpected planned control set',dossier(extraPlanned,pair.c));
  const duplicate=await accept({...d,comparisonIds:[pair.c.recordId],note:'Stored reevaluation exact scope'});assert.equal(duplicate.gates.intendedFixes.state,'PASS');
  const summary=await ctx(()=>storedGateSummary(owner,'regeno.farm'));assert.ok(summary.evaluations.some((e:any)=>e.recordId===result.recordId&&e.gates.intendedFixes.state==='PASS'));
  // New plan for historical actual pair must remain BLOCKED, not retargeted.
  const late=await accept(makePlan()),lateResult=await accept(dossier(late,pair.c));assert.equal(lateResult.gates.intendedFixes.state,'BLOCKED');assert.equal(lateResult.gates.unaffectedChecks.state,'BLOCKED');
  proofs.push({name:'matching preregistered actual flow',plan:p,planData:plan,baselineId:pair.b.snapshotId,baselineStartedAt:pair.b.result.methodology.panel.startedAt,postId:pair.a.snapshotId,comparisonId:pair.c.recordId,result,storedRecomputed:true},{name:'late historical plan',result:lateResult});
  process.env.VERCEL_GIT_COMMIT_SHA='changed-source';await refuse('source change after measurement',d);
  const changedSummary=await ctx(()=>storedGateSummary(owner,'regeno.farm'));assert.ok(changedSummary.evaluations.some((e:any)=>e.recordId===result.recordId&&e.gates.state==='BLOCKED'));
  process.env.VERCEL_GIT_COMMIT_SHA='isolated-plan-source';repaired=false;extraControl=true;
  const beforeChange=await accept(makePlan());await new Promise(r=>setTimeout(r,20));const changedPair=await runPair();await refuse('new actual baseline control absent from frozen roster',dossier(beforeChange,changedPair.c));
  // Ordinary immutable triggers are respected: version/site historical probes are new rows, not edits.
  const original=pair.a.result;
  for(const [name,mutate] of [
   ['actual site mismatch',(r:any)=>{r.domain='llmscore.io';}],
   ['actual method mismatch',(r:any)=>{r.methodology.version='changed-method';}],
   ['actual input mismatch',(r:any)=>{r.trackingEvidence.version='changed-input';}],
   ['actual check mismatch',(r:any)=>{r.trackingEvidence.checks.find((c:any)=>c.checkId==='json-ld-invalid-json:https://regeno.farm/').version='changed-check';}],
  ] as const){
   const changed=structuredClone(original);mutate(changed);const sid=randomUUID(),cid=randomUUID();
   pg(`INSERT INTO audit_snapshots(id,owner,domain,overall_score,category_scores,result) VALUES(${quote(sid)},${quote(owner)},'regeno.farm',80,'{}',${quote(JSON.stringify(changed))})`);
   const saved=JSON.parse(pg(`SELECT data FROM audit_validation_records WHERE id=${quote(pair.c.recordId)}`));saved.postDigest=textHash(JSON.stringify(changed));
   pg(`INSERT INTO audit_validation_records(id,owner,domain,kind,baseline_snapshot_id,post_snapshot_id,intervention_id,data) VALUES(${quote(cid)},${quote(owner)},'regeno.farm','comparison',${quote(pair.b.snapshotId)},${quote(sid)},${quote(pair.i.recordId)},${quote(JSON.stringify(saved))})`);
   await refuse(name,dossier(p,{recordId:cid}));
  }
  const savedPair=JSON.parse(pg(`SELECT data FROM audit_validation_records WHERE id=${quote(pair.c.recordId)}`));
  const badComparatorId=randomUUID(),badComparatorPost=randomUUID();
  pg(`INSERT INTO audit_snapshots(id,owner,domain,overall_score,category_scores,result) VALUES(${quote(badComparatorPost)},${quote(owner)},'regeno.farm',80,'{}',${quote(JSON.stringify(original))})`);
  pg(`INSERT INTO audit_validation_records(id,owner,domain,kind,baseline_snapshot_id,post_snapshot_id,intervention_id,data) VALUES(${quote(badComparatorId)},${quote(owner)},'regeno.farm','comparison',${quote(pair.b.snapshotId)},${quote(badComparatorPost)},${quote(pair.i.recordId)},${quote(JSON.stringify({...savedPair,comparatorVersion:'changed-comparator'}))})`);
  await refuse('actual comparator mismatch',dossier(p,{recordId:badComparatorId}));
  const savedIntervention=JSON.parse(pg(`SELECT data FROM audit_validation_records WHERE id=${quote(pair.i.recordId)}`)),extraTargetId=randomUUID(),extraTargetPairId=randomUUID();
  savedIntervention.checkIds.push('og-image-absent:https://regeno.farm/');
  pg(`INSERT INTO audit_validation_records(id,owner,domain,kind,baseline_snapshot_id,data) VALUES(${quote(extraTargetId)},${quote(owner)},'regeno.farm','intervention',${quote(pair.b.snapshotId)},${quote(JSON.stringify(savedIntervention))})`);
  pg(`INSERT INTO audit_validation_records(id,owner,domain,kind,baseline_snapshot_id,post_snapshot_id,intervention_id,data) VALUES(${quote(extraTargetPairId)},${quote(owner)},'regeno.farm','comparison',${quote(pair.b.snapshotId)},${quote(pair.a.snapshotId)},${quote(extraTargetId)},${quote(JSON.stringify(savedPair))})`);
  await refuse('unexpected actual target set',dossier(p,{recordId:extraTargetPairId}));
  const legacyPlan:any=makePlan();delete legacyPlan.controlledFix;const legacyId='operator:'+randomUUID(),legacyDossierId='operator:'+randomUUID(),legacyHash=textHash(JSON.stringify(legacyPlan));
  pg(`INSERT INTO audit_validation_records(id,owner,domain,kind,data) VALUES(${quote(legacyId)},${quote(owner)},'regeno.farm','validation_plan',${quote(JSON.stringify({evaluation:legacyPlan,evaluationSha256:legacyHash}))}), (${quote(legacyDossierId)},${quote(owner)},'regeno.farm','fix_evaluation',${quote(JSON.stringify({evaluation:{...dossier(p,pair.c),planId:legacyId,planSha256:legacyHash},gates:result.gates}))})`);
  const legacySummary=await ctx(()=>storedGateSummary(owner,'regeno.farm'));assert.ok(legacySummary.evaluations.some((e:any)=>e.recordId===legacyDossierId&&e.gates.state==='BLOCKED'));
  assert.equal(pg(`SELECT data->'evaluation'->>'controlledFix' FROM audit_validation_records WHERE id=${quote(legacyId)}`),'');
  proofs.push({name:'immutable legacy count-only stored dossier',state:'BLOCKED',recordId:legacyDossierId});
  writeFileSync(out+'/plan-binding-http-proof.json',JSON.stringify({offlineOnly:true,localPgOnly:true,proofs},null,2));
 }finally{delete process.env.NATIVE_TRACKING_EVALUATOR_SIGNING_SECRET;if(previousSource===undefined)delete process.env.VERCEL_GIT_COMMIT_SHA;else process.env.VERCEL_GIT_COMMIT_SHA=previousSource;}
});
