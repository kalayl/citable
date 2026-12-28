"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AccountMenu from "./AccountMenu";
import Logo from "./Logo";
import SiteFooter from "./SiteFooter";

const destinations = [
  { href: "/", label: "Check a site" },
  { href: "/watch", label: "Watch a site" },
  { href: "/tools", label: "More tools" },
  { href: "/onboarding", label: "How it works" },
  { href: "/connect", label: "Use with AI" },
];

export default function SiteFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const publicPage = pathname === "/" || pathname.startsWith("/checks/") || pathname.startsWith("/report/") || pathname === "/compare";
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
            </nav>
          </details>
        </div>
      </header>
      <div id="content" tabIndex={-1}>{children}</div>
      <SiteFooter />
    </div>
  );
}
