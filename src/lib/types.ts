export type UserRole = "customer" | "manager";

export type MilkPreference =
  | "any"
  | "whole"
  | "oat"
  | "almond"
  | "soy"
  | "coconut"
  | "none";

export type TemperaturePreference = "auto" | "iced" | "hot";

export type DietaryFlag =
  | "dairy-free"
  | "low-sugar"
  | "decaf-friendly"
  | "nut-free";

export interface TasteProfile {
  /** 0 = decaf / mellow, 100 = bold double ristretto */
  kick: number;
  /** 0 = dry / unsweetened, 100 = dessert sweet */
  sweet: number;
  /** 0 = crisp / bright / iced, 100 = cozy / velvety / spiced */
  vibe: number;
  milkPref: MilkPreference;
  tempPref: TemperaturePreference;
  dietaryFlags: DietaryFlag[];
  cardLabel?: string;
}

export interface BaristaTicket {
  ticketCode: string;
  baseDrink: string;
  size: string;
  temperature: "Iced" | "Hot";
  espressoSpec: string;
  milkSpec: string;
  syrupSpec: string;
  extraModifiers: string[];
  shorthandCallout: string;
  estimatedPrice: string;
}

export interface SmartPastryPairing {
  pastryId: string;
  pastryName: string;
  originalPriceCents: number;
  discountedPriceCents: number;
  discountPercent: number;
  quantityLeft: number;
  closesInMinutes: number;
  pairingReason: string;
}

export type AiEngineType = "nvidia-nim" | "gemini" | "demo-fallback";

export interface AiProviderStatus {
  live: boolean;
  engine: AiEngineType;
  label: string;
  model: string;
}

export interface ScanMatchResult {
  scanId: string;
  cafeId: string;
  engine: AiEngineType;
  modelUsed: string;
  createdAt: string;
  aiReasoningSteps: string[];
  matchedDrink: {
    name: string;
    menuSection: string;
    price: string;
    matchScore: number;
    tastingNotes: string[];
    whyItMatches: string;
  };
  runnerUp: {
    name: string;
    price: string;
    whyConsider: string;
  };
  baristaTicket: BaristaTicket;
  smartPairing: SmartPastryPairing | null;
  extractedMenuSignals: {
    detectedMenuItemsCount: number;
    dominantFlavorTags: string[];
    inferredTemperature: "Iced" | "Hot";
    inferredMilk: MilkPreference;
  };
}

export interface InventoryItem {
  id: string;
  cafeId: string;
  name: string;
  category: "pastry" | "savory" | "bakery" | "cold-case";
  quantityLeft: number;
  unitCostCents: number;
  retailPriceCents: number;
  flavorTags: string[];
  closesInMinutes: number;
  updatedAt: string;
}

export interface FlashCombo {
  id: string;
  cafeId: string;
  title: string;
  drinkItem: string;
  pastryItemId: string | null;
  pastryItemName: string;
  originalPriceCents: number;
  comboPriceCents: number;
  discountPercent: number;
  estimatedWasteSavedCents: number;
  targetCravingSummary: string;
  counterCopy: string;
  rationale: string;
  status: "draft" | "published" | "expired";
  publishedAt: string | null;
  createdAt: string;
}

export interface DemandBucket {
  label: string;
  count: number;
  sharePercent: number;
}

export interface FlavorDemandSnapshot {
  cafeId: string;
  generatedAt: string;
  windowMinutes: number;
  totalScans: number;
  avgKick: number;
  avgSweet: number;
  avgVibe: number;
  icedSharePercent: number;
  hotSharePercent: number;
  topFlavorTags: DemandBucket[];
  milkBreakdown: DemandBucket[];
  topMatchedDrinks: DemandBucket[];
  recentScans: Array<{
    id: string;
    matchedDrink: string;
    kick: number;
    sweet: number;
    vibe: number;
    temperature: "Iced" | "Hot";
    milk: MilkPreference;
    flavorTags: string[];
    createdAt: string;
  }>;
  atRiskValueCents: number;
  wasteRescuedCents: number;
  pastriesRescuedCount: number;
  activePublishedCombos: FlashCombo[];
}

export interface SessionClaims {
  sub: string;
  role: UserRole;
  cafeId: string;
  displayName: string;
  iat: number;
  exp: number;
}

export interface SignedTasteCardPayload {
  kind: "snapsip-taste-card";
  version: 1;
  profile: TasteProfile;
  issuedAt: string;
}
