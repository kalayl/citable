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
/** Explicit known organizational subtypes, not every named entity. */
export const ORGANIZATION_TYPES = new Set(['Organization','Corporation','LocalBusiness','HomeAndConstructionBusiness','EducationalOrganization','CollegeOrUniversity','School','GovernmentOrganization','NGO','NewsMediaOrganization','MedicalOrganization','SportsOrganization','PerformingGroup','Airline','LibrarySystem','Consortium','WorkersUnion']);
export function siteNameValues(html:string):string[]{return [...metadataValues(html,'property','og:site_name'),...metadataValues(html,'name','og:site_name')];}
export function organizationNodes(html: string, identityOnly=false): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  function walk(value: unknown) {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    const node = value as Record<string, unknown>;
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (types.some(type => typeof type === 'string' && ORGANIZATION_TYPES.has(type))) nodes.push(node);
    for (const [field, child] of Object.entries(node)) if (field !== '@context' && (!identityOnly || ['@graph','publisher','provider','mainEntity','isPartOf'].includes(field)) && child && typeof child === 'object') walk(child);
  }
  for (const node of parse(html).querySelectorAll('script')) {
    if (node.getAttribute('type')?.toLowerCase() !== 'application/ld+json') continue;
    try { walk(JSON.parse(node.rawText.trim())); } catch { /* Schema auditor reports invalid JSON. */ }
  }
  return nodes;
}
export function siteOrganizationNodes(ctx: CrawlContext): Record<string, unknown>[] {
  const pageBase=ctx.homepage?.url ?? ctx.baseUrl;
  const host = new URL(pageBase).hostname.toLowerCase().replace(/^www\./, '');
  return organizationNodes(ctx.homepage?.html ?? '',true).filter(node => {
    if (typeof node.name !== 'string' || !identityText(node.name)) return false;
    let associated = false;
    for (const identifier of [node.url, node['@id']]) {
      if (identifier === undefined) continue;
      if (typeof identifier !== 'string') return false;
      try {
        if (new URL(identifier, pageBase).hostname.toLowerCase().replace(/^www\./, '') !== host) return false;
        associated = true;
      } catch { return false; }
    }
    // Unassociated names require an independent, matching site-name declaration.
    if (associated) return true;
    return siteNameValues(ctx.homepage?.html ?? '').some(name => key(name) === key(node.name as string));
  });
}
/** Narrow corroborated portfolio mismatch, not mere title substring absence.
 * Alternative metadata is conflict evidence only, never a replacement brand.
 */
function portfolioConflict(html: string, declaredName: string): string | null {
  const names = metadataValues(html, 'itemprop', 'name').map(identityText).filter(Boolean);
  const ogTitles = metadataValues(html, 'property', 'og:title').map(identityText);
  const descriptions = metadataValues(html, 'name', 'description').map(identityText);
  const titles = titleValues(html).map(identityText);
  for (const name of names) {
    if (key(name) === key(declaredName) || !ogTitles.some(title => key(title) === key(name))) continue;
    const possessive = `${name}'s`;
    const firstPossessive = `${name.split(/\s+/)[0]}'s`;
    const normalizeApostrophe = (text: string) => text.replace(/[\u2018\u2019]/g, "'");
    const descriptive = descriptions.some(text => mentionsBrand(normalizeApostrophe(text), possessive) && /\bportfolio\b/i.test(text) && !mentionsBrand(text, declaredName));
    const titled = titles.some(text => !mentionsBrand(text, declaredName) && (mentionsBrand(text, name) || key(normalizeApostrophe(text)) === key(firstPossessive)));
    if (descriptive && titled) return name;
  }
  return null;
}
export function inferBrandIdentity(ctx: CrawlContext): BrandIdentity {
  const organizations = new Map(siteOrganizationNodes(ctx).map(node => [key(node.name as string), identityText(node.name as string)]));
  const sites = new Map<string, string>();
  for (const page of [ctx.homepage, ...ctx.samplePages]) {
    if (!page) continue;
    for (const content of siteNameValues(page.html)) {
      const name = identityText(content);
      if (name) sites.set(key(name), name);
    }
  }

  const all = new Map([...organizations, ...sites]);
  const nameForm = [ctx.homepage,...ctx.samplePages].some(page=>page && metadataValues(page.html,'name','og:site_name').some(Boolean));
  const propertyForm = [ctx.homepage,...ctx.samplePages].some(page=>page && metadataValues(page.html,'property','og:site_name').some(Boolean));
  const sources = [...(organizations.size ? ['Organization.name'] : []), ...(propertyForm ? ['og:site_name'] : []), ...(nameForm ? ['og:site_name (name attribute, nonstandard self-declaration)'] : [])];
  const organizationName = organizations.size === 1 ? [...organizations.values()][0] : null;
  if (all.size !== 1) return { name: null, organizationName, sources, reason: all.size ? 'Observed Organization and site-name declarations conflict.' : 'No unambiguous site-associated Organization name or og:site_name was observed.' };
  const name = [...all.values()][0];
  const alternative = portfolioConflict(ctx.homepage?.html ?? '', name);
  if (alternative) return { name: null, organizationName, sources: [...sources, 'itemprop=name, og:title and personal-portfolio title/description'], reason: `Observed identity declarations conflict: "${name}" versus independently corroborated personal-portfolio metadata for "${alternative}". Neither declaration establishes the site's brand; ownership and applicability are unverified.` };
  return { name, organizationName, sources, reason: 'Observed self-declared site metadata; ownership, real-world identity and applicability are unverified.' };
}
