import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/visibility", "API panels", "Private AI answer panels for signed-in users.", { index: false });
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
