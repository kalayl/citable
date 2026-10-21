import { parse } from 'next/dist/compiled/node-html-parser';

/** Bounded parser observations, not browser rendering or HTML standards validation. */
export function staticElements(html: string, selector: string) {
  return parse(html).querySelectorAll(selector).filter(node => {
    for (let parent = node.parentNode; parent; parent = parent.parentNode) {
      if (/^(template|textarea|title|script|style|xmp|iframe|noembed|noframes|plaintext)$/i.test(parent.tagName ?? '')) return false;
    }
    return true;
  });
}
export function jsonLdBlocks(html: string): string[] {
  return staticElements(html, 'script').filter(node => node.getAttribute('type')?.trim().toLowerCase() === 'application/ld+json').map(node => node.rawText.trim());
}
