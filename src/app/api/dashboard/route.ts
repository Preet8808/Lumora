import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { DashboardService } from "@/lib/services/recommendations.service";
import { serverError } from "@/lib/api/http";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // One library fetch + one stats aggregate, sections derived in memory.
    const dashboard = await DashboardService.getDashboardData(session.id, {
      continue: 4,
      quickWins: 4,
      recommendations: 4,
      recent: 6,
    });

    return NextResponse.json(dashboard);
  } catch (error) {
    return serverError("Dashboard API error", error);
  }
}
