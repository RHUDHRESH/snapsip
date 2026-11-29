import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";
import { generateWasteRadarFlashCombos } from "@/lib/gemini";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import { FlashComboRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const rl = rateLimiter.check(
    `radar:combos:${extractClientKey(request, auth.session.sub)}`,
    15,
    10 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Flash combo generation rate limit reached." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = FlashComboRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid flash combo parameters.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const cafeId = parsed.data.cafeId || auth.session.cafeId;
  const repo = getRepository();
  const demand = repo.getFlavorDemandSnapshot(cafeId, 180);
  const inventory = repo.listInventory(cafeId);

  const generated = await generateWasteRadarFlashCombos({
    cafeId,
    demand,
    inventory,
    maxDiscountPercent: parsed.data.maxDiscountPercent,
    closingWindowMinutes: parsed.data.closingWindowMinutes,
  });

  if (generated.combos.length > 0) {
    repo.saveFlashCombos(generated.combos);
    radarEventBus.publish({
      type: "combo.generated",
      cafeId,
      timestamp: new Date().toISOString(),
      payload: { count: generated.combos.length, engine: generated.engine },
    });
  }

  return NextResponse.json(
    {
      engine: generated.engine,
      modelUsed: generated.modelUsed,
      combos: generated.combos,
    },
    { headers: { "X-SnapSip-Engine": generated.engine } }
  );
}
