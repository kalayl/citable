"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AccountMenu from "./AccountMenu";
import Logo from "./Logo";

const destinations = [
  { href: "/", label: "Audit" },
  { href: "/compare", label: "Compare" },
  { href: "/monitoring", label: "Monitoring" },
  { href: "/visibility", label: "API panels" },
  { href: "/schedules", label: "History" },
  { href: "/sharing", label: "Sharing" },
];

export default function SiteFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const publicPage = pathname === "/" || pathname.startsWith("/checks/");
  return (
    <div className={publicPage ? "public-surface" : "app-surface"}>
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link href="/" aria-label="LLMScore home" className="site-brand"><Logo /></Link>
          <nav aria-label="Main navigation" className="desktop-nav">
            {destinations.map(({ href, label }) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}
          </nav>
          <div className="site-account"><AccountMenu /></div>
          <details className="mobile-nav">
            <summary>Menu</summary>
            <nav aria-label="Mobile navigation">
              {destinations.map(({ href, label }) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}
              <Link href="/onboarding">Methodology</Link>
            </nav>
          </details>
        </div>
      </header>
      <div id="content" tabIndex={-1}>{children}</div>
    </div>
  );
}
