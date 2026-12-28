import { Icon } from "@/components/Pictures";
import { OPERATOR, pageMetadata, SUPPORT_EMAIL } from "@/lib/page-metadata";

export const metadata = pageMetadata("/privacy", "Privacy", "What LLMScore keeps when you check a website or sign in, for how long, and how to have it deleted.");

const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

export default function PrivacyPage() {
  return <main className="reading">
    <h1>Privacy</h1>
    <p className="lead">You can check a website without an account. We don&apos;t sell data, show adverts or send marketing.</p>
    <ul className="facts">
      <li><Icon name="search" size={28} /><div><h2>When you check a website</h2>
        <p>We keep the website address and its result so it can be reused for an hour. Older results are deleted as new checks come in.</p>
        <p>We count checks from your internet address (IP), to stop overuse. The count is cleared after about a minute, when the next check comes in. Two security cookies protect the sign-in system. They&apos;re set on every visit and go when you close your browser.</p>
        <p>The same applies when an AI assistant runs the check. Robots.txt files and pages sent to be tested aren&apos;t stored.</p>
        <p>If you check a server log here, the file stays on your device. We&apos;re sent the addresses that used an AI crawler&apos;s name, check them against each company&apos;s list, and don&apos;t keep them. An assistant sends us the lines you give it, and we don&apos;t keep those either.</p></div></li>
      <li><Icon name="again" size={28} /><div><h2>If you watch a site</h2>
        <p>We keep the website address, its recent results and what changed. If you want alerts, we also keep your email address. We use it only for those alerts, and only after you confirm it. Every alert has a link to stop them.</p>
        <p>If you connect your visits, your host sends us its log. We look only at visits that use an AI crawler&apos;s name and check their addresses. We keep daily counts and refused page addresses for 90 days, never visitors&apos; addresses.</p>
        <p>If you ask us to track AI mentions, your questions go to OpenAI and Perplexity, through Vercel. We keep the questions, short extracts from the answers and the sites they used for six months. We don&apos;t send who you are. We store a scrambled form of your email address, to limit how many sites one person can track.</p>
        <p>Anyone with your private link can open that page. Your browser remembers it on this device. Deleting the watched site removes all of it. We delete it ourselves after 60 days if there&apos;s no confirmed email and nobody opens the page.</p></div></li>
      <li><Icon name="user" size={28} /><div><h2>If you sign in</h2>
        <p>We get your name, email address and picture from GitHub or Google. A cookie keeps you signed in. We no longer save the sign-in keys they issue.</p>
        <p>If you connect GitHub so we can prepare a fix, its key stays in that encrypted cookie for an hour. We use it to list your repositories, read the files we need and open the pull request you ask for.</p>
        <p>We keep what you save, such as past results, schedules and question lists, until you delete it or ask us to. Shared reports stop working after 30 days, or sooner if you withdraw them.</p></div></li>
      <li><Icon name="tick" size={28} /><div><h2>Only if you allow it</h2>
        <p>We count visits and actions, such as starting a check, under a random number kept in your browser. The websites you check are left out, and we keep the counts for up to a year. You can turn this off at the bottom of any page.</p></div></li>
      <li><Icon name="shield" size={28} /><div><h2>Who else handles it</h2>
        <p>Vercel hosts the site in the United States and keeps short-term technical logs. A database company stores what&apos;s described above. GitHub or Google handles sign-in if you choose it. Resend delivers alerts and handles email to our support address.</p>
        <p>If you compare answers to customer questions, those questions and short passages from the websites go to OpenAI, through Vercel, to be judged. We don&apos;t send who you are, and we don&apos;t keep the questions.</p></div></li>
      <li><Icon name="mention" size={28} /><div><h2>Your choices</h2>
        <p>Write to {mail} to get a copy of your data, correct it, or have it or your account deleted. If you&apos;re in the UK and unhappy with our answer, you can complain to the <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner&apos;s Office</a>.</p></div></li>
    </ul>
    <h2>Why we&apos;re allowed to use it</h2>
    <p>We use data to run the checks you ask for and protect the service (our legitimate interests), to provide your account (our agreement with you), and to count visits (your consent).</p>
    <h2>Who runs LLMScore</h2>
    <p>{OPERATOR.name} runs LLMScore and is responsible for the data described here. It is registered in {OPERATOR.place}, company number {OPERATOR.number}, at {OPERATOR.address}. Write to {mail}.</p>
    <p className="updated">Last updated 28 December 2026.</p>
  </main>;
}
