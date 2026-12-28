import FixPage from "@/components/FixPage";
import Picture, { type PictureName } from "@/components/Pictures";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/fix", "Get the fix ready", "Turn what LLMScore finds into a corrected file, or a pull request on GitHub that's ready for you to approve.");
const STEPS: [PictureName, string][] = [["gate-blocked", "We find what keeps AI search out"], ["change", "We correct the file, and show you every line"], ["page-test", "You approve it on GitHub"]];
export default function Page() {
  return <main className="reading">
    <h1>Get the fix ready</h1>
    <p className="lead">We prepare the change. You decide whether it goes live.</p>
    <FixPage />
    <h2>How it works</h2>
    <ol className="tiles steps">{STEPS.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ol>
  </main>;
}
