import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import { TicketClaimSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["customer", "manager"]);
  if (!auth.ok) return auth.response;

  const rl = rateLimiter.check(
    `ticket:claim:${extractClientKey(request, auth.session.sub)}`,
    30,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many ticket claims. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = TicketClaimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid ticket claim payload.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const claimed = repo.claimTicketAndRescuePastry({
    cafeId: parsed.data.cafeId,
    scanId: parsed.data.scanId,
    ticketCode: parsed.data.ticketCode,
    drinkName: parsed.data.drinkName,
    pastryId: parsed.data.pastryId ?? null,
  });

  radarEventBus.publish({
    type: "ticket.claimed",
    cafeId: parsed.data.cafeId,
    timestamp: new Date().toISOString(),
    payload: {
      claimId: claimed.claimId,
      ticketCode: parsed.data.ticketCode,
      drinkName: parsed.data.drinkName,
      pastryRescued: claimed.pastryRescued,
      pastryName: claimed.pastryName,
      wasteRescuedCents: claimed.wasteRescuedCents,
    },
  });

  return NextResponse.json(claimed, { status: 200 });
}
