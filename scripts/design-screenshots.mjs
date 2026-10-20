// Local, deterministic visual evidence. Does not call provider, email or GitHub APIs.
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
const base = process.env.BASE_URL || 'http://localhost:3100';
const out = process.env.SCREENSHOT_DIR || '.taste-skill/after-app';
await fs.mkdir(out, { recursive: true });
const names = ['llms.txt','llms-full.txt','JSON-LD','AI-crawler robots','Extractability','Sitemap','Canonicals','OG / Twitter cards','Internal linking','AI visibility','Content gaps'];
const result = { domain:'fixture.example', url:'https://fixture.example', overallScore:64, pagesCrawled:3, crawledAt:'2026-10-20T12:00:00Z', categories:names.map((name,i)=>({name,key:`check-${i}`,score:i===0?0:70,issues:[{severity:i===0?'critical':'pass',message:i===0?'llms.txt not found':'Check completed',fix:i===0?'Add a reviewed page reference file.':''}],topFixes:[]})), topFixes:[{category:'llms.txt',severity:'critical',message:'llms.txt not found',fix:'Add a reviewed page reference file.'}] };
const browser = await chromium.launch();
try {
 for (const width of [1440,768,390]) {
  const page = await browser.newPage({viewport:{width,height:900}, reducedMotion:'reduce'});
  await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
  await page.route('**/api/audit/fixture.example',r=>r.fulfill({json:result}));
  await page.route('**/api/audit/fixture.example/history?limit=12',r=>r.fulfill({json:[{overallScore:64,createdAt:'2026-10-20T12:00:00Z'},{overallScore:0,createdAt:'2026-10-19T12:00:00Z'}]}));
  await page.route('**/api/github/repos',r=>r.fulfill({json:{connected:false,repos:[]}}));
  for (const route of ['/report/fixture.example','/visibility','/signin','/sharing','/schedules']) {
   await page.goto(base+route); await page.getByRole('heading',{level:1}).waitFor();
   if (route.startsWith('/report/')) await page.locator('.report-category-row').first().waitFor();
   await page.screenshot({path:`${out}/${route.split('/')[1]}-${width}.png`,fullPage:true});
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if (overflow>1) throw new Error(`${route} overflows ${overflow}px at ${width}`);
  }
  await page.close();
 }
} finally { await browser.close(); }
console.log(`Screenshots saved to ${out}. Report data is explicitly a browser fixture, not a real audit.`);
