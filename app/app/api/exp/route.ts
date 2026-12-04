import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/db/client";
import { EVENT_NAMES, isVariant } from "@/lib/experiments";

const Body = z.object({
  experiment: z.string().max(64),
  variant: z.string().max(64),
  event: z.enum(EVENT_NAMES),
  visitorId: z.string().min(8).max(64),
  meta: z.record(z.string().max(40), z.union([z.string().max(200), z.number()])).optional(),
});

/** Records one A/B test event. Anonymous: a random visitor id, no personal data. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isVariant(parsed.data.experiment, parsed.data.variant)) {
    return NextResponse.json({ error: "invalid event" }, { status: 400 });
  }
  const { experiment, variant, event, visitorId, meta } = parsed.data;
  const db = createServiceClient();
  if (!db) return NextResponse.json({ stored: false }, { status: 202 });

  const { error } = await db
    .from("experiment_events")
    .insert({ experiment, variant, event, visitor_id: visitorId, meta: meta ?? {} });
  if (error) return NextResponse.json({ stored: false }, { status: 202 });
  return NextResponse.json({ stored: true }, { status: 201 });
}
