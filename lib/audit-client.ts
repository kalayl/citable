/** Shared Node TypeScript API client for CLI and stdio MCP. No local audit fallback. */
import {safeUrl} from './safety';
import {validateFrozenPanel} from './audit-panel';
import {CATEGORY_KEYS,validateAuditResponse,type CategoryKey} from './audit-contract';
import type {AuditResult,CategoryResult,Issue} from './types';
export {CATEGORY_KEYS,type CategoryKey} from './audit-contract';
export type {AuditResult,CategoryResult,Issue} from './types';
export type AuditErrorCode='invalid_input'|'api_unavailable'|'rate_limited'|'audit_temporarily_unavailable'|'http_error'|'invalid_response'|'response_too_large'|'timeout'|'cancelled'|'issue_not_found';
export class AuditClientError extends Error {
 constructor(public readonly code:AuditErrorCode,message:string,public readonly status?:number,public readonly retryAfterSeconds?:number,public readonly retryAt?:number,public readonly apiCode?:string){super(message);this.name='AuditClientError';}
 toJSON(){return {error:this.message,code:this.code,...(this.status===undefined?{}:{status:this.status}),...(this.retryAfterSeconds===undefined?{}:{retryAfterSeconds:this.retryAfterSeconds}),...(this.retryAt===undefined?{}:{retryAt:this.retryAt}),...(this.apiCode?{apiCode:this.apiCode}:{})};}
}
export function auditError(error:unknown):AuditClientError{return error instanceof AuditClientError?error:new AuditClientError('api_unavailable','Could not reach the configured LLMScore API. No local fallback was attempted.');}
export type AuditRequest={url:string;fresh?:boolean;panelUrls?:string[]};
export type RequestOptions={signal?:AbortSignal};
export type ClientOptions={baseUrl?:string;timeoutMs?:number;maxResponseBytes?:number;fetch?:typeof fetch};
export type CategoryAudit={measurement?:AuditResult['measurement'];legacyScore?:AuditResult['legacyScore'];domain:string;url:string;crawledAt:string;pagesCrawled:number;methodology?:AuditResult['methodology'];locked?:boolean;pricing?:unknown;category:CategoryResult};
export type FixDetails=Omit<CategoryAudit,'category'>&{category:CategoryKey;issueIndex:number;recommendationOnly:true;issue:Issue};
function invalid(message:string):never{throw new AuditClientError('invalid_input',message);}
export function normalizeAuditRequest(input:string|AuditRequest):AuditRequest{
 const request=typeof input==='string'?{url:input}:input;
 if(!request||Object.keys(request).some(k=>!['url','fresh','panelUrls'].includes(k))||(request.fresh!==undefined&&typeof request.fresh!=='boolean'))invalid('Expected { url, fresh?, panelUrls? }.');
 try{const url=safeUrl(request.url).origin;if(request.panelUrls!==undefined){if(!Array.isArray(request.panelUrls))invalid('panelUrls must be an array.');validateFrozenPanel(url,request.panelUrls);}return {url,...(request.fresh===undefined?{}:{fresh:request.fresh}),...(request.panelUrls===undefined?{}:{panelUrls:request.panelUrls})};}catch{return invalid('Use a public HTTP(S) URL and 1-10 unique canonical same-origin panel URLs, homepage first ending in /.');}
}
function categoryKey(category:string):CategoryKey{if(!(CATEGORY_KEYS as readonly string[]).includes(category))invalid('Unknown category. Choose: '+CATEGORY_KEYS.join(', '));return category as CategoryKey;}
function provenance(full:AuditResult):Omit<CategoryAudit,'category'>{return {...(full.measurement===undefined?{}:{measurement:full.measurement}),...(full.legacyScore===undefined?{}:{legacyScore:full.legacyScore}),domain:full.domain,url:full.url,crawledAt:full.crawledAt,pagesCrawled:full.pagesCrawled,...(full.methodology===undefined?{}:{methodology:full.methodology}),...(full.locked===undefined?{}:{locked:full.locked}),...(full.pricing===undefined?{}:{pricing:full.pricing})};}
export function selectCategory(full:AuditResult,category:CategoryKey):CategoryAudit{const key=categoryKey(category),match=full.categories.find(c=>c.key===key);if(!match)throw new AuditClientError('invalid_response','API response is missing category '+key+'.');return {...provenance(full),category:match};}
export function selectFix(full:AuditResult,category:CategoryKey,issueIndex:number):FixDetails{categoryKey(category);if(!Number.isSafeInteger(issueIndex)||issueIndex<0)invalid('issueIndex must be a non-negative safe integer.');const issue=selectCategory(full,category).category.issues[issueIndex];if(!issue)throw new AuditClientError('issue_not_found','No issue at index '+issueIndex+' for category '+category+'.');return {...provenance(full),category,issueIndex,recommendationOnly:true,issue};}
/** Body reads must obey the deadline even for injected transports that ignore AbortSignal. */
async function readChunk(reader:ReadableStreamDefaultReader<Uint8Array>,signal:AbortSignal):Promise<ReadableStreamReadResult<Uint8Array>>{
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const abort=()=>{void reader.cancel().catch(()=>{});reject(signal.reason);};
  signal.addEventListener('abort',abort,{once:true});
  reader.read().then(value=>{signal.removeEventListener('abort',abort);resolve(value);},error=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}
export class AuditClient{
 private readonly endpoint:string;private readonly timeoutMs:number;private readonly maxBytes:number;private readonly fetcher:typeof fetch;
 constructor(options:ClientOptions={}){
  const base=options.baseUrl??process.env.LLMSCORE_API_URL??'http://localhost:3000';
  try{const u=new URL(base);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||u.pathname!=='/')invalid('API base must be an HTTP(S) origin without credentials, path, query or fragment.');this.endpoint=u.origin+'/api/audit';}catch{invalid('API base must be an HTTP(S) origin without credentials, path, query or fragment.');}
  this.timeoutMs=options.timeoutMs??60000;this.maxBytes=options.maxResponseBytes??2*1024*1024;
  if(!Number.isInteger(this.timeoutMs)||this.timeoutMs<1||this.timeoutMs>120000||!Number.isInteger(this.maxBytes)||this.maxBytes<1||this.maxBytes>8*1024*1024)invalid('Timeout must be 1-120000 ms; response cap 1-8388608 bytes.');this.fetcher=options.fetch??fetch;
 }
 async audit(input:string|AuditRequest,options:RequestOptions={}):Promise<AuditResult>{
  const body=normalizeAuditRequest(input),controller=new AbortController();let timedOut=false;
  const cancel=()=>controller.abort();if(options.signal?.aborted)throw new AuditClientError('cancelled','Audit request cancelled.');options.signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},this.timeoutMs);
  try{
   const response=await this.fetcher(this.endpoint,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(body),signal:controller.signal,redirect:'error',credentials:'omit'});
   if(Number(response.headers.get('content-length'))>this.maxBytes){void response.body?.cancel().catch(()=>{});throw new AuditClientError('response_too_large','API response exceeded the configured byte limit.',response.status);}
   const reader=response.body?.getReader();let bytes=0;const chunks:Uint8Array[]=[];
   if(reader){try{while(true){controller.signal.throwIfAborted();const {done,value}=await readChunk(reader,controller.signal);if(done)break;bytes+=value.byteLength;if(bytes>this.maxBytes){void reader.cancel().catch(()=>{});throw new AuditClientError('response_too_large','API response exceeded the configured byte limit.',response.status);}chunks.push(value);}}finally{reader.releaseLock();}}
   controller.signal.throwIfAborted();let payload:unknown;
   try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{if(response.ok)throw new AuditClientError('invalid_response','API returned invalid JSON.',response.status);}
   if(!response.ok){
    const data=payload&&typeof payload==='object'?payload as Record<string,unknown>:{};
    const header=response.headers.get('retry-after');
    const headerSeconds=header&&/^\d+$/.test(header)?Number(header):header&&Number.isFinite(Date.parse(header))?Math.max(0,Math.ceil((Date.parse(header)-Date.now())/1000)):undefined;
    const seconds=headerSeconds??(typeof data.retryAfterSeconds==='number'&&Number.isFinite(data.retryAfterSeconds)&&data.retryAfterSeconds>=0?data.retryAfterSeconds:undefined);
    const retryAt=typeof data.retryAt==='number'&&Number.isFinite(data.retryAt)?data.retryAt:typeof data.retryAfter==='number'&&Number.isFinite(data.retryAfter)?data.retryAfter:undefined;
    const code=response.status===429?'rate_limited':response.status===503?'audit_temporarily_unavailable':'http_error';
    // Do not echo private URLs, HTML, arbitrary server errors or credentials.
    throw new AuditClientError(code,response.status===429?'Too many audits. Wait before retrying.':response.status===503?'Audits are temporarily unavailable.':'LLMScore API returned HTTP '+response.status+'.',response.status,seconds,retryAt,typeof data.code==='string'&&/^[a-z_]{1,64}$/.test(data.code)?data.code:undefined);
   }
   try{return validateAuditResponse(payload);}catch{throw new AuditClientError('invalid_response','API response did not match the 11-category audit contract.',response.status);}
  }catch(error){if(timedOut)throw new AuditClientError('timeout','Audit request timed out.');if(options.signal?.aborted)throw new AuditClientError('cancelled','Audit request cancelled.');throw auditError(error);}finally{clearTimeout(timer);options.signal?.removeEventListener('abort',cancel);}
 }
 async category(input:string|AuditRequest,category:CategoryKey,options:RequestOptions={}):Promise<CategoryAudit>{categoryKey(category);return selectCategory(await this.audit(input,options),category);}
 async fix(input:string|AuditRequest,category:CategoryKey,issueIndex:number,options:RequestOptions={}):Promise<FixDetails>{categoryKey(category);if(!Number.isSafeInteger(issueIndex)||issueIndex<0)invalid('issueIndex must be a non-negative safe integer.');return selectFix(await this.audit(input,options),category,issueIndex);}
}
