import { describe, expect, it } from "vitest";
import {
  hashPasswordScrypt,
  requireRole,
  signSessionToken,
  signTasteCardToken,
  verifyPasswordScrypt,
  verifySessionToken,
  verifyTasteCardToken,
} from "@/lib/auth";
import { DEFAULT_CAFE_ID, SnapSipRepository } from "@/lib/db";
import {
  buildDeterministicFlashCombos,
  extractJsonObjectFromLlmText,
  runDeterministicMenuMatch,
} from "@/lib/gemini";
import { BoundedRateLimiter } from "@/lib/rate-limit";
import {
  detectImageMimeFromMagicBytes,
  MAX_IMAGE_BYTES,
  validateAndDecodeImageBase64,
} from "@/lib/validation";

describe("SnapSip Security: Magic-Byte Image Validation", () => {
  it("accepts genuine PNG, JPEG, and WebP headers", () => {
    const pngBuf = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const jpgBuf = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const webpBuf = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageMimeFromMagicBytes(pngBuf)).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(jpgBuf)).toBe("image/jpeg");
    expect(detectImageMimeFromMagicBytes(webpBuf)).toBe("image/webp");

    const decoded = validateAndDecodeImageBase64(
      `data:image/png;base64,${pngBuf.toString("base64")}`
    );
    expect(decoded.mimeType).toBe("image/png");
    expect(decoded.sizeBytes).toBe(pngBuf.length);
  });

  it("rejects spoofed image/png MIME containing SVG/XSS payload", () => {
    const svgPayload = Buffer.from("<svg><script>alert(1)</script></svg>");
    const spoofed = `data:image/png;base64,${svgPayload.toString("base64")}`;
    expect(() => validateAndDecodeImageBase64(spoofed)).toThrow(
      /UNSUPPORTED_IMAGE_FORMAT/
    );
  });

  it("rejects oversized payloads exceeding 6 MiB", () => {
    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1024, 0xff);
    expect(() =>
      validateAndDecodeImageBase64(oversized.toString("base64"))
    ).toThrow(/IMAGE_TOO_LARGE/);
  });
});

describe("SnapSip Security: Scrypt, JWT RBAC & Taste Card Isolation", () => {
  it("verifies salted scrypt hashes in constant time", () => {
    const hash = hashPasswordScrypt("barista-radar-2026");
    expect(verifyPasswordScrypt("barista-radar-2026", hash)).toBe(true);
    expect(verifyPasswordScrypt("wrong-password-123", hash)).toBe(false);
  });

  it("enforces strict RBAC between Customer (403) and Manager (200) routes", async () => {
    const customerToken = await signSessionToken({
      sub: "cust-123",
      role: "customer",
      cafeId: DEFAULT_CAFE_ID,
      displayName: "Guest",
    });
    const managerToken = await signSessionToken({
      sub: "mgr-1",
      role: "manager",
      cafeId: DEFAULT_CAFE_ID,
      displayName: "Manager",
    });

    const unauthReq = new Request("http://localhost/api/radar/demand");
    const unauthCheck = await requireRole(unauthReq, ["manager"]);
    expect(unauthCheck.ok).toBe(false);
    if (!unauthCheck.ok) expect(unauthCheck.response.status).toBe(401);

    const custReq = new Request("http://localhost/api/radar/demand", {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    const custCheck = await requireRole(custReq, ["manager"]);
    expect(custCheck.ok).toBe(false);
    if (!custCheck.ok) expect(custCheck.response.status).toBe(403);

    const mgrReq = new Request("http://localhost/api/radar/demand", {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    const mgrCheck = await requireRole(mgrReq, ["manager"]);
    expect(mgrCheck.ok).toBe(true);
    if (mgrCheck.ok) expect(mgrCheck.session.role).toBe("manager");
  });

  it("prevents signed Taste Cards from being replayed as session JWTs", async () => {
    const cardToken = await signTasteCardToken({
      kick: 80,
      sweet: 40,
      vibe: 65,
      milkPref: "oat",
      tempPref: "iced",
      dietaryFlags: ["dairy-free"],
      cardLabel: "Morning Rocket",
    });

    const verifiedCard = await verifyTasteCardToken(cardToken);
    expect(verifiedCard?.profile.kick).toBe(80);
    expect(verifiedCard?.profile.milkPref).toBe("oat");

    // Must fail session verification (isolated secret + audience)
    const asSession = await verifySessionToken(cardToken);
    expect(asSession).toBeNull();

    // Tampered token must fail Taste Card verification
    const tampered = `${cardToken.slice(0, -4)}AAAA`;
    expect(await verifyTasteCardToken(tampered)).toBeNull();
  });
});

describe("SnapSip Performance: O(1) Bounded Rate Limiter", () => {
  it("throttles requests beyond limit and evicts oldest keys at capacity", () => {
    const limiter = new BoundedRateLimiter(3);
    const t0 = 1_000_000;

    expect(limiter.check("ip-a", 2, 60_000, t0).allowed).toBe(true);
    expect(limiter.check("ip-a", 2, 60_000, t0 + 100).allowed).toBe(true);
    const blocked = limiter.check("ip-a", 2, 60_000, t0 + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // After window expiry, counter resets cleanly
    expect(limiter.check("ip-a", 2, 60_000, t0 + 61_000).allowed).toBe(true);

    // Fill past maxKeys (3) to verify O(1) bounded eviction without throwing
    limiter.check("ip-b", 2, 60_000, t0 + 61_001);
    limiter.check("ip-c", 2, 60_000, t0 + 61_002);
    limiter.check("ip-d", 2, 60_000, t0 + 61_003);
    expect(limiter.check("ip-e", 2, 60_000, t0 + 61_004).allowed).toBe(true);
  });
});

describe("SnapSip Core: Menu Matcher, SQLite Demand Radar & Flash Combos", () => {
  it("extracts strict JSON from NVIDIA NIM responses with <think> blocks or code fences", () => {
    const raw =
      '<think>Comparing Kick 80 and Oat milk...</think>\n```json\n{"matchedDrink":"Cortado","score":95}\n```';
    const parsed = JSON.parse(extractJsonObjectFromLlmText(raw));
    expect(parsed.matchedDrink).toBe("Cortado");
    expect(parsed.score).toBe(95);
  });

  it("respects dietary flags (nut-free, dairy-free, low-sugar) in barista tickets", () => {
    const result = runDeterministicMenuMatch(
      "scan-test-1",
      DEFAULT_CAFE_ID,
      new Date().toISOString(),
      {
        kick: 65,
        sweet: 75,
        vibe: 85,
        milkPref: "almond",
        tempPref: "hot",
        dietaryFlags: ["nut-free", "dairy-free", "low-sugar"],
      }
    );

    expect(result.matchedDrink.name.toLowerCase()).not.toContain("pistachio");
    expect(result.baristaTicket.milkSpec.toLowerCase()).toContain("oat");
    expect(result.baristaTicket.syrupSpec.toLowerCase()).toContain("half-sweet");
    expect(result.baristaTicket.ticketCode).toMatch(/^SS-[A-F0-9]{4}$/);
  });

  it("persists scans in SQLite, aggregates flavor demand in O(N), and publishes flash combos", () => {
    const repo = new SnapSipRepository(":memory:");

    const initial = repo.getFlavorDemandSnapshot(DEFAULT_CAFE_ID, 180);
    expect(initial.totalScans).toBeGreaterThanOrEqual(5);
    expect(initial.atRiskValueCents).toBeGreaterThan(0);

    const match = runDeterministicMenuMatch(
      "scan-live-01",
      DEFAULT_CAFE_ID,
      new Date().toISOString(),
      {
        kick: 90,
        sweet: 30,
        vibe: 15,
        milkPref: "none",
        tempPref: "iced",
        dietaryFlags: [],
      }
    );

    repo.recordScan({
      scanId: match.scanId,
      cafeId: DEFAULT_CAFE_ID,
      profile: {
        kick: 90,
        sweet: 30,
        vibe: 15,
        milkPref: "none",
        tempPref: "iced",
        dietaryFlags: [],
      },
      result: match,
    });

    const updated = repo.getFlavorDemandSnapshot(DEFAULT_CAFE_ID, 180);
    expect(updated.totalScans).toBe(initial.totalScans + 1);

    const inventory = repo.listInventory(DEFAULT_CAFE_ID);
    const combos = buildDeterministicFlashCombos(
      DEFAULT_CAFE_ID,
      updated,
      inventory,
      30
    );
    expect(combos.length).toBeGreaterThan(0);
    expect(combos[0]!.discountPercent).toBeLessThanOrEqual(30);

    repo.saveFlashCombos(combos);
    const published = repo.publishFlashCombo(DEFAULT_CAFE_ID, combos[0]!.id);
    expect(published?.status).toBe("published");
    expect(published?.publishedAt).toBeTruthy();

    const activeDeals = repo.listFlashCombos(DEFAULT_CAFE_ID, "published");
    expect(activeDeals.some((c) => c.id === combos[0]!.id)).toBe(true);

    repo.close();
  });
});
