export function LogoMark({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M3 3h18v18H3V3Z" stroke="currentColor" strokeWidth="1.5" />
    <path d="M7 17v-4m5 4V7m5 10v-7" stroke="currentColor" strokeWidth="2" />
    <path d="M12 17V7" stroke="#55724E" strokeWidth="2" />
  </svg>;
}

export default function Logo({ size = 22 }: { size?: number }) {
  return <span className="inline-flex items-center gap-2.5 text-ink"><LogoMark size={size} /><span className="text-[1.05rem] font-semibold tracking-tight">LLMScore</span></span>;
}
