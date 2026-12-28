import Picture, { type PictureName } from "@/components/Pictures";
import Questions from "@/components/Questions";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("/questions", "Who answers your customers?", "Put up to 20 customer questions to your website and a rival's. See which ones each site covers in text AI search can read, and what's missing.");
const STEPS: [PictureName, string][] = [["question", "We look for each answer in your pages"], ["versus", "We look for the same answers on a rival's site"], ["fixes", "You get a list of what to write"]];
export default function QuestionsPage() {
  return <main className="reading">
    <h1>Who answers your customers?</h1>
    <p className="lead">AI search often quotes the page that answers the question. Find out whether that could be yours.</p>
    <Questions />
    <h2>How it works</h2>
    <ol className="tiles steps">{STEPS.map(([picture, label]) => <li key={label}><Picture name={picture} /><span>{label}</span></li>)}</ol>
    <p>Your AI can do this too, and judge the meaning. <a href="/connect">Connect it</a>, then give it your questions.</p>
  </main>;
}
