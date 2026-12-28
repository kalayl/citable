import type { Metadata } from "next";
import WatchPage from "@/components/WatchPage";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = { ...pageMetadata("/watch", "Watch a site", "Get an email when AI search is shut out of a website, a page disappears or a fix comes undone. Free, no account."), referrer: "no-referrer" };
export default function Page() { return <WatchPage />; }
