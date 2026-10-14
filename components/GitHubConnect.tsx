export default function GitHubConnect(_props: { domain: string; categories: { name: string; key?: string; score: number }[] }) {
  return <aside className="border rounded p-4 mt-6"><h3 className="font-bold">Review fixes before changing your site</h3><p>Automatic GitHub PR execution is disabled in this preview pending repository approval, account binding and atomic usage reservations. Follow the report's fix instructions manually and review your own diff before merging. No repository changes happen automatically.</p></aside>;
}
