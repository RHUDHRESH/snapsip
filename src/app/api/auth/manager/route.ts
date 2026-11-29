import { NextResponse } from "next/server";
import {
  attachSessionCookie,
  authenticateManagerCredentials,
  signSessionToken,
} from "@/lib/auth";
import { extractClientKey, rateLimiter } from "@/lib/rate-limit";
import { ManagerLoginSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const clientKey = `auth:manager:${extractClientKey(request)}`;
  const rl = rateLimiter.check(clientKey, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Account sign-in temporarily throttled." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON payload." }, { status: 400 });
  }

  const parsed = ManagerLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid email and password (min 8 chars) are required." },
      { status: 400 }
    );
  }

  const valid = authenticateManagerCredentials(
    parsed.data.email,
    parsed.data.password
  );
  if (!valid) {
    return NextResponse.json(
      { error: "Invalid manager credentials." },
      { status: 401 }
    );
  }

  const ttlSeconds = 60 * 60 * 8;
  const token = await signSessionToken({
    sub: `mgr:${parsed.data.email.toLowerCase()}`,
    role: "manager",
    cafeId: parsed.data.cafeId,
    displayName: "Roast Lab Manager",
    ttlSeconds,
  });

  const response = NextResponse.json({
    authenticated: true,
    role: "manager",
    cafeId: parsed.data.cafeId,
    displayName: "Roast Lab Manager",
  });
  attachSessionCookie(response, token, ttlSeconds);
  return response;
}
