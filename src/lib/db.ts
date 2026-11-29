import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  DemandBucket,
  FlashCombo,
  FlavorDemandSnapshot,
  InventoryItem,
  MilkPreference,
  ScanMatchResult,
  TasteProfile,
} from "./types";

export const DEFAULT_CAFE_ID = "roast-lab-flagship";

export interface StoredScanInput {
  scanId: string;
  cafeId: string;
  profile: TasteProfile;
  result: ScanMatchResult;
}

/**
 * ACID SQLite repository powered by Node.js built-in node:sqlite (DatabaseSync).
 * All queries are 100% parameterized and backed by composite indexes.
 */
export class SnapSipRepository {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initializeSchema();
    this.seedDemoDataIfEmpty();
  }

  private initializeSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;

      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        cafe_id TEXT NOT NULL,
        kick INTEGER NOT NULL,
        sweet INTEGER NOT NULL,
        vibe INTEGER NOT NULL,
        milk_pref TEXT NOT NULL,
        temperature TEXT NOT NULL,
        matched_drink TEXT NOT NULL,
        match_score REAL NOT NULL,
        flavor_tags_json TEXT NOT NULL,
        engine TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scans_cafe_created
        ON scans (cafe_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS inventory_items (
        id TEXT PRIMARY KEY,
        cafe_id TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        quantity_left INTEGER NOT NULL,
        unit_cost_cents INTEGER NOT NULL,
        retail_price_cents INTEGER NOT NULL,
        flavor_tags_json TEXT NOT NULL,
        closes_in_minutes INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_inventory_cafe_qty
        ON inventory_items (cafe_id, quantity_left DESC);

      CREATE TABLE IF NOT EXISTS flash_combos (
        id TEXT PRIMARY KEY,
        cafe_id TEXT NOT NULL,
        title TEXT NOT NULL,
        drink_item TEXT NOT NULL,
        pastry_item_id TEXT,
        pastry_item_name TEXT NOT NULL,
        original_price_cents INTEGER NOT NULL,
        combo_price_cents INTEGER NOT NULL,
        discount_percent INTEGER NOT NULL,
        estimated_waste_saved_cents INTEGER NOT NULL,
        target_craving_summary TEXT NOT NULL,
        counter_copy TEXT NOT NULL,
        rationale TEXT NOT NULL,
        status TEXT NOT NULL,
        published_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_combos_cafe_status
        ON flash_combos (cafe_id, status, created_at DESC);

      CREATE TABLE IF NOT EXISTS claimed_tickets (
        id TEXT PRIMARY KEY,
        cafe_id TEXT NOT NULL,
        scan_id TEXT NOT NULL,
        ticket_code TEXT NOT NULL,
        drink_name TEXT NOT NULL,
        pastry_item_id TEXT,
        pastry_name TEXT,
        waste_rescued_cents INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_claimed_cafe_created
        ON claimed_tickets (cafe_id, created_at DESC);
    `);
  }

  private seedDemoDataIfEmpty(): void {
    const invCountRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM inventory_items WHERE cafe_id = ?")
      .get(DEFAULT_CAFE_ID) as { cnt: number };

    if (invCountRow.cnt === 0) {
      const now = new Date().toISOString();
      const seedInventory: Array<Omit<InventoryItem, "updatedAt">> = [
        {
          id: "inv-cardamom-knot",
          cafeId: DEFAULT_CAFE_ID,
          name: "Swedish Cardamom Knot",
          category: "pastry",
          quantityLeft: 7,
          unitCostCents: 165,
          retailPriceCents: 525,
          flavorTags: ["spiced", "cardamom", "buttery", "cozy"],
          closesInMinutes: 95,
        },
        {
          id: "inv-pistachio-croissant",
          cafeId: DEFAULT_CAFE_ID,
          name: "Roasted Pistachio Croissant",
          category: "pastry",
          quantityLeft: 5,
          unitCostCents: 210,
          retailPriceCents: 650,
          flavorTags: ["nutty", "creamy", "flaky", "sweet"],
          closesInMinutes: 95,
        },
        {
          id: "inv-yuzu-brioche",
          cafeId: DEFAULT_CAFE_ID,
          name: "Yuzu Citrus Glazed Brioche",
          category: "bakery",
          quantityLeft: 6,
          unitCostCents: 180,
          retailPriceCents: 575,
          flavorTags: ["citrus", "bright", "floral", "light"],
          closesInMinutes: 80,
        },
        {
          id: "inv-espresso-brownie",
          cafeId: DEFAULT_CAFE_ID,
          name: "Sea-Salt Espresso Fudge Tart",
          category: "pastry",
          quantityLeft: 4,
          unitCostCents: 195,
          retailPriceCents: 600,
          flavorTags: ["chocolate", "roasty", "bold", "caramel"],
          closesInMinutes: 110,
        },
      ];

      const insertInv = this.db.prepare(`
        INSERT INTO inventory_items (
          id, cafe_id, name, category, quantity_left, unit_cost_cents,
          retail_price_cents, flavor_tags_json, closes_in_minutes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of seedInventory) {
        insertInv.run(
          item.id,
          item.cafeId,
          item.name,
          item.category,
          item.quantityLeft,
          item.unitCostCents,
          item.retailPriceCents,
          JSON.stringify(item.flavorTags),
          item.closesInMinutes,
          now
        );
      }
    }

    const scanCountRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM scans WHERE cafe_id = ?")
      .get(DEFAULT_CAFE_ID) as { cnt: number };

    if (scanCountRow.cnt === 0) {
      const nowMs = Date.now();
      const seedScans = [
        {
          minutesAgo: 42,
          kick: 78,
          sweet: 48,
          vibe: 68,
          milk: "oat",
          temp: "Iced",
          drink: "Honey Cardamom Cortado",
          tags: ["spiced", "oat", "cardamom", "velvety"],
        },
        {
          minutesAgo: 31,
          kick: 85,
          sweet: 25,
          vibe: 22,
          milk: "none",
          temp: "Iced",
          drink: "Yuzu Espresso Tonic",
          tags: ["citrus", "bright", "bold", "crisp"],
        },
        {
          minutesAgo: 22,
          kick: 62,
          sweet: 65,
          vibe: 72,
          milk: "oat",
          temp: "Iced",
          drink: "Brown Sugar Shaken Oat Espresso",
          tags: ["caramel", "oat", "sweet", "smooth"],
        },
        {
          minutesAgo: 14,
          kick: 74,
          sweet: 52,
          vibe: 80,
          milk: "oat",
          temp: "Hot",
          drink: "Toasted Pistachio Flat White",
          tags: ["nutty", "spiced", "velvety", "cozy"],
        },
        {
          minutesAgo: 6,
          kick: 55,
          sweet: 70,
          vibe: 30,
          milk: "almond",
          temp: "Iced",
          drink: "Kyoto Matcha Yuzu Cloud",
          tags: ["citrus", "floral", "creamy", "bright"],
        },
      ];

      const insertScan = this.db.prepare(`
        INSERT INTO scans (
          id, cafe_id, kick, sweet, vibe, milk_pref, temperature,
          matched_drink, match_score, flavor_tags_json, engine, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const s of seedScans) {
        insertScan.run(
          `scan-seed-${crypto.randomUUID().slice(0, 8)}`,
          DEFAULT_CAFE_ID,
          s.kick,
          s.sweet,
          s.vibe,
          s.milk,
          s.temp,
          s.drink,
          93,
          JSON.stringify(s.tags),
          "demo-fallback",
          new Date(nowMs - s.minutesAgo * 60_000).toISOString()
        );
      }
    }
  }

  recordScan(input: StoredScanInput): void {
    const stmt = this.db.prepare(`
      INSERT INTO scans (
        id, cafe_id, kick, sweet, vibe, milk_pref, temperature,
        matched_drink, match_score, flavor_tags_json, engine, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      input.scanId,
      input.cafeId,
      input.profile.kick,
      input.profile.sweet,
      input.profile.vibe,
      input.result.extractedMenuSignals.inferredMilk,
      input.result.extractedMenuSignals.inferredTemperature,
      input.result.matchedDrink.name,
      input.result.matchedDrink.matchScore,
      JSON.stringify(input.result.extractedMenuSignals.dominantFlavorTags),
      input.result.engine,
      input.result.createdAt
    );
  }

  listInventory(cafeId: string): InventoryItem[] {
    const rows = this.db
      .prepare(
        `SELECT id, cafe_id, name, category, quantity_left, unit_cost_cents,
                retail_price_cents, flavor_tags_json, closes_in_minutes, updated_at
         FROM inventory_items
         WHERE cafe_id = ?
         ORDER BY quantity_left DESC, closes_in_minutes ASC`
      )
      .all(cafeId) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      cafeId: String(row.cafe_id),
      name: String(row.name),
      category: row.category as InventoryItem["category"],
      quantityLeft: Number(row.quantity_left),
      unitCostCents: Number(row.unit_cost_cents),
      retailPriceCents: Number(row.retail_price_cents),
      flavorTags: safeParseStringArray(String(row.flavor_tags_json)),
      closesInMinutes: Number(row.closes_in_minutes),
      updatedAt: String(row.updated_at),
    }));
  }

  upsertInventoryItem(
    cafeId: string,
    item: Omit<InventoryItem, "id" | "cafeId" | "updatedAt"> & { id?: string }
  ): InventoryItem {
    const id = item.id || `inv-${crypto.randomUUID().slice(0, 8)}`;
    const updatedAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO inventory_items (
          id, cafe_id, name, category, quantity_left, unit_cost_cents,
          retail_price_cents, flavor_tags_json, closes_in_minutes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          category = excluded.category,
          quantity_left = excluded.quantity_left,
          unit_cost_cents = excluded.unit_cost_cents,
          retail_price_cents = excluded.retail_price_cents,
          flavor_tags_json = excluded.flavor_tags_json,
          closes_in_minutes = excluded.closes_in_minutes,
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        cafeId,
        item.name,
        item.category,
        item.quantityLeft,
        item.unitCostCents,
        item.retailPriceCents,
        JSON.stringify(item.flavorTags),
        item.closesInMinutes,
        updatedAt
      );

    return {
      id,
      cafeId,
      name: item.name,
      category: item.category,
      quantityLeft: item.quantityLeft,
      unitCostCents: item.unitCostCents,
      retailPriceCents: item.retailPriceCents,
      flavorTags: item.flavorTags,
      closesInMinutes: item.closesInMinutes,
      updatedAt,
    };
  }

  updateInventoryQuantity(
    cafeId: string,
    itemId: string,
    quantityLeft: number,
    closesInMinutes?: number
  ): InventoryItem | null {
    const updatedAt = new Date().toISOString();
    if (closesInMinutes !== undefined) {
      this.db
        .prepare(
          `UPDATE inventory_items
           SET quantity_left = ?, closes_in_minutes = ?, updated_at = ?
           WHERE id = ? AND cafe_id = ?`
        )
        .run(quantityLeft, closesInMinutes, updatedAt, itemId, cafeId);
    } else {
      this.db
        .prepare(
          `UPDATE inventory_items
           SET quantity_left = ?, updated_at = ?
           WHERE id = ? AND cafe_id = ?`
        )
        .run(quantityLeft, updatedAt, itemId, cafeId);
    }

    const row = this.db
      .prepare(
        `SELECT id, cafe_id, name, category, quantity_left, unit_cost_cents,
                retail_price_cents, flavor_tags_json, closes_in_minutes, updated_at
         FROM inventory_items WHERE id = ? AND cafe_id = ?`
      )
      .get(itemId, cafeId) as Record<string, unknown> | undefined;

    if (!row) return null;

    return {
      id: String(row.id),
      cafeId: String(row.cafe_id),
      name: String(row.name),
      category: row.category as InventoryItem["category"],
      quantityLeft: Number(row.quantity_left),
      unitCostCents: Number(row.unit_cost_cents),
      retailPriceCents: Number(row.retail_price_cents),
      flavorTags: safeParseStringArray(String(row.flavor_tags_json)),
      closesInMinutes: Number(row.closes_in_minutes),
      updatedAt: String(row.updated_at),
    };
  }

  saveFlashCombos(combos: FlashCombo[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO flash_combos (
        id, cafe_id, title, drink_item, pastry_item_id, pastry_item_name,
        original_price_cents, combo_price_cents, discount_percent,
        estimated_waste_saved_cents, target_craving_summary, counter_copy,
        rationale, status, published_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of combos) {
      stmt.run(
        c.id,
        c.cafeId,
        c.title,
        c.drinkItem,
        c.pastryItemId,
        c.pastryItemName,
        c.originalPriceCents,
        c.comboPriceCents,
        c.discountPercent,
        c.estimatedWasteSavedCents,
        c.targetCravingSummary,
        c.counterCopy,
        c.rationale,
        c.status,
        c.publishedAt,
        c.createdAt
      );
    }
  }

  listFlashCombos(
    cafeId: string,
    statusFilter?: FlashCombo["status"]
  ): FlashCombo[] {
    const rows = (
      statusFilter
        ? this.db
            .prepare(
              `SELECT * FROM flash_combos
               WHERE cafe_id = ? AND status = ?
               ORDER BY created_at DESC LIMIT 20`
            )
            .all(cafeId, statusFilter)
        : this.db
            .prepare(
              `SELECT * FROM flash_combos
               WHERE cafe_id = ?
               ORDER BY created_at DESC LIMIT 20`
            )
            .all(cafeId)
    ) as Array<Record<string, unknown>>;

    return rows.map(mapFlashComboRow);
  }

  publishFlashCombo(cafeId: string, comboId: string): FlashCombo | null {
    const publishedAt = new Date().toISOString();
    const info = this.db
      .prepare(
        `UPDATE flash_combos
         SET status = 'published', published_at = ?
         WHERE id = ? AND cafe_id = ?`
      )
      .run(publishedAt, comboId, cafeId);

    if (info.changes === 0) return null;

    const row = this.db
      .prepare(`SELECT * FROM flash_combos WHERE id = ? AND cafe_id = ?`)
      .get(comboId, cafeId) as Record<string, unknown> | undefined;

    return row ? mapFlashComboRow(row) : null;
  }

  /**
   * Single-pass O(N) flavor demand aggregation over indexed scan window.
   */
  getFlavorDemandSnapshot(
    cafeId: string,
    windowMinutes = 180
  ): FlavorDemandSnapshot {
    const cutoffIso = new Date(
      Date.now() - windowMinutes * 60_000
    ).toISOString();

    const rows = this.db
      .prepare(
        `SELECT id, kick, sweet, vibe, milk_pref, temperature,
                matched_drink, flavor_tags_json, created_at
         FROM scans
         WHERE cafe_id = ? AND created_at >= ?
         ORDER BY created_at DESC
         LIMIT 500`
      )
      .all(cafeId, cutoffIso) as Array<Record<string, unknown>>;

    const totalScans = rows.length;
    let sumKick = 0;
    let sumSweet = 0;
    let sumVibe = 0;
    let icedCount = 0;

    const flavorFreq = new Map<string, number>();
    const milkFreq = new Map<string, number>();
    const drinkFreq = new Map<string, number>();

    const recentScans: FlavorDemandSnapshot["recentScans"] = [];

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]!;
      const kick = Number(row.kick);
      const sweet = Number(row.sweet);
      const vibe = Number(row.vibe);
      const temp = row.temperature === "Hot" ? "Hot" : "Iced";
      const milk = String(row.milk_pref) as MilkPreference;
      const drink = String(row.matched_drink);
      const tags = safeParseStringArray(String(row.flavor_tags_json));

      sumKick += kick;
      sumSweet += sweet;
      sumVibe += vibe;
      if (temp === "Iced") icedCount += 1;

      milkFreq.set(milk, (milkFreq.get(milk) ?? 0) + 1);
      drinkFreq.set(drink, (drinkFreq.get(drink) ?? 0) + 1);
      for (const rawTag of tags) {
        const tag = rawTag.toLowerCase();
        flavorFreq.set(tag, (flavorFreq.get(tag) ?? 0) + 1);
      }

      if (i < 12) {
        recentScans.push({
          id: String(row.id),
          matchedDrink: drink,
          kick,
          sweet,
          vibe,
          temperature: temp,
          milk,
          flavorTags: tags,
          createdAt: String(row.created_at),
        });
      }
    }

    const inventory = this.listInventory(cafeId);
    let atRiskValueCents = 0;
    for (const item of inventory) {
      if (item.quantityLeft > 0) {
        atRiskValueCents += item.quantityLeft * item.retailPriceCents;
      }
    }

    const rescuedRow = this.db
      .prepare(
        `SELECT COUNT(CASE WHEN pastry_item_id IS NOT NULL THEN 1 END) as pastries_cnt,
                COALESCE(SUM(waste_rescued_cents), 0) as rescued_cents
         FROM claimed_tickets
         WHERE cafe_id = ? AND created_at >= ?`
      )
      .get(cafeId, cutoffIso) as { pastries_cnt: number; rescued_cents: number };

    const icedSharePercent =
      totalScans > 0 ? Math.round((icedCount / totalScans) * 100) : 50;

    return {
      cafeId,
      generatedAt: new Date().toISOString(),
      windowMinutes,
      totalScans,
      avgKick: totalScans > 0 ? Math.round(sumKick / totalScans) : 50,
      avgSweet: totalScans > 0 ? Math.round(sumSweet / totalScans) : 50,
      avgVibe: totalScans > 0 ? Math.round(sumVibe / totalScans) : 50,
      icedSharePercent,
      hotSharePercent: 100 - icedSharePercent,
      topFlavorTags: toSortedBuckets(flavorFreq, Math.max(1, totalScans), 6),
      milkBreakdown: toSortedBuckets(milkFreq, Math.max(1, totalScans), 5),
      topMatchedDrinks: toSortedBuckets(drinkFreq, Math.max(1, totalScans), 5),
      recentScans,
      atRiskValueCents,
      wasteRescuedCents: Number(rescuedRow.rescued_cents),
      pastriesRescuedCount: Number(rescuedRow.pastries_cnt),
      activePublishedCombos: this.listFlashCombos(cafeId, "published"),
    };
  }

  /**
   * Atomically claims a barista ticket and (if a zero-waste pastry pairing was added)
   * decrements remaining tray count while recording rescued retail value.
   */
  claimTicketAndRescuePastry(params: {
    cafeId: string;
    scanId: string;
    ticketCode: string;
    drinkName: string;
    pastryId?: string | null;
  }): {
    claimId: string;
    pastryRescued: boolean;
    pastryName: string | null;
    wasteRescuedCents: number;
    remainingQuantity: number | null;
  } {
    const claimId = `claim-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    let pastryRescued = false;
    let pastryName: string | null = null;
    let wasteRescuedCents = 0;
    let remainingQuantity: number | null = null;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (params.pastryId) {
        const row = this.db
          .prepare(
            `SELECT name, quantity_left, retail_price_cents
             FROM inventory_items
             WHERE id = ? AND cafe_id = ?`
          )
          .get(params.pastryId, params.cafeId) as
          | { name: string; quantity_left: number; retail_price_cents: number }
          | undefined;

        if (row && Number(row.quantity_left) > 0) {
          const upd = this.db
            .prepare(
              `UPDATE inventory_items
               SET quantity_left = quantity_left - 1, updated_at = ?
               WHERE id = ? AND cafe_id = ? AND quantity_left > 0`
            )
            .run(now, params.pastryId, params.cafeId);

          if (upd.changes > 0) {
            pastryRescued = true;
            pastryName = String(row.name);
            wasteRescuedCents = Number(row.retail_price_cents);
            remainingQuantity = Number(row.quantity_left) - 1;
          }
        }
      }

      this.db
        .prepare(
          `INSERT INTO claimed_tickets (
            id, cafe_id, scan_id, ticket_code, drink_name,
            pastry_item_id, pastry_name, waste_rescued_cents, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          claimId,
          params.cafeId,
          params.scanId,
          params.ticketCode,
          params.drinkName,
          pastryRescued ? params.pastryId ?? null : null,
          pastryName,
          wasteRescuedCents,
          now
        );

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return {
      claimId,
      pastryRescued,
      pastryName,
      wasteRescuedCents,
      remainingQuantity,
    };
  }

  close(): void {
    this.db.close();
  }
}

function toSortedBuckets(
  freq: Map<string, number>,
  denominator: number,
  limit: number
): DemandBucket[] {
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      sharePercent: Math.min(100, Math.round((count / denominator) * 100)),
    }));
}

function mapFlashComboRow(row: Record<string, unknown>): FlashCombo {
  return {
    id: String(row.id),
    cafeId: String(row.cafe_id),
    title: String(row.title),
    drinkItem: String(row.drink_item),
    pastryItemId: row.pastry_item_id ? String(row.pastry_item_id) : null,
    pastryItemName: String(row.pastry_item_name),
    originalPriceCents: Number(row.original_price_cents),
    comboPriceCents: Number(row.combo_price_cents),
    discountPercent: Number(row.discount_percent),
    estimatedWasteSavedCents: Number(row.estimated_waste_saved_cents),
    targetCravingSummary: String(row.target_craving_summary),
    counterCopy: String(row.counter_copy),
    rationale: String(row.rationale),
    status: row.status as FlashCombo["status"],
    publishedAt: row.published_at ? String(row.published_at) : null,
    createdAt: String(row.created_at),
  };
}

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === "string");
    }
    return [];
  } catch {
    return [];
  }
}

const globalForDb = globalThis as unknown as {
  __snapsipRepo?: SnapSipRepository;
};

export function getRepository(): SnapSipRepository {
  if (!globalForDb.__snapsipRepo) {
    const defaultDbPath = process.env.VERCEL
      ? "/tmp/snapsip.db"
      : path.join(process.cwd(), "data", "snapsip.db");
    const configuredPath = process.env.SNAPSIP_DB_PATH || defaultDbPath;
    globalForDb.__snapsipRepo = new SnapSipRepository(configuredPath);
  }
  return globalForDb.__snapsipRepo;
}
