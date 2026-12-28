import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ReportView from "@/components/ReportView";
import { safeUrl } from "@/lib/safety";

type Props = { params: Promise<{ domain: string }> };

/** Only a plain public hostname makes a report page, so the address can't put arbitrary words on it. */
function hostname(raw: string): string | null {
  try {
    const value = decodeURIComponent(raw).toLowerCase(), url = safeUrl(value);
    return url.host === value ? value : null;
  } catch { return null; }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const domain = hostname((await params).domain);
  return { title: domain ? `Can AI search read ${domain}?` : "Page not found", robots: { index: false, follow: false } };
}

export default async function ReportPage({ params }: Props) {
  const domain = hostname((await params).domain);
  if (!domain) notFound();
  return <main className="report page-frame"><ReportView domain={domain} /></main>;
}
