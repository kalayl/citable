import { z } from "zod";
import { ProjectSchema } from "./visibility";
import { ConsumerSurface, LocaleSchema, hash, type CollectionInput } from "./collectors/types";
export const MonitoringSchema = z.object({ panel: ProjectSchema, surfaces: z.array(ConsumerSurface).min(1).max(3), locale: LocaleSchema }).superRefine((v,c)=>{if(new Set(v.surfaces).size!==v.surfaces.length)c.addIssue({code:"custom",message:"Duplicate surface"});if(v.panel.prompts.length*v.panel.repeats*v.surfaces.length>60)c.addIssue({code:"custom",message:"Maximum 60 units"});});
export type MonitoringConfig = z.infer<typeof MonitoringSchema>;
export function units(config: MonitoringConfig, at = new Date().toISOString()): CollectionInput[] { return config.surfaces.flatMap(surface=>config.panel.prompts.flatMap(prompt=>Array.from({length:config.panel.repeats},(_,r)=>({surface,prompt:prompt.text,promptVersion:hash(JSON.stringify(prompt)),repeat:r+1,locale:config.locale,requestedAt:at})))); }
const positive = (s: string | undefined, max: number) => s && /^\d+$/.test(s) && Number(s)>0 && Number(s)<=max ? Number(s) : null;
export function monitoringActivation(env:Record<string,string|undefined> = process.env) {
 const dailyUnits=positive(env.MONITORING_DAILY_UNITS,1000),dailyMicros=positive(env.MONITORING_DAILY_MICROS,100_000_000),requestMicros=positive(env.MONITORING_REQUEST_MICROS,1_000_000);
 if(env.MONITORING_ENABLED!=="true" || env.MONITORING_USE_APPROVED!=="true" || env.MONITORING_PARSER_QA_APPROVED!=="true" || !env.BRIGHT_DATA_API_KEY || !dailyUnits || !dailyMicros || !requestMicros) return null;
 return { dailyUnits,dailyMicros,requestMicros,globalConcurrency:Math.min(5,positive(env.MONITORING_CONCURRENCY,5)||1),tenantConcurrency:1 };
}
export function surfaceAvailability(env:Record<string,string|undefined> = process.env) { const active=Boolean(monitoringActivation(env));return ConsumerSurface.options.map(surface=>({surface,status:active&&(surface!=="google_ai_overview"||Boolean(env.BRIGHT_DATA_SERP_ZONE))?"configured_not_verified":"unconfigured",limitation:surface==="google_ai_overview"?"Separate Google SERP AI Overview capture; not AI Mode. Real receipt required.":"Consumer scraper; independent interface language/device control not verified. Real receipt required."})); }
export const KeySchema=z.object({idempotencyKey:z.string().regex(/^[a-zA-Z0-9_-]{8,128}$/)});
