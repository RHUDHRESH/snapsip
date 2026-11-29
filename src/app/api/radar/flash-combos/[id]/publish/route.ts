import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid combo id." }, { status: 400 });
  }

  const repo = getRepository();
  const published = repo.publishFlashCombo(auth.session.cafeId, id);
  if (!published) {
    return NextResponse.json(
      { error: "Flash combo not found for this café." },
      { status: 404 }
    );
  }

  radarEventBus.publish({
    type: "combo.published",
    cafeId: auth.session.cafeId,
    timestamp: new Date().toISOString(),
    payload: { comboId: published.id, title: published.title },
  });

  return NextResponse.json({ combo: published });
}
