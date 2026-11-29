import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";
import { InventoryQuantityPatchSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid item ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = InventoryQuantityPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quantity update.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const updated = repo.updateInventoryQuantity(
    auth.session.cafeId,
    id,
    parsed.data.quantityLeft,
    parsed.data.closesInMinutes
  );

  if (!updated) {
    return NextResponse.json(
      { error: "Inventory item not found." },
      { status: 404 }
    );
  }

  radarEventBus.publish({
    type: "inventory.updated",
    cafeId: auth.session.cafeId,
    timestamp: updated.updatedAt,
    payload: { itemId: updated.id, quantityLeft: updated.quantityLeft },
  });

  return NextResponse.json({ item: updated });
}
