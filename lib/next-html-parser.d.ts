declare module 'next/dist/compiled/node-html-parser' {
  export interface HTMLElement {
    text: string;
    rawText: string;
    rawAttrs: string;
    getAttribute(name: string): string | undefined;
    querySelectorAll(selector: string): HTMLElement[];
  }
  export function parse(html: string): HTMLElement;
}
