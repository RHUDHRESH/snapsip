"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Lock,
  LogOut,
  Minus,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Zap,
} from "lucide-react";
import type {
  FlashCombo,
  FlavorDemandSnapshot,
  InventoryItem,
} from "@/lib/types";
import { formatCents } from "@/lib/sample-menu";

const DEFAULT_CAFE_ID = "roast-lab-flagship";

export default function BaristaDashboard() {
  const [authState, setAuthState] = useState<
    "checking" | "unauthenticated" | "forbidden" | "authorized"
  >("checking");
  const [managerName, setManagerName] = useState("");
  const [aiProviderLabel, setAiProviderLabel] = useState("Checking AI…");

  // Manager login state
  const [email, setEmail] = useState("manager@roastlab.cafe");
  const [password, setPassword] = useState("barista-radar-2026");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Live Radar telemetry
  const [snapshot, setSnapshot] = useState<FlavorDemandSnapshot | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [combos, setCombos] = useState<FlashCombo[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [lastPulseLabel, setLastPulseLabel] = useState<string | null>(null);

  // Flash combo controls
  const [maxDiscount, setMaxDiscount] = useState(30);
  const [generatingCombos, setGeneratingCombos] = useState(false);
  const [comboEngineNote, setComboEngineNote] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Unsold pastry quick-add
  const [newItemName, setNewItemName] = useState("");
  const [newItemQty, setNewItemQty] = useState(5);
  const [newItemPrice, setNewItemPrice] = useState("5.50");
  const [newItemTags, setNewItemTags] = useState("spiced, buttery");
  const [addingItem, setAddingItem] = useState(false);

  const loadInitialDashboard = useCallback(async () => {
    const res = await fetch(`/api/radar/demand?cafeId=${DEFAULT_CAFE_ID}`, {
      cache: "no-store",
    });
    if (res.status === 401) {
      setAuthState("unauthenticated");
      return false;
    }
    if (res.status === 403) {
      setAuthState("forbidden");
      return false;
    }
    if (!res.ok) return false;

    const data = await res.json();
    setSnapshot(data.snapshot);
    setInventory(data.inventory ?? []);
    setCombos(data.combos ?? []);
    if (data.aiProvider?.label) setAiProviderLabel(data.aiProvider.label);
    setAuthState("authorized");
    return true;
  }, []);

  useEffect(() => {
    void (async () => {
      const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
      if (sessionRes.ok) {
        const sData = await sessionRes.json();
        if (sData.aiProvider?.label) setAiProviderLabel(sData.aiProvider.label);
        if (sData.session?.role === "manager") {
          setManagerName(sData.session.displayName || "Café Manager");
          await loadInitialDashboard();
          return;
        }
        if (sData.session?.role === "customer") {
          setAuthState("forbidden");
          return;
        }
      }
      setAuthState("unauthenticated");
    })();
  }, [loadInitialDashboard]);

  // Real-time SSE stream once authorized
  useEffect(() => {
    if (authState !== "authorized") return;

    const eventSource = new EventSource(
      `/api/radar/stream?cafeId=${DEFAULT_CAFE_ID}`
    );

    eventSource.onopen = () => setSseConnected(true);

    eventSource.addEventListener("radar-update", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        if (parsed.snapshot) setSnapshot(parsed.snapshot);
        if (parsed.inventory) setInventory(parsed.inventory);
        if (parsed.combos) setCombos(parsed.combos);
        if (parsed.trigger?.type) {
          setLastPulseLabel(
            `${parsed.trigger.type} · ${new Date(
              parsed.trigger.timestamp
            ).toLocaleTimeString()}`
          );
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    eventSource.onerror = () => setSseConnected(false);

    return () => {
      eventSource.close();
      setSseConnected(false);
    };
  }, [authState]);

  const handleManagerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, cafeId: DEFAULT_CAFE_ID }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || "Sign-in failed.");
        return;
      }
      setManagerName(data.displayName || "Café Manager");
      await loadInitialDashboard();
    } catch {
      setLoginError("Network error while authenticating.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/session", { method: "DELETE" });
    setAuthState("unauthenticated");
    setSnapshot(null);
  };

  const handleAdjustQuantity = async (item: InventoryItem, delta: number) => {
    const nextQty = Math.max(0, item.quantityLeft + delta);
    const res = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantityLeft: nextQty }),
    });
    if (res.ok) {
      const data = await res.json();
      setInventory((prev) =>
        prev.map((i) => (i.id === item.id ? data.item : i))
      );
    }
  };

  const handleAddInventoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    setAddingItem(true);
    try {
      const retailPriceCents = Math.max(
        100,
        Math.round(Number.parseFloat(newItemPrice) * 100) || 550
      );
      const unitCostCents = Math.round(retailPriceCents * 0.32);
      const flavorTags = newItemTags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newItemName.trim(),
          category: "pastry",
          quantityLeft: newItemQty,
          unitCostCents,
          retailPriceCents,
          flavorTags: flavorTags.length ? flavorTags : ["bakery"],
          closesInMinutes: 90,
        }),
      });
      if (res.ok) {
        setNewItemName("");
        setNewItemQty(5);
        await loadInitialDashboard();
      }
    } finally {
      setAddingItem(false);
    }
  };

  const handleGenerateFlashCombos = async () => {
    setGeneratingCombos(true);
    setComboEngineNote(null);
    try {
      const res = await fetch("/api/radar/flash-combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeId: DEFAULT_CAFE_ID,
          maxDiscountPercent: maxDiscount,
          closingWindowMinutes: 120,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setComboEngineNote(
          `Generated ${data.combos.length} flash pairings via ${data.engine} (${data.modelUsed}).`
        );
        await loadInitialDashboard();
      }
    } finally {
      setGeneratingCombos(false);
    }
  };

  const handlePublishCombo = async (comboId: string) => {
    setPublishingId(comboId);
    try {
      const res = await fetch(`/api/radar/flash-combos/${comboId}/publish`, {
        method: "POST",
      });
      if (res.ok) {
        await loadInitialDashboard();
      }
    } finally {
      setPublishingId(null);
    }
  };

  if (authState === "checking") {
    return (
      <div className="flex min-h-[360px] items-center justify-center text-sm text-[var(--ink-muted)]">
        Verifying manager RBAC session…
      </div>
    );
  }

  if (authState === "unauthenticated" || authState === "forbidden") {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="space-y-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-7">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[var(--accent-matcha)]">
              <Lock className="h-3.5 w-3.5" />
              Manager RBAC Gate
            </div>
            <h1 className="font-display text-2xl font-bold text-[var(--ink-primary)]">
              Barista Waste Radar
            </h1>
            <p className="text-sm text-[var(--ink-secondary)]">
              Sign in with café manager credentials to access live flavor demand
              telemetry and off-peak flash pricing.
            </p>
          </div>

          {authState === "forbidden" && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border-accent)] bg-[var(--surface-sunken)] p-3.5 text-sm text-[var(--ink-secondary)]"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-crema)]" />
              <span>
                Active session has role <strong className="text-[var(--ink-primary)]">customer</strong>{" "}
                (HTTP 403 on manager routes). Authenticate below to elevate access.
              </span>
            </div>
          )}

          <form onSubmit={handleManagerLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="mgr-email"
                className="block text-sm font-medium text-[var(--ink-secondary)]"
              >
                Manager Email
              </label>
              <input
                id="mgr-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-2.5 text-base text-[var(--ink-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mgr-password"
                className="block text-sm font-medium text-[var(--ink-secondary)]"
              >
                Password
              </label>
              <input
                id="mgr-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-2.5 text-base text-[var(--ink-primary)]"
              />
            </div>

            {loginError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)]"
              >
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-[var(--accent-matcha)] py-3 text-base font-bold text-[var(--accent-matcha-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {loggingIn ? "Verifying scrypt hash…" : "Unlock Waste Radar"}
            </button>
          </form>

          <p className="border-t border-[var(--border-hairline)] pt-4 font-mono-tabular text-xs text-[var(--ink-muted)]">
            Demo creds (<code className="text-[var(--ink-secondary)]">.env.example</code>):{" "}
            manager@roastlab.cafe / barista-radar-2026
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16">
      {/* Operational Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-matcha)]">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              {sseConnected ? "LIVE SSE STREAM" : "RECONNECTING"}
            </span>
            <span className="text-[var(--ink-muted)]">·</span>
            <span className="text-[var(--ink-secondary)] uppercase">
              {aiProviderLabel}
            </span>
            {lastPulseLabel && (
              <>
                <span className="text-[var(--ink-muted)]">·</span>
                <span className="text-[var(--ink-muted)]">{lastPulseLabel}</span>
              </>
            )}
          </div>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-[var(--ink-primary)]">
            Flavor Demand &amp; Waste Radar
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {managerName} · Store{" "}
            <span className="font-mono-tabular text-[var(--ink-primary)]">
              {DEFAULT_CAFE_ID}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] sm:self-auto"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>

      {/* High-Signal Operational KPI Strip (Operate Mode — hairline dividers, zero card clutter) */}
      {snapshot && (
        <section
          aria-label="Live store metrics"
          className="grid gap-6 border-b border-[var(--border-hairline)] pb-7 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[var(--ink-muted)]">
              Scans (Last 3h)
            </p>
            <p className="font-mono-tabular mt-1.5 text-4xl font-bold text-[var(--ink-primary)]">
              {snapshot.totalScans}
            </p>
            <p className="mt-1 text-xs text-[var(--accent-matcha)]">
              Real-time menu telemetry
            </p>
          </div>

          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[var(--ink-muted)]">
              Room Craving Vector
            </p>
            <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[var(--ink-primary)]">
              K{snapshot.avgKick}{" "}
              <span className="text-[var(--ink-muted)]">/</span> S
              {snapshot.avgSweet}{" "}
              <span className="text-[var(--ink-muted)]">/</span> V
              {snapshot.avgVibe}
            </p>
            <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
              Avg Kick · Sweet · Vibe
            </p>
          </div>

          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[var(--ink-muted)]">
              Iced vs. Hot Split
            </p>
            <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[var(--ink-primary)]">
              {snapshot.icedSharePercent}% Iced
              <span className="ml-2 text-sm font-normal text-[var(--ink-muted)]">
                / {snapshot.hotSharePercent}% Hot
              </span>
            </p>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
              <div
                className="h-full origin-left bg-[var(--accent-crema)] transition-transform duration-300"
                style={{
                  transform: `scaleX(${Math.max(
                    0.04,
                    snapshot.icedSharePercent / 100
                  )})`,
                }}
              />
            </div>
          </div>

          <div>
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[var(--status-danger)]">
              Closing Waste Exposure
            </p>
            <p className="font-mono-tabular mt-1.5 text-4xl font-bold text-[var(--status-danger)]">
              {formatCents(snapshot.atRiskValueCents)}
            </p>
            <p className="mt-1 font-mono-tabular text-xs text-[var(--accent-matcha)]">
              {formatCents(snapshot.wasteRescuedCents)} rescued ({snapshot.pastriesRescuedCount}{" "}
              pastries saved)
            </p>
          </div>
        </section>
      )}

      {/* Main Operational Split */}
      <div className="grid gap-10 lg:grid-cols-12">
        {/* LEFT COLUMN: Demand Signals + Closing Inventory */}
        <div className="space-y-8 lg:col-span-5">
          {snapshot && (
            <section className="space-y-4">
              <h2 className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Top Craved Flavor Notes
              </h2>
              <div className="space-y-3.5">
                {snapshot.topFlavorTags.map((bucket) => (
                  <div key={bucket.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-semibold capitalize text-[var(--ink-primary)]">
                        {bucket.label}
                      </span>
                      <span className="font-mono-tabular text-xs text-[var(--ink-secondary)]">
                        {bucket.count} scans ({bucket.sharePercent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]">
                      <div
                        className="h-full origin-left bg-[var(--accent-matcha)] transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(
                            0.08,
                            bucket.sharePercent / 100
                          )})`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <p className="mb-2 font-mono-tabular text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                  Milk Share
                </p>
                <div className="flex flex-wrap gap-2">
                  {snapshot.milkBreakdown.map((m) => (
                    <span
                      key={m.label}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono-tabular text-xs capitalize text-[var(--ink-secondary)]"
                    >
                      {m.label} {m.sharePercent}%
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Unsold Pastry Tray Counts */}
          <section className="space-y-4 border-t border-[var(--border-hairline)] pt-7">
            <div className="flex items-baseline justify-between">
              <h2 className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Closing Pastry Trays
              </h2>
              <span className="text-xs text-[var(--ink-muted)]">
                Live counts feed flash combos
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
              {inventory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                      {item.name}
                    </p>
                    <p className="font-mono-tabular text-xs text-[var(--ink-muted)]">
                      {formatCents(item.retailPriceCents)} · closes in{" "}
                      <span
                        className={
                          item.closesInMinutes <= 90
                            ? "font-bold text-[var(--status-danger)]"
                            : "text-[var(--ink-secondary)]"
                        }
                      >
                        {item.closesInMinutes}m
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(item, -1)}
                      aria-label={`Decrease ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] text-[var(--ink-primary)] hover:border-[var(--border-accent)]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center font-mono-tabular text-sm font-bold text-[var(--ink-primary)]">
                      {item.quantityLeft}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(item, 1)}
                      aria-label={`Increase ${item.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] text-[var(--ink-primary)] hover:border-[var(--border-accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Compact Add Pastry Row */}
            <form onSubmit={handleAddInventoryItem} className="grid grid-cols-12 gap-2">
              <input
                type="text"
                aria-label="New unsold pastry name"
                placeholder="Add pastry item…"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                className="col-span-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
              <input
                type="number"
                aria-label="Quantity remaining"
                min={1}
                max={99}
                value={newItemQty}
                onChange={(e) => setNewItemQty(Number(e.target.value))}
                className="col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-2 text-center font-mono-tabular text-sm text-[var(--ink-primary)]"
              />
              <input
                type="text"
                aria-label="Retail price USD"
                value={newItemPrice}
                onChange={(e) => setNewItemPrice(e.target.value)}
                className="col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-2 text-center font-mono-tabular text-sm text-[var(--ink-primary)]"
              />
              <button
                type="submit"
                disabled={addingItem}
                className="col-span-2 rounded-lg bg-[var(--ink-primary)] text-sm font-bold text-[var(--surface-canvas)]"
              >
                Add
              </button>
              <input
                type="text"
                aria-label="Flavor tags comma separated"
                value={newItemTags}
                onChange={(e) => setNewItemTags(e.target.value)}
                placeholder="Flavor tags (comma-separated)"
                className="col-span-12 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-sunken)] px-3 py-1.5 text-xs text-[var(--ink-secondary)]"
              />
            </form>
          </section>
        </div>

        {/* RIGHT COLUMN: 1-Click Off-Peak Flash Combos + Live Scan Feed */}
        <div className="space-y-8 lg:col-span-7 lg:border-l lg:border-[var(--border-hairline)] lg:pl-8">
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-matcha)]">
                  Gemini Waste Radar Actions
                </h2>
                <p className="font-display mt-1 text-2xl font-bold text-[var(--ink-primary)]">
                  1-Click Off-Peak Flash Combos
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="max-discount-slider"
                  className="font-mono-tabular text-xs text-[var(--ink-secondary)]"
                >
                  Cap: <strong className="text-[var(--ink-primary)]">{maxDiscount}%</strong>
                </label>
                <input
                  id="max-discount-slider"
                  type="range"
                  min={15}
                  max={45}
                  step={5}
                  value={maxDiscount}
                  onChange={(e) => setMaxDiscount(Number(e.target.value))}
                  className="w-24 accent-[var(--accent-matcha)]"
                />
                <button
                  type="button"
                  onClick={handleGenerateFlashCombos}
                  disabled={generatingCombos}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-matcha)] px-4 py-2.5 text-sm font-bold text-[var(--accent-matcha-ink)] transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  <Zap className="h-4 w-4" />
                  {generatingCombos ? "Generating…" : "Generate Flash Combos"}
                </button>
              </div>
            </div>

            {comboEngineNote && (
              <p
                aria-live="polite"
                className="text-sm font-medium text-[var(--accent-matcha)]"
              >
                {comboEngineNote}
              </p>
            )}

            <div className="space-y-4 pt-1">
              {combos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 p-8 text-center text-sm text-[var(--ink-secondary)]">
                  Click <strong>Generate Flash Combos</strong> to pair current
                  customer flavor cravings with your highest-risk closing pastries.
                </div>
              ) : (
                combos.slice(0, 5).map((combo) => (
                  <article
                    key={combo.id}
                    className={`rounded-2xl border p-5 transition-colors ${
                      combo.status === "published"
                        ? "border-[var(--accent-matcha)]/55 bg-[var(--accent-matcha-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-elevated)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[var(--ink-primary)]">
                            {combo.title}
                          </h3>
                          <span className="font-mono-tabular rounded-md bg-[var(--surface-sunken)] px-2 py-0.5 text-xs font-bold text-[var(--accent-crema)]">
                            -{combo.discountPercent}%
                          </span>
                          {combo.status === "published" && (
                            <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-[var(--accent-matcha)]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              LIVE ON CUSTOMER APP
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[var(--ink-secondary)]">
                          {combo.drinkItem} + {combo.pastryItemName} ·{" "}
                          <span className="font-mono-tabular line-through opacity-60">
                            {formatCents(combo.originalPriceCents)}
                          </span>{" "}
                          <span className="font-mono-tabular font-bold text-[var(--ink-primary)]">
                            {formatCents(combo.comboPriceCents)}
                          </span>
                        </p>
                      </div>

                      {combo.status !== "published" && (
                        <button
                          type="button"
                          onClick={() => handlePublishCombo(combo.id)}
                          disabled={publishingId === combo.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-crema)] px-3.5 py-2 text-sm font-bold text-[var(--accent-crema-ink)] hover:bg-[var(--accent-crema-hover)]"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {publishingId === combo.id
                            ? "Publishing…"
                            : "1-Click Publish"}
                        </button>
                      )}
                    </div>

                    <p className="mt-3 rounded-xl bg-[var(--surface-sunken)] px-3.5 py-2.5 font-mono-tabular text-xs text-[var(--ink-primary)]">
                      &ldquo;{combo.counterCopy}&rdquo;
                    </p>
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {combo.rationale} — up to{" "}
                      <strong className="font-mono-tabular text-[var(--accent-matcha)]">
                        {formatCents(combo.estimatedWasteSavedCents)}
                      </strong>{" "}
                      retail waste recovered.
                    </p>
                  </article>
                ))
              )}
            </div>
          </section>

          {/* Live Customer Scan Stream */}
          {snapshot && (
            <section className="space-y-3 border-t border-[var(--border-hairline)] pt-7">
              <h2 className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Recent Customer Scan Pulse
              </h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {snapshot.recentScans.slice(0, 6).map((scan) => (
                  <div
                    key={scan.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <div>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {scan.matchedDrink}
                      </span>
                      <span className="ml-2 text-xs text-[var(--ink-muted)]">
                        {scan.temperature} · {scan.milk}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-tabular text-xs text-[var(--ink-secondary)]">
                      <span>K{scan.kick}</span>
                      <span>S{scan.sweet}</span>
                      <span>V{scan.vibe}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
