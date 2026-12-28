import {AsyncLocalStorage} from 'node:async_hooks';import type {SQL} from 'drizzle-orm';
export interface IntegrationContext {owner:string;email:string;databaseName:string;execute:(query:SQL)=>Promise<{rows:Record<string,unknown>[]}>;auditTransport?:(url:string,method:string)=>Promise<{status:number;text:string;finalUrl:string}>}
const context=new AsyncLocalStorage<IntegrationContext>();
/** Internal test-only injection, never configurable via HTTP or production environment. */
export function withIntegrationContext<T>(value:IntegrationContext,fn:()=>Promise<T>){if(process.env.NODE_ENV!=='test'||!/^citable_monitoring_test_[a-z0-9_]+$/.test(value.databaseName))throw new Error('Isolated test context required');return context.run(value,fn);}
export function integrationContext(){return process.env.NODE_ENV==='test'?context.getStore():undefined;}
