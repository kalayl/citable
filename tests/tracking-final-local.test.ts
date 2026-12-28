import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runAudit} from '../lib/audit';
import {withIntegrationContext} from '../lib/test-integration-context';
import {ownedGateSummary} from '../lib/tracking-gates';
import {upgradeDescriptor} from '../scripts/native-tracking-upgrade';
import {textHash} from '../lib/audit-inputs';
const html='<title>Regeno</title><link rel="canonical"><script type="application/ld+json">{bad}</script><meta property="og:title" content="Regeno">';
test('all eleven actually emitted categories have per-rule observations or explicit UNKNOWN dependency rows',async()=>{
 const result=await withIntegrationContext({owner:'a',email:'a@example.com',databaseName:'citable_monitoring_test_tracking_followup_20261021',execute:async()=>({rows:[]}),auditTransport:async u=>({status:u.endsWith('/')?200:404,finalUrl:u,text:u.endsWith('/')?html:''})},()=>runAudit('https://regeno.farm',{fresh:true,noCache:true,ownedHosts:['regeno.farm','llmscore.io']}));
 assert.equal(result.categories.length,11);
 for(const category of result.categories)for(const issue of category.issues){const rule=issue.evidence?.rule||`${category.key}:emitted:${textHash(issue.message).slice(0,24)}`;const urls=issue.evidence?.sources.map(s=>s.url)||['https://regeno.farm/'];for(const url of urls.length?urls:['https://regeno.farm']){const row=result.trackingEvidence!.checks.find(c=>c.checkId===`${rule}:${url}`);assert.ok(row,category.key+' '+rule+' '+url);if(row.state==='UNKNOWN')assert.ok(row.reasonCodes?.some(reason=>['rule_evaluator_not_implemented','optional_convention_absent','required_input_unknown'].includes(reason)));}}
 assert.equal(result.trackingEvidence!.checks.some(c=>c.checkId.includes('unrepresented-semantic-coverage')),false);
});
test('owned summary exposes separate honest 7/10 5/10 3/10 panels with no invented measured numerators',()=>{const p=ownedGateSummary().pilotOutcomes;assert.equal(p.actualOwnedSites,2);assert.equal(p.observedOwners,0);for(const [key,threshold] of [['accuracyActionability','7/10'],['implementation','5/10'],['payment','3/10']] as const){const g=p[key];assert.equal(g.state,'NOT_ELIGIBLE');assert.equal(g.denominator,10);assert.equal(g.numerator,null);assert.ok(g.threshold.includes(threshold));assert.deepEqual(g.evidenceIds,[]);}});
test('local upgrade descriptor exposes mechanics only not production or semantic proof',()=>{const d=upgradeDescriptor();assert.equal(d.claimLevel,'mechanics_only');assert.equal(d.productionReady,false);assert.equal(d.securitySemantics,'NOT_VALIDATED');assert.equal(d.catalogDeltaSemantics,'NOT_VALIDATED');assert.equal(d.faultAndConcurrencyProof,'NOT_VALIDATED');});
