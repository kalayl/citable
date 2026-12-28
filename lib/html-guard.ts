/**
 * Makes a hostile page safe to parse. Our HTML parser takes minutes over a few kilobytes of unclosed tags,
 * and several text patterns slow down the same way, so one page could tie up the service.
 * Ordinary pages, including untidy ones, come back exactly as they were sent.
 */
const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
/** Browsers close these by themselves, so leaving them open is normal. */
const SELF_CLOSING = new Set("p li dt dd tr td th thead tbody tfoot option optgroup colgroup caption html body head".split(" "));
const RAW = new Set(["script", "style", "textarea", "title", "xmp", "noembed", "noframes"]);
const MAX_LEFT_OPEN = 200, MAX_TANGLED = 20, MAX_DEPTH = 500;
const NAME = /<(\/?)([a-z][^\s/>]*)/iy;
export const asciiLower = (text: string) => text.replace(/[A-Z]+/g, s => s.toLowerCase());

export function tameHtml(html: string): string {
  const lower = asciiLower(html);
  const out: string[] = [];
  const stack: string[] = [], open = new Map<string, number>(), unclosedRaw = new Set<string>();
  let at = 0, copied = 0, leftOpen = 0, hostile = false, nextGt = -1;
  const keep = (to: number) => { if (to > copied) out.push(html.slice(copied, to)); copied = to; };
  const close = () => { const name = stack.pop()!; open.set(name, open.get(name)! - 1); return name; };

  while (true) {
    const lt = html.indexOf("<", at);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      if (end < 0) { hostile = true; keep(lt); copied = html.length; break; }
      at = end + 3; continue;
    }
    NAME.lastIndex = lt;
    const tag = NAME.exec(html);
    // Remembered, because looking for a ">" that isn't there from every "<" is slow in itself.
    if (nextGt <= lt && nextGt < html.length) { const found = html.indexOf(">", lt + 1); nextGt = found < 0 ? html.length : found; }
    const gt = nextGt === html.length ? -1 : nextGt;
    let inner = lt, tangled = 0;
    while (tangled <= MAX_TANGLED && (inner = html.indexOf("<", inner + 1)) >= 0 && (gt < 0 || inner < gt)) tangled++;
    if (tangled > MAX_TANGLED) { hostile = true; keep(lt); out.push("&lt;"); copied = at = lt + 1; continue; }
    if (!tag) { at = lt + 1; continue; }
    if (gt < 0) break;
    const name = asciiLower(tag[2]);
    at = gt + 1;
    if (tag[1]) {
      if (!open.get(name)) { if (stack.length >= MAX_DEPTH) { keep(lt); copied = at; } continue; }
      keep(lt);
      for (let top = close(); top !== name; top = close()) { out.push(`</${top}>`); if (!SELF_CLOSING.has(top)) leftOpen++; }
      continue;
    }
    if (VOID.has(name) || html[gt - 1] === "/") continue;
    if (RAW.has(name) && !unclosedRaw.has(name)) {
      const end = lower.indexOf(`</${name}`, at), after = end < 0 ? -1 : html.indexOf(">", end);
      if (after >= 0) { at = after + 1; continue; }
      if (name === "script" || name === "style") break;
      // Never closed, so the parser reads it as an ordinary element, and so does this.
      unclosedRaw.add(name);
    }
    if (SELF_CLOSING.has(name) && stack.at(-1) === name) { keep(lt); out.push(`</${close()}>`); }
    if (stack.length >= MAX_DEPTH) { hostile = true; keep(lt); copied = at; continue; }
    stack.push(name); open.set(name, (open.get(name) ?? 0) + 1);
  }
  leftOpen += stack.filter(name => !SELF_CLOSING.has(name)).length;
  if (!hostile && leftOpen <= MAX_LEFT_OPEN) return html;
  keep(html.length);
  while (stack.length) out.push(`</${close()}>`);
  return out.join("");
}
