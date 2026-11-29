import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { attachSessionCookie, signSessionToken } from "@/lib/auth";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import { CustomerSessionSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rl = rateLimiter.check(
    `auth:customer:${extractClientKey(request)}`,
    30,
    10 * 60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many session requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = CustomerSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid customer session parameters.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const ttlSeconds = 60 * 60 * 24;
  const sub = `cust-${crypto.randomUUID().slice(0, 12)}`;
  const displayName = parsed.data.nickname || "Guest Sipper";

  const token = await signSessionToken({
    sub,
    role: "customer",
    cafeId: parsed.data.cafeId,
    displayName,
    ttlSeconds,
  });

  const response = NextResponse.json({
    authenticated: true,
    role: "customer",
    cafeId: parsed.data.cafeId,
    displayName,
  });
  attachSessionCookie(response, token, ttlSeconds);
  return response;
}
