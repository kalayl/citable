/** Explicit isolated PG18 controller regression, no remote targets or auto-import execution. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHmac,randomUUID} from 'node:crypto';
import {hash,type Target} from './database-operations';
import {NativeSession,baseline,baselineHash,descriptor,ident,lit,approvalPayload,type ActivationApproval} from './tracking-activation-native';
import {armRecovery} from './tracking-activation-controller';
const psql='/opt/llmscore-pg18/usr/lib/postgresql/18/bin/psql';
const local=(name:string):Target=>({kind:'test',localDb:name,fingerprint:hash(`local-peer:${name}:postgres`)});
export async function controllerLocal(output:string){
 mkdirSync(output,{recursive:true,mode:0o700});
 const admin=new NativeSession(local('citable_activation18_test_followup'),psql),receipts:unknown[]=[];
 const role='citable_controller_followup_customer',originalNoLogin='citable_controller_followup_group';
 const key='local-regression-fixture-not-execution-approval';
 const roleFile=resolve(output,'fixture-role.sql');writeFileSync(roleFile,'-- isolated controller mechanics fixture, no role grants\n',{mode:0o600});
 try{
  assert.equal(Math.floor(Number(await admin.request("SELECT current_setting('server_version_num')"))/10000),18);
  await admin.request(`CREATE ROLE ${ident(role)} LOGIN; CREATE ROLE ${ident(originalNoLogin)} NOLOGIN;`);
  for(const mode of ['known-commit','lost-ack','recovery-death-rollback','recovery-death-commit','migrator-death-rollback','expiry-rollback','both-dead'] as const){
   const name='citable_activation18_test_controller_'+mode.replace(/-/g,'_');
   await admin.request(`CREATE DATABASE ${ident(name)} TEMPLATE template0;`);
   const target=local(name),s=new NativeSession(target,psql),r=new NativeSession(target,psql),inspect=new NativeSession(target,psql);
   let g:Awaited<ReturnType<typeof armRecovery>>|undefined;
   try{
    // Minimal actual ledger table uses exactly the operational reconciliation fields.
    await s.request(`CREATE TABLE public.controller_rollback_probe(id text);`);
    let context:{approval:ActivationApproval;descriptor:ReturnType<typeof descriptor>}|undefined;
    const expiry=new Date(Date.now()+(mode==='expiry-rollback'?1300:60000)).toISOString();
    g=await armRecovery(s,r,[{name:role,originalLogin:true},{name:originalNoLogin,originalLogin:false}],expiry,resolve(output,mode+'-armed.json'),()=>context);
    // Trusted local postgres only. Never a hosted customer/provider bypass.
    await r.request(`ALTER ROLE ${ident(role)} NOLOGIN;`);
    const before=await baseline(s),d=descriptor(roleFile);
    const a:ActivationApproval={id:'activation:'+randomUUID(),targetFingerprint:target.fingerprint,descriptorSha256:hash(JSON.stringify(d)),baselineSha256:baselineHash(before),postCatalogSha256:before.catalogSha256,reviewSha256:hash('local-only-review'),fenceEvidenceSha256:hash('local-only-fence'),restoreProofSha256:hash('local-only-restore'),backupSha256:hash('local-only-backup'),createdAt:new Date().toISOString(),expiresAt:expiry,appRole:'citable_tracking_app_controller_fixture',operatorRole:'postgres',signature:''};
    a.signature=createHmac('sha256',key).update(approvalPayload(a)).digest('hex');context={approval:a,descriptor:d};
    const committed=['known-commit','lost-ack','recovery-death-commit'].includes(mode);
    await s.request('BEGIN; INSERT INTO public.controller_rollback_probe VALUES(\'held\'); SELECT pg_advisory_xact_lock(469985);');
    if(committed){
     const fields=['id','ddl_sha256','descriptor_sha256','backup_sha256','restore_proof_sha256','target_fingerprint','authorization_id','baseline_sha256','security_proof_sha256','review_sha256'];
     const values=['native-tracking-v1',d.ddlSha256,a.descriptorSha256,a.backupSha256,a.restoreProofSha256,a.targetFingerprint,a.id,a.baselineSha256,a.postCatalogSha256,a.reviewSha256];
     await s.request(`CREATE TABLE public.audit_native_upgrade_ledger(id text PRIMARY KEY,ddl_sha256 text,descriptor_sha256 text,backup_sha256 text,restore_proof_sha256 text,target_fingerprint text,authorization_id text,baseline_sha256 text,security_proof_sha256 text,review_sha256 text,applied_at timestamptz);`);
     a.postCatalogSha256=(await baseline(s)).catalogSha256;a.signature=createHmac('sha256',key).update(approvalPayload(a)).digest('hex');values[8]=a.postCatalogSha256;
     await s.request(`INSERT INTO public.audit_native_upgrade_ledger(${fields.join(',')},applied_at) VALUES(${values.map(lit).join(',')},now());`);
     if(mode==='lost-ack'){
      // Actual COMMIT executes; intentionally discard its response at the
      // transport seam and terminate that pinned backend after observer sees it.
      const request=s.request.bind(s);s.request=async(sql,ms)=>{const response=await request(sql,ms);if(sql==='COMMIT;'){await inspect.request(`SELECT pg_terminate_backend(${g!.controlSessions[0].pid});`);throw Error('injected lost COMMIT response');}return response;};
      await assert.rejects(s.request('COMMIT;',10000));
      assert.equal(await inspect.request('SELECT count(*) FROM public.audit_native_upgrade_ledger'),'1');
     }else await s.request('COMMIT;',10000);
    }
    if(mode==='recovery-death-rollback'||mode==='recovery-death-commit'||mode==='both-dead')await inspect.request(`SELECT pg_terminate_backend(${g.controlSessions[1].pid});`);
    if(mode==='migrator-death-rollback'||mode==='both-dead')await inspect.request(`SELECT pg_terminate_backend(${g.controlSessions[0].pid});`);
    const receipt=mode==='expiry-rollback'||mode==='migrator-death-rollback'||mode==='recovery-death-rollback'?await g.completion:await g.restore(mode==='lost-ack'?'UNKNOWN':committed?'COMMITTED_MATCH':undefined);
    if(mode==='both-dead'){
     assert.equal(receipt.loginRestored,false);assert.throws(()=>g!.disarm());
     assert.equal(await inspect.request(`SELECT rolcanlogin FROM pg_roles WHERE rolname=${lit(role)}`),'f');
     // Explicit local incident responder, not controller success or remote permission.
     await inspect.request(`ALTER ROLE ${ident(role)} LOGIN;`);
    }else{
     assert.equal(receipt.loginRestored,true);g.disarm();
     assert.equal(await inspect.request(`SELECT rolcanlogin FROM pg_roles WHERE rolname=${lit(role)}`),'t');
     assert.equal(await inspect.request(`SELECT rolcanlogin FROM pg_roles WHERE rolname=${lit(originalNoLogin)}`),'f');
     assert.equal(receipt.reconciliation?.state,committed?'COMMITTED_MATCH':'NOT_APPLIED');
     assert.equal(await inspect.request('SELECT count(*) FROM public.controller_rollback_probe'),committed?'1':'0');
     assert.equal(await inspect.request(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE pid=${g.controlSessions[0].pid})`),['known-commit','recovery-death-commit','recovery-death-rollback'].includes(mode)?'t':'f');
     if(mode.startsWith('recovery-death'))assert.equal(receipt.path,'surviving-migrator');
    }
    receipts.push({mode,actualPG18:true,targetFingerprint:target.fingerprint,controllerSourceSha256:hash(readFileSync('scripts/tracking-activation-controller.ts')),descriptorSha256:a.descriptorSha256,authorization:a,recovery:receipt,commitResponseIntentionallyLost:mode==='lost-ack',syntheticLocalLedgerNotFullActivation:true,remoteAcceptance:false});
   }finally{s.close();r.close();inspect.close();await admin.request(`DROP DATABASE ${ident(name)} WITH (FORCE);`);}
  }
  writeFileSync(resolve(output,'actual-pg18-controller-results.json'),JSON.stringify({actualPG18:true,serverVersion:await admin.request("SELECT current_setting('server_version_num')"),cases:receipts,scope:'isolated port55438 synthetic controller mechanics only; no hosted/provider mutations; no final activation approval'},null,2)+'\n',{mode:0o600});
 }finally{await admin.request(`DROP ROLE IF EXISTS ${ident(role)}; DROP ROLE IF EXISTS ${ident(originalNoLogin)};`).catch(()=>{});admin.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const output=process.argv[2];if(!output)throw Error('Explicit local evidence output required');controllerLocal(output).catch(e=>{console.error(e);process.exitCode=1;});}
