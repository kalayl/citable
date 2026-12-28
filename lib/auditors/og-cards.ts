import { CategoryResult, CrawlContext, Issue, PageData } from '../types';
import { headCheck } from '../http';
import { metadataValues, titleValues, identityText } from './brand-identity';
import { finalize, failCategory, pageEvidence } from './util';

export async function auditOgCards(ctx: CrawlContext, check: typeof headCheck = headCheck): Promise<CategoryResult> {
  const pages = [ctx.homepage, ...ctx.samplePages].filter((p): p is PageData => !!p);
  if (!pages.length) return failCategory('OG / Twitter cards', 'og-cards', 'No pages could be crawled', 'Make sure the site is reachable.');
  const issues: Issue[] = [];
  let score = 100;
  const missing: Record<string, PageData[]> = { title: [], description: [], image: [] };
  const imageUrls = new Set<string>();
  const divergence: PageData[] = [];
  const invalidImages: PageData[] = [];
  for (const page of pages) {
    const meta = (name: string) => [...metadataValues(page.html, 'property', name), ...metadataValues(page.html, 'name', name)].find(value => value.trim());
    for (const field of ['title', 'description', 'image']) if (!meta('og:' + field)) missing[field].push(page);
    const image = meta('og:image');
    if (image) { try { imageUrls.add(new URL(image, page.url).href); } catch { invalidImages.push(page); } }
    const title = titleValues(page.html).find(Boolean);
    if (title && meta('og:title') && identityText(title) !== identityText(meta('og:title')!)) divergence.push(page);
  }
  for (const field of ['title', 'description', 'image']) {
    if (!missing[field].length) continue;
    score -= Math.min(field === 'title' ? 30 : 25, missing[field].length * (field === 'title' ? 10 : 8));
    issues.push({ severity: 'warning', optional: true, message: `og:${field} missing on ${missing[field].length}/${pages.length} sampled pages`,
      evidence: pageEvidence(ctx, 'og-' + field + '-absent', missing[field]),
      fix: `Review og:${field} metadata on the affected pages where link sharing is intended; no AI citation outcome is established.` });
  }
  if (Object.values(missing).every(list => !list.length)) issues.push({ severity: 'pass', message: 'og:title, og:description and og:image present on all sampled pages', fix: '' });
  if (divergence.length) issues.push({ severity: 'warning', optional: true, message: `og:title differs from <title> on ${divergence.length} sampled pages; intentional share copy and semantic validity are unverified (held for review)`, evidence: pageEvidence(ctx, 'og-title-divergence-held', divergence), fix: '' });
  if (invalidImages.length) issues.push({ severity: 'warning', optional: true, message: 'Some declared og:image values could not be resolved as URLs; image availability is unknown', evidence: { ...pageEvidence(ctx, 'og-image-url-unknown', invalidImages), confidence: 'unknown' }, fix: '' });
  const sample = [...imageUrls].slice(0, 3);
  const statuses = await Promise.all(sample.map(url => check(url)));
  const statusSamples: NonNullable<CategoryResult['statusSamples']> = sample.map((url, i) => ({ url, status: statuses[i] || null, outcome: statuses[i] === 200 ? 'ok' : [404,410].includes(statuses[i]) ? 'missing' : statuses[i] >= 300 && statuses[i] < 400 ? 'redirect' : 'unknown' }));
  const broken = statusSamples.filter(s => s.outcome === 'missing');
  const unknown = statusSamples.filter(s => s.outcome !== 'ok' && s.outcome !== 'missing');
  // Record this check time, not a fabricated page/auxiliary response-body receipt.
  const observedAt = new Date().toISOString();
  const evidence = (sources: typeof statusSamples, confidence: 'observed' | 'unknown'): NonNullable<Issue['evidence']> => ({ rule: 'og-image-status', scope: 'bounded-url-status', confidence, sources: sources.map(({ url, status }) => ({ url, status, observedAt })) });
  if (broken.length) { score -= 20; issues.push({ severity: 'critical', message: `${broken.length}/${sample.length} sampled og:image URLs returned 404/410`, evidence: evidence(broken, 'observed'), fix: 'Review and update the affected og:image URLs that returned 404/410.' }); }
  if (unknown.length) issues.push({ severity: 'warning', optional: true, message: `${unknown.length}/${sample.length} sampled og:image checks are access/HTTP/transport/redirect unknown; broken-link absence and availability are unverified`, evidence: evidence(unknown, 'unknown'), fix: '' });
  if (sample.length && statusSamples.every(s => s.outcome === 'ok')) issues.push({ severity: 'pass', message: `Sampled og:image URLs (${sample.length}) returned 200; image content validity is unverified`, evidence: evidence(statusSamples, 'observed'), fix: '' });
  return { ...finalize('OG / Twitter cards', 'og-cards', score, issues), statusSamples };
}
