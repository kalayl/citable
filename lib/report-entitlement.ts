import type {AuditResult} from './types';
import {isStripeConfigured,PRICING_SUMMARY} from './stripe';
import {canAccessFullReport} from './credits';
import {getOrCreateSessionId} from './session-anon';
import {NextRequest} from 'next/server';
export function gateResult(result:AuditResult):AuditResult{
 const top=result.topFixes.slice(0,3);const isTop=(message:string)=>top.some(t=>t.message===message);
 return {...result,categories:result.categories.map(c=>({...c,topFixes:[],issues:c.issues.map(i=>i.severity==='pass'||isTop(i.message)?i:{...i,fix:'',codeExample:undefined,before:undefined,after:undefined,locked:true})})),topFixes:top,locked:true};
}
export async function privateReport(req:Request,result:AuditResult){if(!isStripeConfigured())return result;const {sessionId}=getOrCreateSessionId(new NextRequest(req));return await canAccessFullReport(sessionId,result.domain)?result:{...gateResult(result),pricing:PRICING_SUMMARY};}
