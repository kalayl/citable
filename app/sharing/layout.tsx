import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/sharing", "Report sharing", "Manage shared reports.", { index: false });
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
