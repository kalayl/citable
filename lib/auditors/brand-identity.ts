import { parse } from 'next/dist/compiled/node-html-parser';
import { matchAll, stripTags } from '../http';
import type { CrawlContext } from '../types';

/** Observed site declarations, never a name guessed from a hostname. */
export interface BrandIdentity {
  name: string | null;
  organizationName: string | null;
  sources: string[];
  reason: string;
}
/** Exact attribute token, never data-property/data-type or suffix matches. */
export function identityAttr(tag: string, name: string): string | null {
  const attributes = /\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  for (const match of tag.matchAll(attributes)) {
    if (match[1].toLowerCase() === name.toLowerCase()) return match[2] ?? match[3] ?? match[4] ?? '';
  }
  return null;
}
export function identityText(text: string): string {
  // Existing Next bundled HTML parser supplies full HTML named/numeric decoding.
  // Strip markup first so encoded characters remain inert text, not parsed tags.
  return parse(`<p>${stripTags(text).replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).text.replace(/\s+/g, ' ').trim();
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
    if (identityAttr(opening, 'type')?.toLowerCase() !== 'application/ld+json') continue;
    try { walk(JSON.parse(match[0].slice(opening.length).replace(/<\/script>$/i, '').trim())); } catch { /* Invalid blocks are handled by the schema auditor. */ }
  }
  return nodes;
}
export function siteOrganizationNodes(ctx: CrawlContext): Record<string, unknown>[] {
  const host = new URL(ctx.baseUrl).hostname.toLowerCase().replace(/^www\./, '');
  return organizationNodes(ctx.homepage?.html ?? '').filter(node => {
    if (typeof node.name !== 'string' || !identityText(node.name)) return false;
    let associated = false;
    for (const identifier of [node.url, node['@id']]) {
      if (identifier === undefined) continue;
      if (typeof identifier !== 'string') return false;
      try {
        if (new URL(identifier, ctx.baseUrl).hostname.toLowerCase().replace(/^www\./, '') !== host) return false;
        associated = true;
      } catch { return false; }
    }
    // Unassociated names require an independent, matching site-name declaration.
    if (associated) return true;
    return matchAll(/<meta\b[^>]*>/gi, ctx.homepage?.html ?? '').some(m => identityAttr(m[0], 'property')?.toLowerCase() === 'og:site_name' && key(identityAttr(m[0], 'content') ?? '') === key(node.name as string));
  });
}
export function inferBrandIdentity(ctx: CrawlContext): BrandIdentity {
  const organizations = new Map(siteOrganizationNodes(ctx).map(node => [key(node.name as string), identityText(node.name as string)]));
  const sites = new Map<string, string>();
  for (const page of [ctx.homepage, ...ctx.samplePages]) {
    if (!page) continue;
    for (const match of matchAll(/<meta\b[^>]*>/gi, page.html)) {
      if (identityAttr(match[0], 'property')?.toLowerCase() !== 'og:site_name') continue;
      const name = identityText(identityAttr(match[0], 'content') ?? '');
      if (name) sites.set(key(name), name);
    }
  }
  const all = new Map([...organizations, ...sites]);
  const sources = [...(organizations.size ? ['Organization.name'] : []), ...(sites.size ? ['og:site_name'] : [])];
  const organizationName = organizations.size === 1 ? [...organizations.values()][0] : null;
  if (all.size !== 1) return { name: null, organizationName, sources, reason: all.size ? 'Observed Organization and site-name declarations conflict.' : 'No unambiguous site-associated Organization name or og:site_name was observed.' };
  return { name: [...all.values()][0], organizationName, sources, reason: 'Consistent observed site identity. Self-declared metadata, not externally verified ownership.' };
}
