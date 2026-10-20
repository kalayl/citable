import {test} from 'node:test';import assert from 'node:assert/strict';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
const run=promisify(execFile),db=process.env.TEST_MONITORING_DB;const enabled=Boolean(db);async function pg(sql:string){const {stdout}=await run('/usr/sbin/runuser',['-u','postgres','--','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-d',db!,'-c',sql]);return stdout.trim();}
const snapshot='{"panel":{"brand":"Example"}}',unit='[{"surface":"chatgpt_search","promptVersion":"v1","repeat":1}]',caps='{"requestMicros":100,"dailyUnits":3,"dailyMicros":300}';
const enqueue=(id:string,key:string,owner='a',project='p-a')=>`SELECT * FROM monitoring_enqueue('${id}','${project}','${owner}','${key}','${snapshot}','${unit}','${caps}')`;
test('local isolated PostgreSQL: atomic tenancy, replay and three budget scopes',{skip:!enabled},async()=>{
 assert.match(db!,/^citable_monitoring_test_/,'destructive test only runs in named isolated database');await pg("TRUNCATE visibility_projects,monitoring_budgets CASCADE;INSERT INTO visibility_projects(id,owner,config) VALUES('p-a','a','{}'),('p-b','b','{}')");
 assert.equal(await pg(enqueue('wrong','wrong','b')),'');const same=await Promise.all(Array.from({length:8},(_,n)=>pg(enqueue(`same-${n}`,'same'))));assert.equal(new Set(same).size,1);assert.equal(await pg('SELECT sum(units) FROM monitoring_budgets'),'3');
 const panels=await Promise.all(Array.from({length:5},(_,n)=>pg(enqueue(`other-${n}`,`other-${n}`))));assert.equal(panels.filter(x=>x.endsWith('|queued')).length,2);assert.equal(await pg('SELECT sum(units) FROM monitoring_budgets'),'9');assert.equal(await pg('SELECT count(*) FROM monitoring_runs'),'3');
 assert.equal(await pg("SELECT count(*) FROM monitoring_runs WHERE owner='b' AND project_id='p-a'"),'0');
});
test('local isolated PostgreSQL: exclusive claims, uncertain submission and evidence immutability',{skip:!enabled},async()=>{
 const claims=await Promise.all(Array.from({length:5},(_,n)=>pg(`SELECT id FROM monitoring_claim('lease-${n}',1,1)`)));assert.equal(claims.filter(Boolean).length,1);const job=claims.find(Boolean)!;
 await pg(`UPDATE monitoring_jobs SET status='submitting',lease_until=now()-interval '1 minute' WHERE id='${job}'`);await pg("SELECT id FROM monitoring_claim('recovery',1,1)");assert.equal(await pg(`SELECT status FROM monitoring_jobs WHERE id='${job}'`),'uncertain_submission');
 await pg(`INSERT INTO monitoring_evidence(job_id,run_id,project_id,owner,observation,raw,raw_sha256,parser_version) SELECT id,run_id,project_id,owner,'{}','{}',repeat('a',64),'v1' FROM monitoring_jobs WHERE id='${job}'`);
 await assert.rejects(pg(`UPDATE monitoring_evidence SET raw='tampered' WHERE job_id='${job}'`));await assert.rejects(pg("UPDATE monitoring_runs SET snapshot='{}'"));
 await assert.rejects(pg("INSERT INTO monitoring_jobs(id,run_id,project_id,owner,input,surface) SELECT 'cross',id,project_id,'b','{}','chatgpt_search' FROM monitoring_runs LIMIT 1"));
});
