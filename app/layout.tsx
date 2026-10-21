import type { Metadata } from "next";
import { Inter } from "next/font/google";
import SiteFrame from "@/components/SiteFrame";
import Providers from "@/components/Providers";
import PostHogProvider from "@/components/PostHogProvider";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const siteUrl = "https://llmscore.io";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "LLMScore - Website findings for AI search",
  description:
    "Inspect eleven areas of sampled website evidence and review manual recommendations. Bounded findings, not measured AI citations. Experimental legacy numbers are not readiness certification or risk indicators.",
  keywords: [
    "LLM score",
    "LLM optimization",
    "AI search readiness score",
    "AI search optimization",
    "llms.txt",
    "AI Overviews",
    "generative engine optimization",
    "GEO",
  ],
  openGraph: {
    title: "LLMScore - Website findings for AI search",
    description:
      "Inspect eleven areas of sampled website evidence and review manual recommendations. Bounded findings, not measured AI citations. Experimental legacy numbers are not readiness certification or risk indicators.",
    url: siteUrl,
    siteName: "LLMScore",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "LLMScore" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "LLMScore - Website findings for AI search",
    description:
      "Inspect eleven areas of sampled website evidence and review manual recommendations. Bounded findings, not measured AI citations. Experimental legacy numbers are not readiness certification or risk indicators.",
    images: ["/og.png"],
  },
  robots: { index: true, follow: true },
  alternates: { canonical: siteUrl },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "LLMScore",
      url: siteUrl,
      logo: `${siteUrl}/og.png`,
      description: "LLMScore builds AI search readiness audits for websites.",
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: "LLMScore",
      publisher: { "@id": `${siteUrl}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      name: "LLMScore",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      url: siteUrl,
      description:
        "Inspect eleven areas of sampled website evidence and review manual recommendations. Bounded findings, not measured AI citations. Experimental legacy numbers are not readiness certification or risk indicators.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        description: "Early access",
      },
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={sans.variable}
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>
        <PostHogProvider>
          <Providers><SiteFrame>{children}</SiteFrame></Providers>
        </PostHogProvider>
      </body>
    </html>
  );
}
