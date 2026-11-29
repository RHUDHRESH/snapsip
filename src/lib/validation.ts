import { z } from "zod";

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MiB strict server cap

export const MILK_PREFERENCES = [
  "any",
  "whole",
  "oat",
  "almond",
  "soy",
  "coconut",
  "none",
] as const;

export const TEMP_PREFERENCES = ["auto", "iced", "hot"] as const;

export const DIETARY_FLAGS = [
  "dairy-free",
  "low-sugar",
  "decaf-friendly",
  "nut-free",
] as const;

export const TasteProfileSchema = z.object({
  kick: z.number().int().min(0).max(100),
  sweet: z.number().int().min(0).max(100),
  vibe: z.number().int().min(0).max(100),
  milkPref: z.enum(MILK_PREFERENCES).default("any"),
  tempPref: z.enum(TEMP_PREFERENCES).default("auto"),
  dietaryFlags: z.array(z.enum(DIETARY_FLAGS)).max(4).default([]),
  cardLabel: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z0-9\s\-+.'&]+$/, "Label contains unsupported characters")
    .optional(),
});

export const ScanRequestSchema = z.object({
  cafeId: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .default("roast-lab-flagship"),
  profile: TasteProfileSchema,
  /** Base64 data URL or raw base64 payload (optional if useSampleMenu is true) */
  imageBase64: z.string().max(Math.ceil(MAX_IMAGE_BYTES * 1.4)).optional(),
  useSampleMenu: z.boolean().default(false),
  menuHintText: z.string().trim().max(400).optional(),
});

export const ManagerLoginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  cafeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/)
    .default("roast-lab-flagship"),
});

export const CustomerSessionSchema = z.object({
  cafeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/)
    .default("roast-lab-flagship"),
  nickname: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9\s\-_]+$/)
    .optional(),
});

export const InventoryUpdateSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(2).max(80),
  category: z.enum(["pastry", "savory", "bakery", "cold-case"]),
  quantityLeft: z.number().int().min(0).max(500),
  unitCostCents: z.number().int().min(10).max(50000),
  retailPriceCents: z.number().int().min(50).max(100000),
  flavorTags: z.array(z.string().trim().min(1).max(24)).min(1).max(6),
  closesInMinutes: z.number().int().min(5).max(720),
});

export const InventoryQuantityPatchSchema = z.object({
  quantityLeft: z.number().int().min(0).max(500),
  closesInMinutes: z.number().int().min(5).max(720).optional(),
});

export const FlashComboRequestSchema = z.object({
  cafeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/)
    .default("roast-lab-flagship"),
  maxDiscountPercent: z.number().int().min(10).max(50).default(30),
  closingWindowMinutes: z.number().int().min(15).max(360).default(120),
});

export const TasteCardImportSchema = z.object({
  token: z.string().trim().min(20).max(4096),
});

export const TicketClaimSchema = z.object({
  cafeId: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/)
    .default("roast-lab-flagship"),
  scanId: z.string().trim().min(4).max(64),
  ticketCode: z.string().trim().min(4).max(16),
  drinkName: z.string().trim().min(2).max(100),
  pastryId: z.string().trim().min(2).max(64).nullable().optional(),
  discountedPriceCents: z.number().int().min(0).max(100000).optional(),
});

/** Strict validation schema for LLM structured scan output (prompt-injection defense) */
export const GeminiScanResponseSchema = z.object({
  aiReasoningSteps: z.array(z.string().trim().min(3).max(400)).min(1).max(5).optional(),
  matchedDrink: z.object({
    name: z.string().trim().min(1).max(120),
    menuSection: z.string().trim().min(1).max(80),
    price: z.string().trim().min(1).max(32),
    matchScore: z.number().min(0).max(100),
    tastingNotes: z.array(z.string().trim().min(1).max(48)).min(1).max(6),
    whyItMatches: z.string().trim().min(5).max(450),
  }),
  runnerUp: z.object({
    name: z.string().trim().min(1).max(120),
    price: z.string().trim().min(1).max(32),
    whyConsider: z.string().trim().min(5).max(350),
  }),
  baristaTicket: z.object({
    baseDrink: z.string().trim().min(1).max(120),
    size: z.string().trim().min(1).max(40),
    temperature: z.enum(["Iced", "Hot"]),
    espressoSpec: z.string().trim().min(1).max(120),
    milkSpec: z.string().trim().min(1).max(120),
    syrupSpec: z.string().trim().min(1).max(120),
    extraModifiers: z.array(z.string().trim().min(1).max(100)).max(6),
    shorthandCallout: z.string().trim().min(2).max(180),
    estimatedPrice: z.string().trim().min(1).max(32),
  }),
  smartPairingChoice: z
    .object({
      pastryName: z.string().trim().min(1).max(120),
      discountPercent: z.number().int().min(10).max(45),
      pairingReason: z.string().trim().min(5).max(400),
    })
    .nullable()
    .optional(),
  extractedMenuSignals: z.object({
    detectedMenuItemsCount: z.number().int().min(1).max(200),
    dominantFlavorTags: z.array(z.string().trim().min(1).max(40)).min(1).max(8),
    inferredTemperature: z.enum(["Iced", "Hot"]),
    inferredMilk: z.enum(MILK_PREFERENCES),
  }),
});

export const GeminiFlashComboItemSchema = z.object({
  title: z.string().trim().min(3).max(120),
  drinkItem: z.string().trim().min(2).max(120),
  pastryItemName: z.string().trim().min(2).max(120),
  discountPercent: z.number().int().min(10).max(50),
  targetCravingSummary: z.string().trim().min(5).max(300),
  counterCopy: z.string().trim().min(5).max(300),
  rationale: z.string().trim().min(5).max(400),
});

export const GeminiFlashComboResponseSchema = z.object({
  combos: z.array(GeminiFlashComboItemSchema).min(1).max(4),
});

export type VerifiedImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface ValidatedImagePayload {
  mimeType: VerifiedImageMime;
  buffer: Buffer;
  base64Data: string;
  sizeBytes: number;
}

/**
 * Inspects leading binary magic bytes to verify actual file type rather than
 * trusting client-supplied MIME strings or extensions.
 */
export function detectImageMimeFromMagicBytes(
  buf: Buffer
): VerifiedImageMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Strips optional data URI prefix, decodes base64 strictly, enforces MAX_IMAGE_BYTES,
 * and validates JPEG/PNG/WebP magic bytes.
 */
export function validateAndDecodeImageBase64(
  rawInput: string
): ValidatedImagePayload {
  const trimmed = rawInput.trim();
  const dataUriMatch = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(
    trimmed
  );
  const pureBase64 = (dataUriMatch?.[2] ?? trimmed).replace(/\s+/g, "");

  if (!pureBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(pureBase64)) {
    throw new Error("INVALID_IMAGE_ENCODING: Payload is not valid base64.");
  }

  // Quick pre-decode size guard to prevent unnecessary memory allocation
  const estimatedBytes = Math.floor((pureBase64.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    throw new Error(
      `IMAGE_TOO_LARGE: Image exceeds ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))}MB limit.`
    );
  }

  const buffer = Buffer.from(pureBase64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(
      `IMAGE_TOO_LARGE: Decoded image must be between 1B and ${MAX_IMAGE_BYTES} bytes.`
    );
  }

  const mimeType = detectImageMimeFromMagicBytes(buffer);
  if (!mimeType) {
    throw new Error(
      "UNSUPPORTED_IMAGE_FORMAT: Only verified JPEG, PNG, and WebP images are permitted."
    );
  }

  return {
    mimeType,
    buffer,
    base64Data: pureBase64,
    sizeBytes: buffer.length,
  };
}
