import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";
import { InventoryUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const repo = getRepository();
  return NextResponse.json({
    cafeId: auth.session.cafeId,
    inventory: repo.listInventory(auth.session.cafeId),
  });
}

export async function POST(request: Request) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = InventoryUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid inventory item payload.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const saved = repo.upsertInventoryItem(auth.session.cafeId, parsed.data);

  radarEventBus.publish({
    type: "inventory.updated",
    cafeId: auth.session.cafeId,
    timestamp: saved.updatedAt,
    payload: { itemId: saved.id, quantityLeft: saved.quantityLeft },
  });

  return NextResponse.json({ item: saved }, { status: 201 });
}
