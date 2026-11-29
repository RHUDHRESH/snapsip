import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type {
  SessionClaims,
  SignedTasteCardPayload,
  TasteProfile,
  UserRole,
} from "./types";
import { TasteProfileSchema } from "./validation";

export const SESSION_COOKIE_NAME = "snapsip_session";
export const TASTE_CARD_COOKIE_NAME = "snapsip_taste_card";

const JWT_ISSUER = "snapsip.auth";
const JWT_AUDIENCE = "snapsip.api";
const TASTE_CARD_AUDIENCE = "snapsip.taste-card";

const DEV_JWT_FALLBACK =
  "snapsip-dev-only-jwt-secret-replace-in-prod-32bytes";
const DEV_TASTE_CARD_FALLBACK =
  "snapsip-dev-only-taste-card-secret-replace-in-prod";

function getSecretBytes(
  envVarName: "JWT_SECRET" | "TASTE_CARD_SECRET",
  devFallback: string
): Uint8Array {
  const configured = process.env[envVarName];
  if (configured && configured.length >= 32) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `SECURITY_MISCONFIGURATION: ${envVarName} must be set (>= 32 chars) in production.`
    );
  }
  return new TextEncoder().encode(devFallback);
}

/**
 * Computes a salted scrypt hash and compares in constant time to prevent
 * timing side-channel attacks against manager credentials.
 */
export function hashPasswordScrypt(password: string, saltHex?: string): string {
  const salt = saltHex ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordScrypt(
  password: string,
  encodedHash: string
): boolean {
  const parts = encodedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

// Lazily derived manager credential record (never compares raw strings)
let cachedManagerRecord: { email: string; passwordHash: string } | null = null;

function getConfiguredManagerRecord(): { email: string; passwordHash: string } {
  const email = (
    process.env.MANAGER_EMAIL || "manager@roastlab.cafe"
  ).toLowerCase();
  const rawPassword = process.env.MANAGER_PASSWORD || "barista-radar-2026";
  if (cachedManagerRecord && cachedManagerRecord.email === email) {
    return cachedManagerRecord;
  }
  cachedManagerRecord = {
    email,
    passwordHash: hashPasswordScrypt(rawPassword),
  };
  return cachedManagerRecord;
}

export function authenticateManagerCredentials(
  email: string,
  password: string
): boolean {
  const record = getConfiguredManagerRecord();
  const normalizedEmail = email.trim().toLowerCase();
  // Always execute scrypt verification even on email mismatch to equalize response time
  const passwordMatch = verifyPasswordScrypt(password, record.passwordHash);
  const emailMatch =
    normalizedEmail.length === record.email.length &&
    crypto.timingSafeEqual(
      Buffer.from(normalizedEmail),
      Buffer.from(record.email)
    );
  return emailMatch && passwordMatch;
}

export async function signSessionToken(params: {
  sub: string;
  role: UserRole;
  cafeId: string;
  displayName: string;
  ttlSeconds?: number;
}): Promise<string> {
  const secret = getSecretBytes("JWT_SECRET", DEV_JWT_FALLBACK);
  const ttl = params.ttlSeconds ?? (params.role === "manager" ? 60 * 60 * 8 : 60 * 60 * 24);

  return new SignJWT({
    role: params.role,
    cafeId: params.cafeId,
    displayName: params.displayName,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(params.sub)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(secret);
}

export async function verifySessionToken(
  token: string
): Promise<SessionClaims | null> {
  try {
    const secret = getSecretBytes("JWT_SECRET", DEV_JWT_FALLBACK);
    const { payload } = await jwtVerify(token, secret, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      (payload.role !== "customer" && payload.role !== "manager") ||
      typeof payload.cafeId !== "string" ||
      typeof payload.displayName !== "string" ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      role: payload.role,
      cafeId: payload.cafeId,
      displayName: payload.displayName,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Signs a PII-free Taste Card using an isolated signing secret and audience so
 * it is portable across cafés but can never elevate or impersonate a session JWT.
 */
export async function signTasteCardToken(profile: TasteProfile): Promise<string> {
  const sanitized = TasteProfileSchema.parse(profile);
  const secret = getSecretBytes("TASTE_CARD_SECRET", DEV_TASTE_CARD_FALLBACK);

  return new SignJWT({
    kind: "snapsip-taste-card",
    version: 1,
    profile: sanitized,
    issuedAt: new Date().toISOString(),
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(JWT_ISSUER)
    .setAudience(TASTE_CARD_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("180d")
    .sign(secret);
}

export async function verifyTasteCardToken(
  token: string
): Promise<SignedTasteCardPayload | null> {
  try {
    const secret = getSecretBytes("TASTE_CARD_SECRET", DEV_TASTE_CARD_FALLBACK);
    const { payload } = await jwtVerify(token, secret, {
      issuer: JWT_ISSUER,
      audience: TASTE_CARD_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (payload.kind !== "snapsip-taste-card" || payload.version !== 1) {
      return null;
    }

    const parsedProfile = TasteProfileSchema.safeParse(payload.profile);
    if (!parsedProfile.success) return null;

    return {
      kind: "snapsip-taste-card",
      version: 1,
      profile: parsedProfile.data,
      issuedAt:
        typeof payload.issuedAt === "string"
          ? payload.issuedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractBearerOrCookieToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) return bearer;
  }
  return parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
}

export async function getSessionFromRequest(
  request: Request
): Promise<SessionClaims | null> {
  const token = extractBearerOrCookieToken(request);
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireRole(
  request: Request,
  allowedRoles: UserRole[]
): Promise<
  | { ok: true; session: SessionClaims }
  | { ok: false; response: NextResponse }
> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required. Sign in to obtain a valid session." },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Forbidden: route requires role [${allowedRoles.join(", ")}], got [${session.role}].`,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, session };
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  maxAgeSeconds: number
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function attachTasteCardCookie(
  response: NextResponse,
  token: string
): void {
  response.cookies.set(TASTE_CARD_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}
