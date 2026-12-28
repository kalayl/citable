/** What a crawler that runs no scripts gets from one page: the listing rules in its headers, and its text in reading order. */
import { parse } from "next/dist/compiled/node-html-parser";

const VALUED = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/;
/**
 * True when an X-Robots-Tag header asks search engines not to list the page.
 * "otherbot: noindex" only speaks to otherbot, so rules for crawlers outside `names` are left alone.
 */
export function headerNoindex(tags: string[] = [], names = ["googlebot", "bingbot"]): boolean {
  return tags.some(tag => {
    let speaksTo: string | null = null;
    return tag.toLowerCase().split(",").some(part => {
      const named = part.trim().match(/^([a-z0-9_-]+)\s*:\s*(.*)$/);
      if (named && !VALUED.test(named[1])) speaksTo = named[1];
      const rule = (named && !VALUED.test(named[1]) ? named[2] : part).trim();
      return (rule === "noindex" || rule === "none") && (speaksTo === null || names.includes(speaksTo));
    });
  });
}

const SKIP = /^(script|style|noscript|template|svg|head|iframe|object|select|textarea)$/i;
const BLOCK = /^(address|article|aside|blockquote|br|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tbody|td|th|thead|tr|ul)$/i;
export interface Block { text: string; /** 1 to 6 for a heading, 0 for anything else. */ heading: number; /** Menus and footers, which repeat on every page. */ furniture: boolean }
interface HtmlNode { nodeType: number; tagName?: string; rawTagName?: string; childNodes: HtmlNode[]; text: string; getAttribute?(name: string): string | undefined }

/** Walks with its own stack, because a page can nest deeper than the call stack allows. */
export function pageBlocks(html: string): Block[] {
  const blocks: Block[] = [];
  let line = "", heading = 0, furniture = false, afterLink = false;
  const flush = () => { const text = line.replace(/\s+/g, " ").trim(); if (text) blocks.push({ text, heading, furniture }); line = ""; };
  type Step = { node: HtmlNode; heading: number; furniture: boolean } | { leave: true; heading: number; furniture: boolean } | { link: true };
  const stack: Step[] = [{ node: parse(html.replace(/^\s*<!doctype[^>]*>/i, "")) as unknown as HtmlNode, heading: 0, furniture: false }];
  while (stack.length) {
    const step = stack.pop()!;
    if ("link" in step) { afterLink = true; continue; }
    if ("leave" in step) { flush(); heading = step.heading; furniture = step.furniture; continue; }
    const { node } = step;
    if (node.nodeType === 3) { if (node.text) { line += node.text; afterLink = false; } continue; }
    if (node.nodeType !== 1) continue;
    const tag = node.rawTagName?.toLowerCase() ?? "";
    if (SKIP.test(tag)) continue;
    let inside = { heading: step.heading, furniture: step.furniture };
    if (BLOCK.test(tag)) {
      flush();
      inside = { heading: /^h[1-6]$/.test(tag) ? Number(tag[1]) : step.heading, furniture: step.furniture || /^(nav|footer)$/.test(tag) };
      stack.push({ leave: true, heading, furniture });
      ({ heading, furniture } = inside);
    }
    // Menus are often links with nothing between them, which would otherwise read as one long word.
    if (tag === "a" || tag === "button") { if (afterLink) line += " "; afterLink = false; stack.push({ link: true }); }
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push({ node: node.childNodes[i], ...inside });
  }
  flush();
  return blocks;
}
export const blocksAsText = (blocks: Block[]) => blocks.map(b => b.heading ? `${"#".repeat(b.heading)} ${b.text}` : b.text).join("\n");
