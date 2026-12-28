import type { Metadata } from "next";
export const SITE_URL = "https://llmscore.io";
export const SUPPORT_EMAIL = "support@llmscore.io";
/** As registered at Companies House, checked 28 December 2026. */
export const OPERATOR = { name: "Poppelmann Consulting Ltd", number: "15398927", place: "England and Wales", address: "The Old Bakery, 90 Camden Road, Tunbridge Wells, TN1 2QP" };
/** Every page states its own address. A site-wide default would tell search engines each page is a copy of the homepage. */
export function pageMetadata(path: string, title: string, description: string, options: { index?: boolean } = {}): Metadata {
  const url = path === "/" ? SITE_URL : SITE_URL + path;
  const images = [{ url: "/og.png", width: 1200, height: 630, alt: "LLMScore: can AI search read your website?" }];
  return {
    title: path === "/" ? { absolute: `${title} | LLMScore` } : title, description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "LLMScore", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
    ...(options.index === false ? { robots: { index: false, follow: true } } : {}),
  };
}
