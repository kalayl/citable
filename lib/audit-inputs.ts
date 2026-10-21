import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
export interface InputReceipt { id:string; consumer:string; requestedUrl:string; finalUrl:string|null; mode:string; status:number|null; startedAt:string; finishedAt:string; evaluatedTextSha256:string|null; outcome:'observed'|'unknown'; failure:string|null }
interface Scope { receipts:InputReceipt[]; hosts?:string[]; calls:number }
const scopes=new AsyncLocalStorage<Scope>(), consumers=new AsyncLocalStorage<string>();
export const textHash=(text:string)=>createHash('sha256').update(text).digest('hex');
export function withAuditInputs<T>(receipts:InputReceipt[],hosts:string[]|undefined,fn:()=>Promise<T>){return scopes.run({receipts,hosts,calls:0},fn);}
export function withInputConsumer<T>(consumer:string,fn:()=>Promise<T>){return consumers.run(consumer,fn);}
export function assertInputHost(url:string){const scope=scopes.getStore();if(scope?.hosts&&!scope.hosts.includes(new URL(url).hostname.toLowerCase().replace(/\.$/,'')))throw new Error('Owned tracking URL scope refused');}
export async function recordInput<T extends {status:number;text:string;finalUrl:string}|{failure:unknown}|null>(url:string,mode:string,fn:()=>Promise<T>):Promise<T>{
 const scope=scopes.getStore();if(!scope)return fn();
 const startedAt=new Date().toISOString(),id=`input-${scope.receipts.length}-${scope.calls++}`;
 const receipt:InputReceipt={id,consumer:consumers.getStore()||'context',requestedUrl:url,finalUrl:null,mode,status:null,startedAt,finishedAt:startedAt,evaluatedTextSha256:null,outcome:'unknown',failure:null};scope.receipts.push(receipt);
 try{assertInputHost(url);if(scope.calls>160)throw new Error('Audit input request cap exceeded');const result=await fn();if(result&&'status'in result){assertInputHost(result.finalUrl);Object.assign(receipt,{status:result.status,finalUrl:result.finalUrl,evaluatedTextSha256:mode==='GET'&&result.status>=200&&result.status<300?textHash(result.text):null,outcome:([200,404,410].includes(result.status)?'observed':'unknown')});}else receipt.failure='transport_or_access_unknown';return result;}
 catch(error){receipt.failure=error instanceof Error?error.name:'unknown';throw error;}finally{receipt.finishedAt=new Date().toISOString();}
}
