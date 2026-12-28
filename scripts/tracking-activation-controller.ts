/** Parent-owned entry library. Both native sessions are opened before NOLOGIN.
 * Recovery retains the surviving migrator if its independent connection fails.
 * Loss of both sessions remains an infrastructure incident, never a role TTL.
 * No remote execution on import and no automatic DDL retry.
 */
import {writeFileSync,readFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {hash,type Target} from './database-operations';
import {NativeSession,baseline,baselineHash,acquireFence,descriptor,reconcile,lit,type NativeTools,type ActivationApproval,type Baseline} from './tracking-activation-native';
import {sessionPin,restoreReviewedLogins,disableReviewedLogins,type SessionPin} from './tracking-activation-fence';
import {fullBackupHeld,fullRestoreVerify} from './tracking-activation-recovery';
import {finalizeAndApplyHeld} from './tracking-activation-proof-orchestration';
type ExactRecoveryContext={approval:ActivationApproval;descriptor:ReturnType<typeof descriptor>};
export interface RecoveryReceipt {reason:string;loginRestored:boolean;noAutomaticDdlRetry:true;path?:'recovery'|'surviving-migrator';reconciliation?:{state:string;safeToRetry:boolean};recoveryConnectionFailed?:boolean;blocker?:string;at:string}
/** Incident owns live sessions. Caller must keep custody until exact restoration
 * is verified or hand it to its existing operator/provider incident responder. */
export class ActivationRecoveryIncident extends Error {
 constructor(readonly activation:string|null,readonly recovery:RecoveryReceipt,readonly retained:{migrator:NativeSession;recovery:NativeSession;guard:Awaited<ReturnType<typeof armRecovery>>},readonly operationError?:unknown){super('Activation recovery incomplete; retain surviving sessions and original LOGIN recovery custody; no automatic DDL retry');}
}
export async function armRecovery(migrator:NativeSession,recovery:NativeSession,originalLogins:{name:string;originalLogin:boolean}[],expiresAt:string,output:string,exactContext?:()=>ExactRecoveryContext|undefined){
 const controlSessions=[await sessionPin(migrator),await sessionPin(recovery)];
 const expiry=Date.parse(expiresAt);
 if(controlSessions[0].pid===controlSessions[1].pid||controlSessions.some(p=>p.role!==controlSessions[0].role||p.database!==controlSessions[0].database)||!originalLogins.length||new Set(originalLogins.map(r=>r.name)).size!==originalLogins.length||originalLogins.some(r=>['cloud_admin','neon_service'].includes(r.name))||!Number.isFinite(expiry)||expiry<=Date.now()||expiry>Date.now()+3600000)throw Error('Independent bounded CUSTOMER recovery required');
 const evidence={version:1,expiresAt,controlSessions,originalLogins,recoveryProcessHeld:true,intervalMs:250,maximumRecoveryRequestMs:10000,restoresPasswords:false};
 // Persist before scheduling: setup failure cannot leave an unowned timer.
 writeFileSync(output,JSON.stringify(evidence,null,2)+'\n',{mode:0o600,flag:'wx'});
 let stopped=false,busy=false,restored=false,outcome:string|undefined,inflight:Promise<RecoveryReceipt>|undefined;
 let settle!:(v:RecoveryReceipt)=>void;
 const completion=new Promise<RecoveryReceipt>(resolve=>{settle=resolve;});
 const pinWhere=`pid=${controlSessions[0].pid} AND backend_start=${lit(controlSessions[0].backendStart)}::timestamptz`;
 const bounded=(s:NativeSession):NativeSession=>({request:(sql:string)=>s.request(sql,10000)} as NativeSession);
 async function recoverUsing(s:NativeSession,path:'recovery'|'surviving-migrator',reason:string):Promise<RecoveryReceipt>{
  // Only an unresolved/aborted migrator may be terminated. Acknowledged COMMIT
  // is already terminal, and exact cleanup never kills the healthy session.
  if(path==='recovery'&&outcome!=='COMMITTED_MATCH'&&outcome!=='POSTCOMMIT_INCIDENT')await s.request(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE ${pinWhere}`,10000);
  // Fallback must end any surviving transaction before readback or ALTER ROLE.
  // ROLLBACK cannot undo an already committed transaction or replay its DDL.
  await s.request('ROLLBACK;',10000);
  const context=exactContext?.();
  let reconciliation:RecoveryReceipt['reconciliation'];
  if(context){
   await s.request('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;',10000);
   try{
    reconciliation=await reconcile(bounded(s),context.approval,context.descriptor);
    if(reconciliation.state==='NOT_APPLIED'&&baselineHash(await baseline(bounded(s)))!==context.approval.baselineSha256)throw Error('Unapplied baseline differs from exact authorization');
   }finally{await s.request('ROLLBACK;',10000);}
   if(!['COMMITTED_MATCH','NOT_APPLIED'].includes(reconciliation.state))throw Error('Exact ledger/catalog reconciliation requires incident custody');
  }else if(outcome==='UNKNOWN'||outcome==='POSTCOMMIT_INCIDENT')throw Error('Exact authorization/descriptor unavailable for unresolved outcome');
  // Do not release customer writer LOGIN until exact UNKNOWN reconciliation.
  await restoreReviewedLogins(bounded(s),originalLogins);
  const actual=JSON.parse(await s.request(`SELECT coalesce(jsonb_agg(jsonb_build_object('name',rolname,'originalLogin',rolcanlogin) ORDER BY rolname),'[]') FROM pg_roles WHERE rolname=ANY(ARRAY[${originalLogins.map(r=>lit(r.name)).join(',')}]::text[])`,10000));
  if(JSON.stringify(actual)!==JSON.stringify([...originalLogins].sort((a,b)=>a.name.localeCompare(b.name))))throw Error('Original LOGIN restoration not confirmed');
  restored=true;
  return {reason,loginRestored:true,path,reconciliation,noAutomaticDdlRetry:true,at:new Date().toISOString()};
 }
 function recover(reason:string):Promise<RecoveryReceipt>{
  if(inflight)return inflight;
  stopped=true;clearInterval(timer);
  inflight=(async()=>{
   let receipt:RecoveryReceipt;
   try{receipt=await recoverUsing(recovery,'recovery',reason);}catch{
    try{receipt={...await recoverUsing(migrator,'surviving-migrator',reason),recoveryConnectionFailed:true};}catch{receipt={reason,loginRestored:false,noAutomaticDdlRetry:true,blocker:'Neither retained path completed rollback/exact reconciliation/confirmed original LOGIN restoration; retain surviving sessions and existing operator/provider recovery custody; no password changes',at:new Date().toISOString()};}
   }
   try{writeFileSync(output+'.recovered.json',JSON.stringify({...receipt,originalLogins,controlSessions},null,2)+'\n',{mode:0o600,flag:'wx'});}catch{receipt={...receipt,blocker:'Recovery receipt persistence failed; database restoration status retained in returned result'};}
   settle(receipt);return receipt;
  })();return inflight;
 }
 const timer=setInterval(async()=>{
  if(stopped||busy)return;busy=true;
  try{const exists=await recovery.request(`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE ${pinWhere})`,10000);if(exists!=='t'||Date.now()>=expiry)await recover(exists!=='t'?'migrator-disconnected':'expiry');}catch{await recover('controller-monitor-failed');}finally{busy=false;}
 },250);
 return {controlSessions,completion,evidenceSha256:hash(readFileSync(output)),async restore(activationOutcome?:string){outcome=activationOutcome;stopped=true;clearInterval(timer);while(busy)await new Promise(r=>setTimeout(r,25));return recover('explicit-outcome-handling');},disarm(){if(!restored)throw Error('Cannot disarm before confirmed LOGIN restoration; retain incident custody');stopped=true;clearInterval(timer);}};
}
/** Complete ordered custody runner. Independent review is a caller callback,
 * not generated approval. Provider roles are never altered. */
export async function runParentActivation(input:{target:Target;backupConnection:Target;restore:Target;tools:NativeTools;customerRoles:string[];expiresAt:string;directory:string;mappingFile:string;roleSqlFile:string;appRole:string;signingKey:string;reviewFreshProof:(facts:{baselineFile:string;backupFile:string;restoreProofFile:string;recoveryArmedFile:string;controlSessions:SessionPin[];originalLogins:{name:string;originalLogin:boolean}[];descriptor:ReturnType<typeof descriptor>;operationStartedAt:string})=>Promise<{reviewFile:string;fenceFile:string;expectedPostFile:string}>}){
 mkdirSync(input.directory,{recursive:true,mode:0o700});
 const operationStartedAt=new Date().toISOString(),s=new NativeSession(input.target,input.tools.psql),r=new NativeSession(input.target,input.tools.psql);
 let guard:Awaited<ReturnType<typeof armRecovery>>|undefined,activation:string|null=null,operationError:unknown,b:Baseline|undefined;
 const authorizationFile=resolve(input.directory,'apply','authorization.json');
 // Never recycle an authorization left by a previous run.
 if(existsSync(authorizationFile)){s.close();r.close();throw Error('Fresh activation directory required');}
 const exactContext=():ExactRecoveryContext|undefined=>{
  if(!existsSync(authorizationFile))return undefined;
  const approval=JSON.parse(readFileSync(authorizationFile,'utf8')) as ActivationApproval,d=descriptor(input.roleSqlFile);
  // Recovery may run at/after the approved expiry. Validate the original
  // signature and issuance bounds at issuance time; this never authorizes DDL
  // after expiry, it only reconciles and restores original LOGIN.
  const issued=Date.parse(approval.createdAt),expiry=Date.parse(approval.expiresAt);
  if(!Number.isFinite(issued)||!Number.isFinite(expiry)||issued>Date.now()||issued<Date.parse(operationStartedAt)||expiry<=issued||expiry>issued+3600000)throw Error('Invalid recovery authorization issuance');
  const {signature,...payload}=approval,expected=createHmac('sha256',input.signingKey).update(JSON.stringify(payload)).digest(),actual=Buffer.from(signature,'hex');
  if(input.signingKey.length<32||actual.length!==expected.length||!timingSafeEqual(actual,expected)||approval.targetFingerprint!==input.target.fingerprint||approval.descriptorSha256!==hash(JSON.stringify(d)))throw Error('Exact recovery authorization signature/target/descriptor mismatch');
  if(!b||approval.baselineSha256!==baselineHash(b))throw Error('Recovery authorization not bound to this runner baseline');
  return {approval,descriptor:d};
 };
 try{
  await s.frontendTransport();await r.frontendTransport();
  const originalLogins=JSON.parse(await r.request(`SELECT coalesce(jsonb_agg(jsonb_build_object('name',rolname,'originalLogin',rolcanlogin) ORDER BY rolname),'[]') FROM pg_roles WHERE rolname=ANY(ARRAY[${input.customerRoles.map(lit).join(',')}]::text[])`));
  if(originalLogins.length!==input.customerRoles.length)throw Error('Exact original customer role set required');
  const armedFile=resolve(input.directory,'recovery-armed.json');
  guard=await armRecovery(s,r,originalLogins,input.expiresAt,armedFile,exactContext);
  await disableReviewedLogins(r,input.customerRoles,guard.controlSessions[0].pid,input.expiresAt,guard.controlSessions);
  b=await baseline(s);await acquireFence(s,b,input.expiresAt);
  const backupDir=resolve(input.directory,'full-backup');
  await fullBackupHeld(s,input.target,input.tools,backupDir,b,input.backupConnection);
  const restoreDir=resolve(input.directory,'full-restore');
  await fullRestoreVerify(input.target,input.restore,input.tools,backupDir,resolve(backupDir,'roles-full.json'),restoreDir,input.mappingFile);
  const facts={baselineFile:resolve(backupDir,'baseline.json'),backupFile:resolve(backupDir,'database.dump'),restoreProofFile:resolve(restoreDir,'restore-proof.json'),recoveryArmedFile:armedFile,controlSessions:guard.controlSessions,originalLogins,descriptor:descriptor(input.roleSqlFile),operationStartedAt};
  const reviewed=await input.reviewFreshProof(facts);
  activation=await finalizeAndApplyHeld({...reviewed,session:s,target:input.target,roleSqlFile:input.roleSqlFile,backupFile:facts.backupFile,restoreProofFile:facts.restoreProofFile,operationStartedAt,expiresAt:input.expiresAt,appRole:input.appRole,operatorRole:b.identity.role,signingKey:input.signingKey,receiptDirectory:resolve(input.directory,'apply')});
 }catch(e){operationError=e;}
 if(guard){
  const recovery=await guard.restore(activation??undefined);
  if(!recovery.loginRestored)throw new ActivationRecoveryIncident(activation,recovery,{migrator:s,recovery:r,guard},operationError);
  guard.disarm();s.close();r.close();
  if(operationError)throw operationError;
  return {activation,recovery};
 }
 try{await s.request('ROLLBACK;',10000);}catch{}s.close();r.close();
 throw operationError??Error('Activation did not arm');
}
