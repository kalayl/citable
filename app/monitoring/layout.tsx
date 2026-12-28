import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/monitoring", "Search monitoring", "Private monitoring projects for signed-in users.", { index: false });
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
