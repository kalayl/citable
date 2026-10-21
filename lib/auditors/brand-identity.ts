import { parse } from 'next/dist/compiled/node-html-parser';
import { stripTags } from '../http';
import type { CrawlContext } from '../types';

/** Observed site declarations, never a name guessed from a hostname. */
export interface BrandIdentity {
  name: string | null;
  organizationName: string | null;
  sources: string[];
  reason: string;
}
/** Actual elements only: excludes comments and raw-text script contents. */
export function metadataValues(html: string, attribute: string, value: string): string[] {
  return parse(html).querySelectorAll('meta').filter(node => node.getAttribute(attribute)?.toLowerCase() === value).map(node => node.getAttribute('content') ?? '');
}
export function titleValues(html: string): string[] {
  return parse(html).querySelectorAll('title').map(node => node.text.trim());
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
  for (const node of parse(html).querySelectorAll('script')) {
    if (node.getAttribute('type')?.toLowerCase() !== 'application/ld+json') continue;
    try { walk(JSON.parse(node.rawText.trim())); } catch { /* Schema auditor reports invalid JSON. */ }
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
    return metadataValues(ctx.homepage?.html ?? '', 'property', 'og:site_name').some(name => key(name) === key(node.name as string));
  });
}
export function inferBrandIdentity(ctx: CrawlContext): BrandIdentity {
  const organizations = new Map(siteOrganizationNodes(ctx).map(node => [key(node.name as string), identityText(node.name as string)]));
  const sites = new Map<string, string>();
  for (const page of [ctx.homepage, ...ctx.samplePages]) {
    if (!page) continue;
    for (const content of metadataValues(page.html, 'property', 'og:site_name')) {
      const name = identityText(content);
      if (name) sites.set(key(name), name);
    }
  }

  const all = new Map([...organizations, ...sites]);
  const sources = [...(organizations.size ? ['Organization.name'] : []), ...(sites.size ? ['og:site_name'] : [])];
  const organizationName = organizations.size === 1 ? [...organizations.values()][0] : null;
  if (all.size !== 1) return { name: null, organizationName, sources, reason: all.size ? 'Observed Organization and site-name declarations conflict.' : 'No unambiguous site-associated Organization name or og:site_name was observed.' };
  return { name: [...all.values()][0], organizationName, sources, reason: 'Consistent observed site identity. Self-declared metadata, not externally verified ownership.' };
}
