import Link from "next/link";
import Picture, { type PictureName } from "@/components/Pictures";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/tools", "More tools", "Free tools for AI search: compare two sites, prove which AI visits were real watch a site for changes and check a release.");
const TOOLS: [string, PictureName, string, string][] = [
  ["/watch", "alert", "Watch a site", "Alerts, real AI visits and AI mentions"],
  ["/fix", "fixes", "Get the fix ready", "A corrected file, or a GitHub change"],
  ["/release-check", "halt", "Check before you launch", "Stop a release that hides pages"],
  ["/questions", "question", "Who answers your customers?", "Your site and a rival's, by question"],
  ["/compare", "versus", "Compare two sites", "The same check, side by side"],
  ["/visits", "real", "Find real AI visits", "See who came, from your server log"],
  ["/connect", "assistant", "Use it from your AI", "Claude, ChatGPT, Cursor and others"],
];
export default function ToolsPage() {
  return <main className="reading"><h1>More tools</h1>
    <ul className="tiles tool-tiles">{TOOLS.map(([href, picture, name, what]) => <li key={href}><Link href={href}><Picture name={picture} /><span><strong>{name}</strong>{what}</span></Link></li>)}</ul>
  </main>;
}
