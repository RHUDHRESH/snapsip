import { NextResponse } from "next/server";
import { DEFAULT_CAFE_ID, getRepository } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const cafeId = searchParams.get("cafeId") || DEFAULT_CAFE_ID;
  const repo = getRepository();
  const combos = repo.listFlashCombos(cafeId, "published");
  return NextResponse.json({ cafeId, combos });
}
