/** Safe fetch provenance. Never contains remote URLs, addresses, bodies or raw error messages. */
export type FetchFailureKind = 'upstream_http' | 'transport' | 'unsafe' | 'timeout' | 'cancelled' | 'response_too_large' | 'redirect_limit' | 'empty_body' | 'asked_to_stay_out' | 'unknown';
export type FetchFailure = {kind:FetchFailureKind;upstreamStatus:number|null;stage:'url'|'dns'|'request'|'redirect'|'audit'|null};
export class FetchFault extends Error {
 constructor(public readonly failure:FetchFailure,message:string){super(message);this.name='FetchFault';}
}
export class AuditFailure extends Error {
 constructor(public readonly failure:FetchFailure){super(failure.kind==='timeout'?'Audit fetch timed out.':'Homepage could not be evaluated.');this.name='AuditFailure';}
}
/** Shared by the HTTP route and deterministic tests. Unexpected exceptions stay HTTP 500. */
export function auditFailureResponse(error:unknown):{status:number;body:{error:string;code:string;failure?:FetchFailure}}{
 if(!(error instanceof AuditFailure))return {status:500,body:{error:'Audit failed',code:'audit_failed'}};
 const failure=error.failure;
 const status=failure.kind==='timeout'?504:failure.kind==='unsafe'||failure.kind==='asked_to_stay_out'?422:failure.kind==='cancelled'?503:502;
 return {status,body:{error:error.message,code:failure.kind==='timeout'?'audit_timeout':'homepage_'+failure.kind,failure}};
}
