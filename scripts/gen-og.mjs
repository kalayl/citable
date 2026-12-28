import sharp from "sharp";

const ink = "#15181A", muted = "#535C51", good = "#475F41", bad = "#993A2A";
const text = (x, y, size, words, fill = ink, weight = 600, spacing = 0) => `<text x="${x}" y="${y}" font-family="Inter, Arial, sans-serif" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" fill="${fill}">${words}</text>`;

// The same picture the site draws for a result: AI search, robots.txt, the page.
const rows = [["ChatGPT", false], ["Claude", true], ["Perplexity", false], ["Google", true], ["Bing", true]];
const map = rows.map(([name, allowed], i) => {
  const y = 135 + i * 90, end = 315 + (i - 2) * 20, colour = allowed ? good : bad;
  return `${text(640, y + 9, 27, name)}<path d="M790 ${y}H900${allowed ? `C960 ${y} 955 ${end} 1010 ${end}` : ""}" stroke="${colour}" stroke-width="5" fill="none"/>`;
}).join("") + `<path d="M900 80V550" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>` + rows.map(([, allowed], i) =>
  `<g transform="translate(900 ${135 + i * 90}) scale(2.5)"><circle r="10" fill="${allowed ? good : bad}"/><path d="${allowed ? "M-4 .5L-1.2 3.4L4.2-3.2" : "M-3.4-3.4L3.4 3.4M3.4-3.4L-3.4 3.4"}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>`).join("")
  + `<g transform="translate(1012 230) scale(1.45)" fill="none" stroke-linecap="round"><rect x="1.5" y="1.5" width="81" height="113" rx="4" fill="#fff" stroke="${ink}" stroke-width="3"/><path d="M14 20H56" stroke="${ink}" stroke-width="8"/><path d="M14 40H70M14 53H70M14 66H58M14 79H70M14 92H46" stroke="#BCC5B8" stroke-width="4"/></g>`;

const svg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#F1F3F0"/>
  <g transform="translate(70 72) scale(1.8)" fill="none"><path d="M3 3h18v18H3V3Z" stroke="${ink}" stroke-width="1.5"/><path d="M7 17v-4m10 4v-7" stroke="${ink}" stroke-width="2"/><path d="M12 17V7" stroke="#55724E" stroke-width="2"/></g>
  ${text(124, 104, 31, "LLMScore", ink, 600, -0.8)}
  ${text(72, 268, 76, "Can AI", ink, 600, -3)}${text(72, 350, 76, "search read", ink, 600, -3)}${text(72, 432, 76, "your website?", ink, 600, -3)}
  ${text(74, 540, 29, "Free, no account", muted, 400)}
  ${map}
</svg>`;

await sharp(Buffer.from(svg)).png().toFile("public/og.png");
console.log("og.png written");
