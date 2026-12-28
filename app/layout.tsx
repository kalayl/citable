import type { Metadata } from "next";
import localFont from "next/font/local";
import SiteFrame from "@/components/SiteFrame";
import Providers from "@/components/Providers";
import PostHogProvider from "@/components/PostHogProvider";
import "./globals.css";

// Bundled rather than fetched from Google, so a build never depends on another service.
const sans = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-sans",
});

const siteUrl = "https://llmscore.io";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "LLMScore", template: "%s | LLMScore" },
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }] },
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
      description: "LLMScore checks whether AI search can reach and read a website.",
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
      description: "Checks whether AI search crawlers can reach and read a website, and what to change if they can't.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        description: "Free check",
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
