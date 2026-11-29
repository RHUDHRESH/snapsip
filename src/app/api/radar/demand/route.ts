import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { DEFAULT_CAFE_ID, getRepository } from "@/lib/db";
import { getAiProviderStatus } from "@/lib/gemini";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const cafeId =
    searchParams.get("cafeId") || auth.session.cafeId || DEFAULT_CAFE_ID;
  const windowMinutes = Math.min(
    1440,
    Math.max(15, Number(searchParams.get("windowMinutes")) || 180)
  );

  const repo = getRepository();
  const snapshot = repo.getFlavorDemandSnapshot(cafeId, windowMinutes);
  const inventory = repo.listInventory(cafeId);
  const combos = repo.listFlashCombos(cafeId);
  const aiProvider = getAiProviderStatus();

  return NextResponse.json({
    snapshot,
    inventory,
    combos,
    geminiLive: aiProvider.live,
    aiProvider,
  });
}
