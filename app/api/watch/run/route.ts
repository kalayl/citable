import { runDue } from "@/lib/watch";
import { answer, ok } from "@/lib/watch-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
/** Called every ten minutes by the schedule in vercel.json. It needs no password: it only does work that is due, once, and says only how much. */
export const GET = () => answer(async () => ok(await runDue()));
