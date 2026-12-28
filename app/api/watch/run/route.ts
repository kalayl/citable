import { askDue } from "@/lib/mentions";
import { runDue } from "@/lib/watch";
import { answer, ok } from "@/lib/watch-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
/** Called every ten minutes by the schedule in vercel.json. It needs no password: it only does work that is due, once, and says only how much. */
export const GET = () => answer(async () => {
  const [done, asked] = await Promise.all([runDue(), askDue()]);
  // One line a run, so it is easy to see that the schedule works.
  console.log(`[watch] schedule ran: ${done.checked} checked, ${done.sent} emailed, ${asked} AI answers`);
  return ok({ ...done, asked });
});
