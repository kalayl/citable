import { attr, matchAll, stripTags } from '../http';
import type { CrawlContext } from '../types';

/** Observed site declarations, never a name guessed from a hostname. */
export interface BrandIdentity {
  name: string | null;
  organizationName: string | null;
  sources: string[];
  reason: string;
}
export function identityText(text: string): string {
  return stripTags(text).replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[0-9a-f]+|\d+);/gi, entity => {
    const named: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
    if (named[entity.toLowerCase()]) return named[entity.toLowerCase()];
    const code = entity.toLowerCase().startsWith('&#x') ? parseInt(entity.slice(3, -1), 16) : parseInt(entity.slice(2, -1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }).replace(/\s+/g, ' ').trim();
}
const key = (name: string) => identityText(name).normalize('NFKC').toLowerCase();
export function mentionsBrand(text: string, brand: string): boolean {
  const escaped = key(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(key(text));
}
export function organizationNodes(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  function walk(value: unknown) {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (types.includes('Organization')) nodes.push(node);
    if (node['@graph']) walk(node['@graph']);
  }
  for (const match of matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi, html)) {
    const opening = match[0].slice(0, match[0].indexOf('>') + 1);
    if (attr(opening, 'type')?.toLowerCase() !== 'application/ld+json') continue;
    try { walk(JSON.parse(match[0].slice(opening.length).replace(/<\/script>$/i, '').trim())); } catch { /* Invalid blocks are handled by the schema auditor. */ }
  }
  return nodes;
}
export function inferBrandIdentity(ctx: CrawlContext): BrandIdentity {
  const originHost = new URL(ctx.baseUrl).hostname.toLowerCase().replace(/^www\./, '');
  const orgs = organizationNodes(ctx.homepage?.html ?? '').filter(node => {
    if (typeof node.name !== 'string' || !identityText(node.name)) return false;
    if (node.url === undefined) return true;
    if (typeof node.url !== 'string') return false;
    try { return new URL(node.url, ctx.baseUrl).hostname.toLowerCase().replace(/^www\./, '') === originHost; } catch { return false; }
  });
  const organizations = new Map(orgs.map(node => [key(node.name as string), identityText(node.name as string)]));
  const sites = new Map<string, string>();
  for (const page of [ctx.homepage, ...ctx.samplePages]) {
    if (!page) continue;
    for (const match of matchAll(/<meta\b[^>]*>/gi, page.html)) {
      if (attr(match[0], 'property')?.toLowerCase() !== 'og:site_name') continue;
      const name = identityText(attr(match[0], 'content') ?? '');
      if (name) sites.set(key(name), name);
    }
  }
  const all = new Map([...organizations, ...sites]);
  const sources = [...(organizations.size ? ['Organization.name'] : []), ...(sites.size ? ['og:site_name'] : [])];
  const organizationName = organizations.size === 1 ? [...organizations.values()][0] : null;
  if (all.size !== 1) return { name: null, organizationName, sources, reason: all.size ? 'Observed Organization and site-name declarations conflict.' : 'No unambiguous Organization name or og:site_name was observed.' };
  return { name: [...all.values()][0], organizationName, sources, reason: 'Consistent observed site identity. Self-declared metadata, not externally verified ownership.' };
}
