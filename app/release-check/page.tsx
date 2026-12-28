import Picture, { type PictureName } from "@/components/Pictures";
import ReleaseCheck from "@/components/ReleaseCheck";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/release-check", "Catch it before you launch", "Compare a new version of your website with the live one, and stop a release on GitHub if it would hide pages from AI search.");
const STEPS: [PictureName, string][] = [["change", "We compare the new version with the live site"], ["gate-blocked", "We look for anything that would shut out AI search"], ["halt", "GitHub shows a red cross if we find it"]];
export default function ReleasePage() {
  return <main className="reading">
    <h1>Catch it before you launch</h1>
    <p className="lead">Test servers often tell crawlers to stay away. One release can carry that to your live site.</p>
    <ReleaseCheck />
    <h2>How it works</h2>
    <ol className="tiles steps">{STEPS.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ol>
    <p>Your AI can do this too. <a href="/connect">Connect it</a>, then ask it to check a release.</p>
  </main>;
}
