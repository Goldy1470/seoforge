import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/db/client";

export async function GET(request: Request) {
  const { orgId, userId } = await auth();
  const url = new URL(request.url);
  const reportId = url.searchParams.get("reportId") ?? "";
  const value = url.searchParams.get("value");
  if (!orgId || !userId) {
    // Come back to this exact link after signing in, so the answer isn't lost.
    const signIn = new URL("/sign-in", url.origin);
    signIn.searchParams.set("redirect_url", `${url.pathname}${url.search}`);
    return NextResponse.redirect(signIn);
  }
  if (!/^[0-9a-f-]{36}$/i.test(reportId) || !["yes", "no"].includes(value ?? "")) return NextResponse.json({ error: "This feedback link is invalid." }, { status: 400 });
  const db = createServiceClient();
  if (!db) return NextResponse.json({ error: "Feedback is unavailable." }, { status: 503 });
  const { data: report, error: reportError } = await db.from("reports").select("id").eq("org_id", orgId).eq("id", reportId).maybeSingle();
  if (reportError || !report) return NextResponse.json({ error: "This report is not available in the selected organization." }, { status: 404 });
  const { error } = await db.from("report_feedback").upsert({ org_id: orgId, report_id: reportId, user_id: userId, useful: value === "yes" }, { onConflict: "report_id,user_id" });
  if (error) return NextResponse.json({ error: "Could not record feedback." }, { status: 500 });
  return NextResponse.redirect(new URL("/reports?feedback=recorded", url.origin));
}
