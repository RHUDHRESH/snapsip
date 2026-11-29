import { NextResponse } from "next/server";
import {
  attachTasteCardCookie,
  parseCookieHeader,
  signTasteCardToken,
  TASTE_CARD_COOKIE_NAME,
  verifyTasteCardToken,
} from "@/lib/auth";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import { TasteCardImportSchema, TasteProfileSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const token = parseCookieHeader(
    request.headers.get("cookie"),
    TASTE_CARD_COOKIE_NAME
  );
  if (!token) {
    return NextResponse.json({ hasCard: false, card: null, token: null });
  }

  const verified = await verifyTasteCardToken(token);
  if (!verified) {
    return NextResponse.json({ hasCard: false, card: null, token: null });
  }

  return NextResponse.json({
    hasCard: true,
    card: verified,
    token,
  });
}

export async function POST(request: Request) {
  const rl = rateLimiter.check(
    `tastecard:sign:${extractClientKey(request)}`,
    40,
    10 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = TasteProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Taste Card profile.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const token = await signTasteCardToken(parsed.data);
  const verified = await verifyTasteCardToken(token);

  const response = NextResponse.json({
    hasCard: true,
    card: verified,
    token,
  });
  attachTasteCardCookie(response, token);
  return response;
}

export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = TasteCardImportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Taste Card token format." },
      { status: 400 }
    );
  }

  const verified = await verifyTasteCardToken(parsed.data.token);
  if (!verified) {
    return NextResponse.json(
      {
        error:
          "Taste Card signature verification failed. Token is tampered, expired, or invalid.",
      },
      { status: 400 }
    );
  }

  const response = NextResponse.json({
    hasCard: true,
    card: verified,
    token: parsed.data.token,
  });
  attachTasteCardCookie(response, parsed.data.token);
  return response;
}
