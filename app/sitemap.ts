import { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/page-metadata"


const CHECK_SLUGS = [
  "llms-txt",
  "llms-full-txt",
  "json-ld",
  "robots",
  "extractability",
  "sitemap",
  "canonicals",
  "og-cards",
  "internal-links",
  "ai-visibility",
  "content-gaps",
]

// lastModified is left out: claiming every page changed "now" teaches crawlers to ignore the date.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/watch", "/tools", "/fix", "/release-check", "/questions", "/compare", "/visits", "/onboarding", "/connect", "/bot", "/support", "/privacy", "/terms", ...CHECK_SLUGS.map(slug => `/checks/${slug}`)].map(path => ({ url: SITE_URL + path }));
}
