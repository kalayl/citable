import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/schedules", "History and schedules", "Saved checks and schedules for signed-in users.", { index: false });
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
