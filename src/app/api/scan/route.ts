import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { radarEventBus } from "@/lib/events";
import { analyzeMenuAndMatchDrink } from "@/lib/gemini";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import {
  ScanRequestSchema,
  validateAndDecodeImageBase64,
} from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["customer", "manager"]);
  if (!auth.ok) return auth.response;

  const rl = rateLimiter.check(
    `scan:${extractClientKey(request, auth.session.sub)}`,
    25,
    5 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Scan rate limit exceeded. Please wait before scanning again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = ScanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid scan payload.",
        issues: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { cafeId, profile, imageBase64, useSampleMenu, menuHintText } =
    parsed.data;

  let validatedImage:
    | { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64Data: string }
    | undefined;

  if (imageBase64 && imageBase64.trim().length > 0) {
    try {
      const decoded = validateAndDecodeImageBase64(imageBase64);
      validatedImage = {
        mimeType: decoded.mimeType,
        base64Data: decoded.base64Data,
      };
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Invalid or unsupported image upload.",
        },
        { status: 400 }
      );
    }
  } else if (!useSampleMenu) {
    return NextResponse.json(
      {
        error:
          "Provide a valid menu photo (JPEG/PNG/WebP) or enable Demo Menu Board mode.",
      },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const liveInventory = repo.listInventory(cafeId);

  const result = await analyzeMenuAndMatchDrink({
    cafeId,
    profile,
    inventory: liveInventory,
    image: validatedImage,
    menuHintText,
  });

  repo.recordScan({
    scanId: result.scanId,
    cafeId,
    profile,
    result,
  });

  // Push live anonymized flavor pulse to all connected Café Manager dashboards
  radarEventBus.publish({
    type: "scan.recorded",
    cafeId,
    timestamp: result.createdAt,
    payload: {
      scanId: result.scanId,
      matchedDrink: result.matchedDrink.name,
      temperature: result.extractedMenuSignals.inferredTemperature,
      milk: result.extractedMenuSignals.inferredMilk,
      flavorTags: result.extractedMenuSignals.dominantFlavorTags,
    },
  });

  return NextResponse.json(result, {
    status: 200,
    headers: {
      "X-SnapSip-Engine": result.engine,
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  });
}
