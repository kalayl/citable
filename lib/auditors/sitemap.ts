import { CategoryResult, CrawlContext, Issue } from "../types";
import { headCheck, matchAll } from "../http";
import { finalize } from "./util";

/** Bounded live status samples; failed discovery is not confirmed absence. */
export async function auditSitemap(ctx: CrawlContext, check:typeof headCheck=headCheck): Promise<CategoryResult> {
  const issues: Issue[] = [];
  let score = 100;
  if (ctx.sitemapUrls.length === 0) return finalize("Sitemap completeness", "sitemap", 0, [{severity:"warning",optional:true,message:"No sitemap page URLs were observed in bounded discovery; file absence and indexable coverage are unverified",fix:"Inspect actual sitemap HTTP/content evidence before claiming absence or proposing creation. Discovery can be unavailable, empty, indexed or outside the sampled scope."}]);
  issues.push({severity:"pass",message:`Sitemap discovery contains ${ctx.sitemapUrls.length} URL${ctx.sitemapUrls.length>1?'s':''}; completeness is unverified`,fix:""});
  const sample=ctx.sitemapUrls.slice(0,8);
  const statuses=await Promise.all(sample.map(u=>check(u)));
  const missing=sample.filter((_,i)=>[404,410].includes(statuses[i]));
  const unknown=sample.filter((_,i)=>![200,404,410].includes(statuses[i])&&!(statuses[i]>=300&&statuses[i]<400));
  const redirects=sample.filter((_,i)=>statuses[i]>=300&&statuses[i]<400);
  const observedAt=new Date().toISOString();
  const evidence=(urls:string[],confidence:'observed'|'unknown'):NonNullable<Issue['evidence']>=>({rule:'sitemap-entry-status',scope:'bounded-url-status',confidence,sources:urls.map(url=>({url,status:statuses[sample.indexOf(url)]||null,observedAt}))});
  if(missing.length){score-=Math.min(40,missing.length*12);issues.push({severity:"critical",message:`${missing.length}/${sample.length} sampled sitemap URLs returned 404/410`,evidence:evidence(missing,'observed'),fix:"Review confirmed missing URL destinations and intended canonical alternatives before updating sitemap entries; do not remove access-restricted or transiently unavailable URLs as dead links."});}
  if(unknown.length){score-=Math.min(40,unknown.length*12);issues.push({severity:"warning",optional:true,message:`${unknown.length}/${sample.length} sampled sitemap URL statuses are HTTP/access/transport unknown; dead-link absence and success are unverified`,fix:"Inspect recorded status evidence and access conditions. HTTP403/429/5xx and transport failures do not establish missing pages."});}
  if(redirects.length){score-=Math.min(15,redirects.length*5);issues.push({severity:"warning",message:`${redirects.length}/${sample.length} sampled sitemap URLs redirected`,fix:"Review final intended canonical URLs before updating sitemap entries."});}
  if(statuses.every(s=>s===200))issues.push({severity:"pass",message:`All ${sample.length} sampled sitemap URLs returned 200`,fix:""});
  if(ctx.homepage){const pageBase=ctx.homepage.url,pageOrigin=new URL(pageBase).origin;const links=matchAll(/<a[^>]+href\s*=\s*["']([^"'#?]+)["']/gi,ctx.homepage.html).flatMap(m=>{try{const url=new URL(m[1],pageBase);return url.origin===pageOrigin&&["http:","https:"].includes(url.protocol)?[url.href.replace(/\/$/,"")]:[];}catch{return [];}});const set=new Set(ctx.sitemapUrls.map(u=>u.replace(/\/$/,'')));const absent=[...new Set(links)].filter(l=>!set.has(l)&&!/\.(css|js|png|jpg|svg|ico|pdf|xml)$/i.test(l));if(absent.length)issues.push({severity:"warning",optional:true,message:`${absent.length} homepage-linked URL patterns were not observed in discovered sitemap URLs; indexability and completeness are unverified`,fix:"Review actual canonical/indexability and discovery evidence before changing sitemap coverage; not every linked URL belongs in a sitemap."});else issues.push({severity:"pass",message:"Sampled homepage-linked URL patterns appear in discovered sitemap URLs; indexability and complete coverage remain unverified",fix:""});}
  return {...finalize("Sitemap completeness","sitemap",score,issues),statusSamples:sample.map((url,i)=>({url,status:statuses[i]||null,outcome:statuses[i]===200?'ok':[404,410].includes(statuses[i])?'missing':statuses[i]>=300&&statuses[i]<400?'redirect':'unknown'}))};
}
