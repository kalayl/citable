/** Compatibility facade. The shared API client owns execution. */
import {AuditClient,type CategoryKey} from '../lib/audit-client';
export * from '../lib/audit-client';
export const runFullAudit=(url:string)=>new AuditClient().audit(url);
export const runCategoryAudit=(url:string,category:CategoryKey)=>new AuditClient().category(url,category);
