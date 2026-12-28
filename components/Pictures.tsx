/** Small drawings of what each check looks for. One page shape, one line weight; colour only marks the part that matters. */
type Tone = "ink" | "soft" | "good" | "warn" | "bad";

function Page({ x, y = 12, w = 42, h = 58, title = "ink", short, lines = 3, ghost }: { x: number; y?: number; w?: number; h?: number; title?: Tone | "none"; short?: boolean; lines?: number; ghost?: boolean }) {
  return <g className={ghost ? "p-ghost" : undefined}>
    <rect x={x} y={y} width={w} height={h} rx="3" className="p-page" />
    {title !== "none" && <path d={`M${x + 9} ${y + 12}H${x + (short ? w * 0.5 : w - 9)}`} className={`p-title t-${title}`} />}
    {Array.from({ length: lines }, (_, i) => <path key={i} d={`M${x + 9} ${y + 25 + i * 10}H${x + w - (i === lines - 1 ? 18 : 9)}`} className="p-line" />)}
  </g>;
}
function Badge({ x, y, tone }: { x: number; y: number; tone: "good" | "warn" | "bad" | "soft" }) {
  return <g transform={`translate(${x} ${y})`} className={`p-badge b-${tone}`}><circle r="10" />
    <path d={tone === "good" ? "M-4 .5L-1.2 3.4L4.2-3.2" : tone === "bad" ? "M-3.4-3.4L3.4 3.4M3.4-3.4L-3.4 3.4" : tone === "warn" ? "M0-4.6V.8M0 4.4V4.5" : "M-4 0H4"} /></g>;
}
const Gate = ({ x }: { x: number }) => <path d={`M${x} 8V76`} className="p-gate" />;
const Line = ({ d, tone = "ink", dash }: { d: string; tone?: Tone; dash?: boolean }) => <path d={d} className={`p-stroke t-${tone}${dash ? " p-dash" : ""}`} />;
const Dot = ({ x, y, tone = "ink" }: { x: number; y: number; tone?: Tone }) => <circle cx={x} cy={y} r="5" className={`p-dot f-${tone}`} />;
const Node = ({ x, y, ghost }: { x: number; y: number; ghost?: boolean }) => <rect x={x} y={y} width="22" height="20" rx="2.5" className={`p-page${ghost ? " p-ghost-box" : ""}`} />;

const PICTURES = {
  "gate-blocked": <><Page x={76} ghost /><Gate x={50} /><Dot x={12} y={42} /><Line d="M17 42H50" tone="bad" /><Badge x={50} y={42} tone="bad" /></>,
  "gate-open": <><Page x={76} /><Gate x={50} /><Dot x={12} y={42} /><Line d="M17 42H76" tone="good" /><Badge x={50} y={42} tone="good" /></>,
  "gate-mixed": <><Page x={76} /><Gate x={50} /><Dot x={12} y={26} /><Dot x={12} y={58} /><Line d="M17 26H50" tone="bad" /><Line d="M17 58H76" tone="good" /><Badge x={50} y={26} tone="bad" /><Badge x={50} y={58} tone="good" /></>,
  hidden: <><rect x="39" y="12" width="42" height="58" rx="3" className="p-page p-ghost-box" /><path d="M46 41c4-6.5 8.5-9 14-9s10 2.5 14 9c-4 6.5-8.5 9-14 9s-10-2.5-14-9Z" className="p-stroke t-ink" /><circle cx="60" cy="41" r="3.5" className="f-ink" /><Line d="M48 53L72 29" tone="warn" /></>,
  empty: <><Page x={39} title="none" lines={0} /><path d="M54 34l-6 7 6 7M66 34l6 7-6 7" className="p-stroke t-soft" /><Badge x={81} y={14} tone="warn" /></>,
  locked: <><rect x="39" y="12" width="42" height="58" rx="3" className="p-page" /><path d="M48 24H72" className="p-title t-soft" /><path d="M54 46v-5a6 6 0 0 1 12 0v5" className="p-stroke t-warn" /><rect x="50" y="46" width="20" height="15" rx="2.5" className="f-warn" /></>,
  readable: <><Page x={39} /><Badge x={81} y={14} tone="good" /></>,
  copies: <><Page x={74} /><Node x={8} y={8} /><Node x={8} y={32} /><Node x={8} y={56} /><Line d="M30 18C52 18 50 36 72 38M30 42H72M30 66C52 66 50 48 72 46" tone="warn" /><path d="M66 37l6 5-6 5" className="p-stroke t-warn" /></>,
  "own-address": <><Node x={49} y={8} /><Node x={49} y={32} /><Node x={49} y={56} /><Dot x={84} y={18} tone="good" /><Dot x={84} y={42} tone="good" /><Dot x={84} y={66} tone="good" /><Line d="M71 18H80M71 42H80M71 66H80" tone="good" /><path d="M56 18h8M56 42h8M56 66h8" className="p-line" /></>,
  "no-title": <><Page x={39} title="none" /><rect x="46" y="18" width="28" height="11" rx="2" className="p-stroke t-warn p-dash" /><Badge x={81} y={14} tone="warn" /></>,
  "same-title": <><Page x={8} title="warn" /><Page x={70} title="warn" /><path d="M56 21h8M56 28h8" className="p-stroke t-warn" /></>,
  "broken-data": <><path d="M42 16c-8 0-8 4-8 12s0 13-7 14c7 1 7 6 7 14s0 12 8 12M78 16c8 0 8 4 8 12s0 13 7 14c-7 1-7 6-7 14s0 12-8 12" className="p-stroke p-bold t-ink" /><Line d="M48 34h8M48 50h14" tone="soft" /><path d="M63 28l-5 13h9l-6 14" className="p-stroke p-bold t-warn" /></>,
  data: <><path d="M42 16c-8 0-8 4-8 12s0 13-7 14c7 1 7 6 7 14s0 12 8 12M78 16c8 0 8 4 8 12s0 13 7 14c-7 1-7 6-7 14s0 12-8 12" className="p-stroke p-bold t-ink" /><path d="M48 32h10M48 42h10M48 52h10" className="p-line" /><path d="M64 32h9M64 42h7M64 52h9" className="p-stroke p-bold t-good" /></>,
  "dead-link": <><Line d="M60 28V40M21 56V40H99V56" /><Line d="M60 40V56" /><Node x={49} y={8} /><Node x={10} y={56} /><Node x={49} y={56} /><Node x={88} y={56} ghost /><Badge x={99} y={66} tone="bad" /></>,
  sitemap: <><Line d="M60 28V56M21 56V40H99V56" /><Node x={49} y={8} /><Node x={10} y={56} /><Node x={49} y={56} /><Node x={88} y={56} /><path d="M16 66h10M55 66h10M94 66h10M55 18h10" className="p-stroke t-good" /></>,
  "no-image": <><rect x="28" y="10" width="64" height="64" rx="3" className="p-page" /><rect x="35" y="17" width="50" height="30" rx="2" className="p-stroke t-warn p-dash" /><path d="M54 26l12 12M66 26L54 38" className="p-stroke t-warn" /><path d="M36 56h40M36 65h26" className="p-line" /></>,
  card: <><rect x="28" y="10" width="64" height="64" rx="3" className="p-page" /><rect x="35" y="17" width="50" height="30" rx="2" className="f-tint" /><path d="M35 45l14-15 10 10 8-8 18 13" className="p-stroke t-good" /><circle cx="73" cy="25" r="3.5" className="f-good" /><path d="M36 56h40M36 65h26" className="p-line" /></>,
  orphan: <><Line d="M34 30H50M61 42V54" /><Node x={12} y={20} /><Node x={50} y={20} /><Node x={50} y={54} /><Node x={88} y={54} ghost /><Badge x={99} y={64} tone="warn" /></>,
  links: <><Line d="M34 30H50M61 40V54M72 64H88M72 30H99V54" tone="good" /><Node x={12} y={20} /><Node x={50} y={20} /><Node x={50} y={54} /><Node x={88} y={54} /></>,
  list: <><rect x="34" y="8" width="52" height="68" rx="3" className="p-page" /><path d="M54 24h22M54 36h16M54 48h22M54 60h12" className="p-line" /><path d="M44 24h.1M44 36h.1M44 48h.1M44 60h.1" className="p-stroke p-dotty t-good" /></>,
  "long-list": <><rect x="40" y="4" width="50" height="66" rx="3" className="p-page" /><rect x="30" y="12" width="50" height="68" rx="3" className="p-page" /><path d="M39 24h32M39 33h26M39 42h32M39 51h20M39 60h32M39 69h16" className="p-line" /></>,
  brand: <><rect x="20" y="16" width="80" height="52" rx="3" className="p-page" /><circle cx="42" cy="36" r="8" className="p-stroke t-good" /><path d="M30 58c1-8 6-11 12-11s11 3 12 11" className="p-stroke t-good" /><path d="M64 32h26" className="p-title t-ink" /><path d="M64 44h26M64 54h16" className="p-line" /></>,
  patterns: <><rect x="30" y="8" width="60" height="68" rx="3" className="p-page" /><path d="M39 20h30" className="p-title t-ink" /><path d="M39 31h42M39 39h34" className="p-stroke t-good" /><rect x="39" y="49" width="18" height="18" rx="2" className="f-tint" /><rect x="63" y="49" width="18" height="18" rx="2" className="f-tint" /></>,
  answers: <><path d="M20 14H100a4 4 0 0 1 4 4V52a4 4 0 0 1-4 4H52L36 70V56H20a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4Z" className="p-page p-ghost-box" /><path d="M54 29c0-9 13-9 13 0 0 5-7 5-7 11M60 47v.1" className="p-stroke p-bold t-soft" /></>,
  firewall: <><path d="M30 14H90V70H30ZM30 32.700H90M30 51.300H90M60 14V32.700M45 32.700V51.300M75 32.700V51.300M60 51.300V70" className="p-stroke t-ink p-wall" /></>,
  "wall-stop": <><Dot x={12} y={42} /><Line d="M17 42H38" tone="warn" /><path d="M48 14H76V70H48ZM48 32.700H76M48 51.300H76M62 14V32.700M55 32.700V51.300M69 32.700V51.300M62 51.300V70" className="p-stroke t-ink p-wall" /><Badge x={42} y={42} tone="warn" /><Node x={90} y={32} ghost /></>,
  log: <><rect x="14" y="10" width="92" height="64" rx="4" className="p-page" /><path d="M24 24h30M24 36h42M24 48h24M24 60h38" className="p-line" /><path d="M76 36h18M62 48h26" className="p-stroke t-good" /></>,
  real: <><circle cx="30" cy="42" r="16" className="p-page" /><circle cx="30" cy="37" r="4.5" className="p-stroke t-ink" /><path d="M21 51c2-5 5-7 9-7s7 2 9 7" className="p-stroke t-ink" /><Line d="M48 42H66" tone="good" /><rect x="68" y="12" width="40" height="60" rx="3" className="p-page" /><path d="M76 24h24M76 34h18M76 54h24M76 64h14" className="p-line" /><path d="M76 44h24" className="p-stroke t-good" /><Badge x={106} y={44} tone="good" /></>,
  change: <><Page x={12} /><Line d="M58 42H66" /><Page x={72} /><rect x="79" y="42" width="28" height="11" rx="2" className="p-stroke t-warn" /></>,
  alert: <><rect x="16" y="18" width="76" height="50" rx="4" className="p-page" /><path d="M17 22l37 27 37-27" className="p-stroke t-ink" /><Badge x={92} y={20} tone="bad" /></>,
  halt: <><Dot x={12} y={42} /><Line d="M17 42H44" /><circle cx="60" cy="42" r="16" className="p-page" /><Badge x={60} y={42} tone="bad" /><Line d="M76 42H88" tone="soft" dash /><Node x={90} y={32} ghost /></>,
  question: <><path d="M10 10H52a4 4 0 0 1 4 4V38a4 4 0 0 1-4 4H28L16 53V42H10a4 4 0 0 1-4-4V14a4 4 0 0 1 4-4Z" className="p-page" /><path d="M27 21c0-6 9-6 9 0 0 4-5 4-5 7.500M31 33.500v.1" className="p-stroke t-ink" /><Page x={70} /><rect x="77" y="42" width="28" height="11" rx="2" className="p-stroke t-good" /></>,
  sample: <><rect x="66" y="8" width="42" height="58" rx="3" className="p-page p-ghost-box" /><rect x="48" y="11" width="42" height="58" rx="3" className="p-page p-ghost-box p-solid" /><Page x={22} y={14} /><Badge x={64} y={18} tone="good" /></>,
  training: <><Gate x={50} /><Dot x={12} y={26} tone="soft" /><Line d="M17 26H50" tone="soft" /><Dot x={12} y={58} /><Line d="M17 58H76" tone="good" /><Page x={76} /><Badge x={50} y={26} tone="soft" /><Badge x={50} y={58} tone="good" /></>,
  assistant: <><path d="M10 14H50a4 4 0 0 1 4 4V44a4 4 0 0 1-4 4H30L18 60V48H10a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4Z" className="p-page" /><path d="M16 26H44M16 36H34" className="p-line" /><Line d="M54 31H74" tone="good" /><Page x={74} /></>,
  versus: <><Page x={8} /><Page x={66} ghost /><Badge x={50} y={14} tone="good" /><Badge x={108} y={14} tone="bad" /></>,
  "robots-test": <><rect x="12" y="10" width="52" height="64" rx="3" className="p-page" /><path d="M22 24h32M22 48h32" className="p-line" /><path d="M22 34h20M22 58h20" className="p-stroke t-good" /><Line d="M64 42H86" tone="soft" dash /><Badge x={98} y={42} tone="good" /></>,
  "page-test": <><Page x={16} /><Line d="M58 42H80" tone="soft" dash /><Badge x={92} y={42} tone="good" /></>,
  explain: <><Page x={12} lines={3} /><circle cx="78" cy="38" r="17" className="p-page" /><Line d="M90 51L103 64" /><path d="M73 34c0-7 10-7 10 0 0 4-5 4-5 7.500M78 46.500v.1" className="p-stroke t-good" /></>,
  fixes: <><rect x="30" y="8" width="60" height="68" rx="3" className="p-page" /><path d="M56 25h24M56 42h24M56 59h16" className="p-line" /><path d="M39 25l3.5 3.500L49 21M39 42l3.5 3.500L49 38" className="p-stroke t-good" /><rect x="39" y="54" width="10" height="10" rx="2" className="p-stroke t-warn" /></>,
} as const;
export type PictureName = keyof typeof PICTURES;

/** Left edge and width of each drawing, so every picture lines up with its caption at one scale. */
const SPAN: Record<PictureName, [number, number]> = {
  "gate-blocked": [6, 114], "gate-open": [6, 114], "gate-mixed": [6, 114], training: [6, 114], hidden: [37, 46], locked: [37, 46], empty: [37, 56], readable: [37, 56], "no-title": [37, 56],
  copies: [6, 112], "own-address": [47, 44], "same-title": [6, 108], "broken-data": [24, 72], data: [24, 72], "dead-link": [8, 104], sitemap: [8, 104], orphan: [10, 102], links: [10, 102],
  "no-image": [26, 68], card: [26, 68], list: [32, 56], "long-list": [28, 64], brand: [18, 84], patterns: [28, 64], answers: [14, 92], firewall: [28, 64], "wall-stop": [6, 108], log: [12, 96], real: [12, 106], question: [4, 110], change: [10, 110], alert: [14, 104], halt: [6, 108], sample: [20, 90], assistant: [4, 114], versus: [6, 114], "robots-test": [10, 100], "page-test": [14, 90], explain: [10, 96], fixes: [28, 64],
};

/** Decorative by default: the words beside it always carry the meaning. */
export default function Picture({ name }: { name: PictureName }) {
  const [x, width] = SPAN[name];
  return <svg className="picture" viewBox={`${x} 0 ${width} 84`} fill="none" aria-hidden="true" focusable="false">{PICTURES[name]}</svg>;
}

export const FIX_PICTURES: Record<string, PictureName> = {
  "search-crawlers-blocked": "gate-blocked", "search-crawlers-partly-blocked": "gate-mixed", noindex: "hidden", "noindex-header": "hidden", "server-refuses": "wall-stop", "needs-javascript": "empty", "sign-in-wall": "locked",
  "canonical-home": "copies", "title-missing": "no-title", "title-repeated": "same-title", "structured-data-broken": "broken-data",
  "sitemap-dead-links": "dead-link", "share-image-missing": "no-image",
};

const ICONS = {
  reach: "M12 3v18M3 12h6m6 0h6m-3-3 3 3-3 3",
  read: "M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3",
  clear: "M3.5 11.500V4h7.500l9.5 9.5-7.5 7.500zM8 8v.01",
  mention: "M4 4h16v12h-9l-4 4v-4H4z",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 20 20",
  user: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4.5 20c.5-4 3.5-6 7.5-6s7 2 7.5 6",
  training: "M4 5c3 0 6 .5 8 2 2-1.5 5-2 8-2v13c-3 0-6 .5-8 2-2-1.5-5-2-8-2zM12 7v13",
  tick: "M4 12.5 9.5 18 20 6.5",
  idea: "M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.900V15h-7v-1.100A6 6 0 0 1 12 3z",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  again: "M20 5v5h-5M19.5 10A8 8 0 1 0 20 14",
  time: "M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8v4.500l3 2",
  shield: "M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6z",
} as const;
export type IconName = keyof typeof ICONS;
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={ICONS[name]} /></svg>;
}
