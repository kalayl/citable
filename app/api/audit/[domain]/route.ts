import { NextRequest, NextResponse } from "next/server";
import { getCachedAudit } from "@/lib/audit";
import { toReport } from "@/lib/verdict";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
) {
  const { domain } = await params;
  const result = await getCachedAudit(decodeURIComponent(domain));
  const reportOnly = req.nextUrl.searchParams.get("view") === "report";
  if (!result || (reportOnly && !result.verdict)) {
    return NextResponse.json(
      { error: "No recent audit for this domain. Run POST /api/audit first." },
      { status: 404 }
    );
  }
  return NextResponse.json(reportOnly ? toReport(result) : result);
}
