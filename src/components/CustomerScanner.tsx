"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  CreditCard,
  Expand,
  KeyRound,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type {
  DietaryFlag,
  FlashCombo,
  MilkPreference,
  ScanMatchResult,
  TasteProfile,
  TemperaturePreference,
} from "@/lib/types";
import { SAMPLE_CAFE_MENU, formatCents } from "@/lib/sample-menu";

const DEFAULT_CAFE_ID = "roast-lab-flagship";

const MILK_OPTIONS: Array<{ value: MilkPreference; label: string }> = [
  { value: "any", label: "Barista Choice" },
  { value: "oat", label: "Oat" },
  { value: "whole", label: "Whole" },
  { value: "almond", label: "Almond" },
  { value: "soy", label: "Soy" },
  { value: "none", label: "Black" },
];

const TEMP_OPTIONS: Array<{ value: TemperaturePreference; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "iced", label: "Iced" },
  { value: "hot", label: "Hot" },
];

const DIETARY_OPTIONS: Array<{ value: DietaryFlag; label: string }> = [
  { value: "dairy-free", label: "Dairy-Free" },
  { value: "low-sugar", label: "Low-Sugar" },
  { value: "decaf-friendly", label: "Low-Caf" },
  { value: "nut-free", label: "Nut-Free" },
];

function describeKick(val: number): string {
  if (val <= 25) return "Gentle / Decaf";
  if (val <= 55) return "Balanced Single";
  if (val <= 78) return "Bold Double";
  return "Triple Ristretto";
}

function describeSweet(val: number): string {
  if (val <= 20) return "Dry / Pure";
  if (val <= 48) return "Lightly Kissed";
  if (val <= 74) return "Caramel Smooth";
  return "Dessert Sweet";
}

function describeVibe(val: number): string {
  if (val <= 28) return "Crisp & Bright";
  if (val <= 55) return "Silky Cold";
  if (val <= 78) return "Warm & Nutty";
  return "Cozy & Spiced";
}

/**
 * Generates an authentic high-resolution café menu board PNG on an offscreen canvas.
 * Carries valid PNG magic bytes so both live Gemini Vision and deterministic fallback work cleanly.
 */
function renderDemoMenuBoardPng(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 1120;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#14100D";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#E09B3D";
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, canvas.width - 56, canvas.height - 56);

  ctx.fillStyle = "#F9F4EC";
  ctx.font = "bold 38px Georgia, serif";
  ctx.fillText("ROAST LAB — SPECIALTY BAR MENU", 58, 92);

  ctx.fillStyle = "#D49B54";
  ctx.font = "600 16px sans-serif";
  ctx.fillText("SINGLE ORIGIN ESPRESSO • SEASONAL SIGNATURES • BOTANICALS", 58, 124);

  let y = 178;
  for (const item of SAMPLE_CAFE_MENU) {
    ctx.fillStyle = "#F9F4EC";
    ctx.font = "bold 23px sans-serif";
    ctx.fillText(item.name, 58, y);

    ctx.fillStyle = "#E7AD5B";
    ctx.font = "bold 23px monospace";
    ctx.fillText(item.priceLabel, 816, y);

    ctx.fillStyle = "#B8A692";
    ctx.font = "15px sans-serif";
    ctx.fillText(
      `${item.section.toUpperCase()} — ${item.tastingNotes.join(" · ")}`,
      58,
      y + 24
    );

    ctx.strokeStyle = "rgba(249, 244, 236, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(58, y + 40);
    ctx.lineTo(894, y + 40);
    ctx.stroke();

    y += 90;
  }

  return canvas.toDataURL("image/png");
}

export default function CustomerScanner() {
  const [profile, setProfile] = useState<TasteProfile>({
    kick: 72,
    sweet: 52,
    vibe: 68,
    milkPref: "oat",
    tempPref: "auto",
    dietaryFlags: [],
    cardLabel: "Everyday Pour",
  });

  const [sessionReady, setSessionReady] = useState(false);
  const [aiProviderLabel, setAiProviderLabel] = useState("Checking AI Engine…");
  const [aiLive, setAiLive] = useState(false);
  const [menuHintText, setMenuHintText] = useState("");

  const [menuPreviewUrl, setMenuPreviewUrl] = useState<string | null>(null);
  const [useSampleMenu, setUseSampleMenu] = useState(true);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanMatchResult | null>(null);

  const [copiedTicket, setCopiedTicket] = useState(false);
  const [showCounterMode, setShowCounterMode] = useState(false);
  const [includePairing, setIncludePairing] = useState(true);
  const [claimingTicket, setClaimingTicket] = useState(false);
  const [claimedInfo, setClaimedInfo] = useState<{
    pastryRescued: boolean;
    pastryName: string | null;
    wasteRescuedCents: number;
  } | null>(null);

  // Portable Signed Taste Card
  const [tasteCardToken, setTasteCardToken] = useState<string | null>(null);
  const [tasteCardStatus, setTasteCardStatus] = useState<string | null>(null);
  const [importTokenInput, setImportTokenInput] = useState("");
  const [showImportBox, setShowImportBox] = useState(false);
  const [copiedCard, setCopiedCard] = useState(false);

  // Live Flash Combos published by the café team
  const [activeDeals, setActiveDeals] = useState<FlashCombo[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const ensureCustomerSession = useCallback(async () => {
    const res = await fetch("/api/auth/session", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAiLive(Boolean(data.aiProvider?.live ?? data.geminiLive));
      if (data.aiProvider?.label) {
        setAiProviderLabel(data.aiProvider.label);
      }
      if (data.authenticated) {
        setSessionReady(true);
        return true;
      }
    }

    const createRes = await fetch("/api/auth/customer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cafeId: DEFAULT_CAFE_ID }),
    });
    if (createRes.ok) {
      setSessionReady(true);
      return true;
    }
    return false;
  }, []);

  const loadTasteCardAndDeals = useCallback(async () => {
    const [cardRes, dealsRes] = await Promise.all([
      fetch("/api/taste-card", { cache: "no-store" }),
      fetch(`/api/deals?cafeId=${DEFAULT_CAFE_ID}`, { cache: "no-store" }),
    ]);

    if (cardRes.ok) {
      const cardData = await cardRes.json();
      if (cardData.hasCard && cardData.card?.profile) {
        setProfile(cardData.card.profile);
        setTasteCardToken(cardData.token);
      }
    }

    if (dealsRes.ok) {
      const dealsData = await dealsRes.json();
      setActiveDeals(dealsData.combos ?? []);
    }
  }, []);

  useEffect(() => {
    void ensureCustomerSession();
    void loadTasteCardAndDeals();

    const timer = setInterval(() => {
      void fetch(`/api/deals?cafeId=${DEFAULT_CAFE_ID}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.combos) setActiveDeals(d.combos);
        })
        .catch(() => {});
    }, 15_000);
    return () => clearInterval(timer);
  }, [ensureCustomerSession, loadTasteCardAndDeals]);

  // Dismiss fullscreen counter modal on Escape
  useEffect(() => {
    if (!showCounterMode) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setShowCounterMode(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showCounterMode]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Live camera unavailable on this browser. Upload a menu photo or load the Demo Menu Board."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError(
        "Camera permission was denied or unavailable. Upload a photo or use the Demo Menu Board."
      );
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    const width = Math.min(1280, video.videoWidth || 960);
    const ratio =
      video.videoHeight && video.videoWidth
        ? video.videoHeight / video.videoWidth
        : 0.75;
    canvas.width = width;
    canvas.height = Math.round(width * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setMenuPreviewUrl(canvas.toDataURL("image/jpeg", 0.88));
    setUseSampleMenu(false);
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setScanError("Image exceeds the 6MB server limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setMenuPreviewUrl(reader.result);
        setUseSampleMenu(false);
        setScanError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSnapDemoMenu = () => {
    setMenuPreviewUrl(renderDemoMenuBoardPng());
    setUseSampleMenu(true);
    setScanError(null);
    stopCamera();
  };

  const toggleDietary = (flag: DietaryFlag) => {
    setProfile((prev) => {
      const exists = prev.dietaryFlags.includes(flag);
      return {
        ...prev,
        dietaryFlags: exists
          ? prev.dietaryFlags.filter((f) => f !== flag)
          : [...prev.dietaryFlags, flag],
      };
    });
  };

  const handleScanMenu = async () => {
    setScanning(true);
    setScanError(null);
    try {
      if (!sessionReady) {
        await ensureCustomerSession();
      }

      let imagePayload = menuPreviewUrl;
      if (!imagePayload && useSampleMenu) {
        imagePayload = renderDemoMenuBoardPng();
        setMenuPreviewUrl(imagePayload);
      }

      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeId: DEFAULT_CAFE_ID,
          profile,
          imageBase64: imagePayload ?? undefined,
          useSampleMenu,
          menuHintText: menuHintText.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setScanError(data.error || "Could not analyze menu. Please retry.");
        return;
      }

      setResult(data as ScanMatchResult);
      setClaimedInfo(null);
      setIncludePairing(Boolean((data as ScanMatchResult).smartPairing));
    } catch {
      setScanError("Network error while matching menu.");
    } finally {
      setScanning(false);
    }
  };

  const handleSaveTasteCard = async () => {
    setTasteCardStatus(null);
    const res = await fetch("/api/taste-card", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
    const data = await res.json();
    if (!res.ok) {
      setTasteCardStatus(data.error || "Could not sign Taste Card.");
      return;
    }
    setTasteCardToken(data.token);
    setTasteCardStatus("Signed PII-free Taste Card saved for any café.");
  };

  const handleImportTasteCard = async () => {
    setTasteCardStatus(null);
    const res = await fetch("/api/taste-card", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: importTokenInput.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setTasteCardStatus(data.error || "Invalid Taste Card signature.");
      return;
    }
    setProfile(data.card.profile);
    setTasteCardToken(data.token);
    setImportTokenInput("");
    setShowImportBox(false);
    setTasteCardStatus("Taste Card signature verified and loaded.");
  };

  const handleClaimTicket = async () => {
    if (!result) return;
    setClaimingTicket(true);
    try {
      const pairing = includePairing ? result.smartPairing : null;
      const res = await fetch("/api/tickets/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeId: DEFAULT_CAFE_ID,
          scanId: result.scanId,
          ticketCode: result.baristaTicket.ticketCode,
          drinkName: result.baristaTicket.baseDrink,
          pastryId: pairing ? pairing.pastryId : null,
          discountedPriceCents: pairing ? pairing.discountedPriceCents : 0,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setClaimedInfo({
          pastryRescued: Boolean(data.pastryRescued),
          pastryName: data.pastryName ?? null,
          wasteRescuedCents: Number(data.wasteRescuedCents ?? 0),
        });
      }
    } finally {
      setClaimingTicket(false);
    }
  };

  const copyBaristaTicket = async () => {
    if (!result) return;
    const t = result.baristaTicket;
    const lines = [
      `SNAPSIP ${t.ticketCode}`,
      t.shorthandCallout,
      `Drink: ${t.baseDrink} (${t.temperature}, ${t.size})`,
      `Shots: ${t.espressoSpec}`,
      `Milk: ${t.milkSpec}`,
      `Syrup: ${t.syrupSpec}`,
      t.extraModifiers.length ? `Mods: ${t.extraModifiers.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    await navigator.clipboard.writeText(lines);
    setCopiedTicket(true);
    setTimeout(() => setCopiedTicket(false), 1800);
  };

  const copyTasteCardToken = async () => {
    if (!tasteCardToken) return;
    await navigator.clipboard.writeText(tasteCardToken);
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 1800);
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Live Off-Peak Flash Drop published by Manager */}
      {activeDeals.length > 0 && (
        <aside
          aria-label="Live café flash combo"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--accent-matcha)]/40 bg-[var(--accent-matcha-soft)] px-5 py-4 sm:flex-row sm:items-center"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent-matcha)]">
              <Zap className="h-3.5 w-3.5" />
              Live Off-Peak Flash Pairing • Save {activeDeals[0]!.discountPercent}%
            </div>
            <p className="text-base font-semibold text-[var(--ink-primary)]">
              {activeDeals[0]!.counterCopy}
            </p>
          </div>
          <div className="shrink-0 font-mono-tabular text-right">
            <span className="mr-2 text-sm text-[var(--ink-muted)] line-through">
              {formatCents(activeDeals[0]!.originalPriceCents)}
            </span>
            <span className="text-xl font-bold text-[var(--accent-matcha)]">
              {formatCents(activeDeals[0]!.comboPriceCents)}
            </span>
          </div>
        </aside>
      )}

      {/* Compact Editorial Masthead — Single JTBD Workflow */}
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <p className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-crema)]">
            01 Snap Menu → 02 Dial Taste → 03 Claim AI Drink + Zero-Waste Pastry Ticket
          </p>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
            Snap the menu. Order your exact pour &amp; rescue a pastry.
          </h1>
          <p className="mt-2 max-w-[62ch] text-base text-[var(--ink-secondary)]">
            AI reads this café&apos;s menu and live closing pastry tray in one pass—printing
            your exact barista ticket with a flavor-matched off-peak pairing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-1.5 font-medium text-[var(--ink-secondary)]">
            <span
              className={`h-2 w-2 rounded-full ${
                aiLive
                  ? "bg-[var(--accent-matcha)]"
                  : "bg-[var(--accent-crema)]"
              }`}
            />
            {aiProviderLabel}
          </span>
        </div>
      </div>

      {/* Main Editorial Split Workspace */}
      <div className="grid gap-10 lg:grid-cols-12">
        {/* LEFT RAIL: Viewfinder + 3 Tactile Sliders + Taste Card */}
        <div className="space-y-8 lg:col-span-7">
          {/* SECTION 1: MENU VIEWFINDER */}
          <section aria-labelledby="step-snap-heading" className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2
                id="step-snap-heading"
                className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]"
              >
                01 / Capture Menu
              </h2>
              <span className="text-xs text-[var(--ink-muted)]">
                JPEG, PNG, WebP up to 6 MB
              </span>
            </div>

            {/* Viewfinder Canvas */}
            <div className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-sunken)]">
              {cameraActive ? (
                <div className="relative">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-72 w-full object-cover"
                  />
                  {/* Purposeful scanner corner reticles + GPU-composited beam */}
                  <div className="pointer-events-none absolute inset-4 rounded-xl border border-[var(--accent-crema)]/50">
                    <div className="animate-scan-sweep h-0.5 w-full bg-[var(--accent-crema)] shadow-[0_0_12px_var(--accent-crema)]" />
                  </div>
                  <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={captureCameraFrame}
                      className="rounded-full bg-[var(--accent-crema)] px-5 py-2.5 text-sm font-bold text-[var(--accent-crema-ink)] shadow-lg transition-transform hover:scale-[1.02]"
                    >
                      Capture Frame
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="rounded-full bg-[var(--surface-canvas)]/85 px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] backdrop-blur-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : menuPreviewUrl ? (
                <div>
                  <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]">
                    <span className="font-medium">
                      {useSampleMenu
                        ? "Roast Lab Demo Chalkboard (10 specialty drinks)"
                        : "Captured Café Menu Photo"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuPreviewUrl(null);
                        setUseSampleMenu(true);
                      }}
                      className="font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      Remove
                    </button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={menuPreviewUrl}
                    alt="Captured café menu preview"
                    className="max-h-60 w-full object-contain p-3"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                  <ScanLine className="h-8 w-8 text-[var(--ink-muted)]" />
                  <p className="mt-3 max-w-[42ch] text-sm text-[var(--ink-secondary)]">
                    Point your phone camera at the chalkboard in front of you, upload a
                    photo, or load the live demo menu board.
                  </p>
                </div>
              )}
            </div>

            {/* Capture Action Bar */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-accent)]"
              >
                <Camera className="h-4 w-4 text-[var(--accent-crema)]" />
                {cameraActive ? "Close Camera" : "Use Camera"}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--border-accent)]"
              >
                <Upload className="h-4 w-4 text-[var(--ink-secondary)]" />
                Upload Photo
              </button>

              <button
                type="button"
                onClick={handleSnapDemoMenu}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-transparent px-4 py-2.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-subtle)] hover:text-[var(--ink-primary)]"
              >
                Load Demo Menu Board
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            {cameraError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)] px-4 py-2.5 text-sm text-[var(--ink-primary)]"
              >
                {cameraError}
              </p>
            )}

            {/* Optional live café specials / custom menu text */}
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="custom-menu-hint"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Optional: Type Today&apos;s Chalkboard Specials (e.g. &ldquo;Lavender Tahini Latte $7, Smoked Maple Cold Brew $6.50&rdquo;)
              </label>
              <input
                id="custom-menu-hint"
                type="text"
                maxLength={400}
                value={menuHintText}
                onChange={(e) => setMenuHintText(e.target.value)}
                placeholder="Leave blank to match the Roast Lab 10-drink specialty menu…"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-sunken)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>
          </section>

          {/* SECTION 2: THE 3 SLIDERS */}
          <section
            aria-labelledby="step-dial-heading"
            className="space-y-6 border-t border-[var(--border-hairline)] pt-7"
          >
            <div className="flex items-baseline justify-between">
              <h2
                id="step-dial-heading"
                className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]"
              >
                02 / Dial Your Taste
              </h2>
              <span className="text-xs text-[var(--ink-muted)]">
                Streams anonymized pulse to Barista Radar
              </span>
            </div>

            <div className="space-y-6">
              {/* KICK */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="slider-kick"
                    className="text-base font-semibold text-[var(--ink-primary)]"
                  >
                    Kick
                  </label>
                  <span className="font-mono-tabular text-sm text-[var(--ink-secondary)]">
                    <strong className="text-[var(--ink-primary)]">
                      {profile.kick}
                    </strong>{" "}
                    · {describeKick(profile.kick)}
                  </span>
                </div>
                <input
                  id="slider-kick"
                  type="range"
                  min={0}
                  max={100}
                  value={profile.kick}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, kick: Number(e.target.value) }))
                  }
                  className="snapsip-slider"
                />
                <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                  <span>Mellow / Decaf</span>
                  <span>Double Ristretto</span>
                </div>
              </div>

              {/* SWEET */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="slider-sweet"
                    className="text-base font-semibold text-[var(--ink-primary)]"
                  >
                    Sweet
                  </label>
                  <span className="font-mono-tabular text-sm text-[var(--ink-secondary)]">
                    <strong className="text-[var(--ink-primary)]">
                      {profile.sweet}
                    </strong>{" "}
                    · {describeSweet(profile.sweet)}
                  </span>
                </div>
                <input
                  id="slider-sweet"
                  type="range"
                  min={0}
                  max={100}
                  value={profile.sweet}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, sweet: Number(e.target.value) }))
                  }
                  className="snapsip-slider"
                />
                <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                  <span>Dry &amp; Unsweetened</span>
                  <span>Dessert Sweet</span>
                </div>
              </div>

              {/* VIBE */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="slider-vibe"
                    className="text-base font-semibold text-[var(--ink-primary)]"
                  >
                    Vibe
                  </label>
                  <span className="font-mono-tabular text-sm text-[var(--ink-secondary)]">
                    <strong className="text-[var(--ink-primary)]">
                      {profile.vibe}
                    </strong>{" "}
                    · {describeVibe(profile.vibe)}
                  </span>
                </div>
                <input
                  id="slider-vibe"
                  type="range"
                  min={0}
                  max={100}
                  value={profile.vibe}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, vibe: Number(e.target.value) }))
                  }
                  className="snapsip-slider"
                />
                <div className="flex justify-between text-xs text-[var(--ink-muted)]">
                  <span>Crisp, Bright &amp; Iced</span>
                  <span>Cozy, Spiced &amp; Velvety</span>
                </div>
              </div>
            </div>

            {/* Milk, Temperature, Dietary Controls */}
            <div className="grid gap-6 pt-2 sm:grid-cols-2">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Milk
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MILK_OPTIONS.map((opt) => {
                    const active = profile.milkPref === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setProfile((p) => ({ ...p, milkPref: opt.value }))
                        }
                        className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? "bg-[var(--ink-primary)] text-[var(--surface-canvas)] font-semibold"
                            : "border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Temp &amp; Dietary
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {TEMP_OPTIONS.map((opt) => {
                    const active = profile.tempPref === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setProfile((p) => ({ ...p, tempPref: opt.value }))
                        }
                        className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? "bg-[var(--ink-primary)] text-[var(--surface-canvas)] font-semibold"
                            : "border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {DIETARY_OPTIONS.map((opt) => {
                    const active = profile.dietaryFlags.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDietary(opt.value)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                          active
                            ? "border border-[var(--accent-matcha)] bg-[var(--accent-matcha-soft)] text-[var(--accent-matcha)]"
                            : "border border-[var(--border-hairline)] bg-transparent text-[var(--ink-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {scanError && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger-soft)] px-4 py-3 text-sm text-[var(--ink-primary)]"
              >
                {scanError}
              </p>
            )}

            {/* Primary Focal Action — sole owner of --accent-crema fill */}
            <button
              type="button"
              onClick={handleScanMenu}
              disabled={scanning}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-crema)] px-6 py-4 text-base font-bold text-[var(--accent-crema-ink)] transition-colors hover:bg-[var(--accent-crema-hover)] disabled:opacity-60"
            >
              {scanning ? (
                <>
                  <RefreshCw className="h-5 w-5 animate-spin" />
                  Running Live AI Sommelier…
                </>
              ) : (
                <>
                  <ScanLine className="h-5 w-5" />
                  Match My Drink &amp; Print Barista Ticket
                </>
              )}
            </button>
          </section>

          {/* SECTION 3: PORTABLE SIGNED TASTE CARD */}
          <section
            aria-labelledby="taste-card-heading"
            className="space-y-3 border-t border-[var(--border-hairline)] pt-7"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="taste-card-heading"
                className="flex items-center gap-2 font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Portable Signed Taste Card
              </h2>
              <span className="text-xs text-[var(--ink-muted)]">
                Zero PII · HS256 JWT
              </span>
            </div>

            <p className="max-w-[60ch] text-sm text-[var(--ink-secondary)]">
              Save your 3-slider vector as a cryptographically signed token to reuse
              across any SnapSip café without creating an account.
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleSaveTasteCard}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--border-accent)]"
              >
                <ShieldCheck className="h-4 w-4 text-[var(--accent-crema)]" />
                Save &amp; Sign Card
              </button>

              {tasteCardToken && (
                <button
                  type="button"
                  onClick={copyTasteCardToken}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--accent-matcha)]/40 bg-[var(--accent-matcha-soft)] px-3.5 py-2 text-sm font-semibold text-[var(--accent-matcha)]"
                >
                  {copiedCard ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copiedCard ? "Token Copied" : "Copy Portable Token"}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <KeyRound className="h-4 w-4" />
                Import Card
              </button>
            </div>

            {showImportBox && (
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={importTokenInput}
                  onChange={(e) => setImportTokenInput(e.target.value)}
                  placeholder="Paste signed Taste Card JWT…"
                  className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                />
                <button
                  type="button"
                  onClick={handleImportTasteCard}
                  className="rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-sm font-semibold text-[var(--surface-canvas)]"
                >
                  Verify
                </button>
              </div>
            )}

            {tasteCardStatus && (
              <p
                aria-live="polite"
                className="text-sm font-medium text-[var(--accent-matcha)]"
              >
                {tasteCardStatus}
              </p>
            )}
          </section>
        </div>

        {/* RIGHT RAIL: PRINT-GRADE THERMAL BARISTA TICKET */}
        <aside
          aria-live="polite"
          className="lg:col-span-5 lg:border-l lg:border-[var(--border-hairline)] lg:pl-8"
        >
          {!result ? (
            <div className="sticky top-24 flex min-h-[440px] flex-col justify-between rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 p-7">
              <div>
                <p className="font-mono-tabular text-xs font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                  03 / Barista Ticket
                </p>
                <h2 className="font-display mt-3 text-2xl font-bold text-[var(--ink-primary)]">
                  Ready for your pour.
                </h2>
                <p className="mt-2 max-w-[36ch] text-sm text-[var(--ink-secondary)]">
                  Tap <strong>Match My Drink</strong> to read the menu and print a
                  counter-ready order slip with exact shots, milk, and syrup pumps.
                </p>
              </div>

              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-5 font-mono-tabular text-xs text-[var(--ink-muted)]">
                <div className="flex justify-between">
                  <span>ACTIVE PROFILE</span>
                  <span className="text-[var(--ink-secondary)]">
                    K{profile.kick} · S{profile.sweet} · V{profile.vibe}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>MILK / TEMP</span>
                  <span className="uppercase text-[var(--ink-secondary)]">
                    {profile.milkPref} / {profile.tempPref}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="sticky top-24 space-y-6 animate-ticket-reveal">
              {/* Matched Drink Editorial Summary */}
              <div className="space-y-3">
                <div className="flex items-center justify-between font-mono-tabular text-xs">
                  <span className="uppercase tracking-widest text-[var(--ink-muted)]">
                    {result.matchedDrink.menuSection}
                  </span>
                  <span className="font-bold text-[var(--accent-matcha)]">
                    {result.matchedDrink.matchScore}% MATCH
                  </span>
                </div>

                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-3xl font-bold leading-tight text-[var(--ink-primary)]">
                    {result.matchedDrink.name}
                  </h2>
                  <span className="font-mono-tabular text-xl font-bold text-[var(--accent-crema)]">
                    {result.matchedDrink.price}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {result.matchedDrink.whyItMatches}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {result.matchedDrink.tastingNotes.map((note) => (
                    <span
                      key={note}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)]"
                    >
                      {note}
                    </span>
                  ))}
                </div>

                {/* Transparent AI Sommelier Reasoning Trace */}
                {result.aiReasoningSteps?.length > 0 && (
                  <ol className="space-y-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-sunken)] px-3.5 py-3 font-mono-tabular text-xs text-[var(--ink-secondary)]">
                    <li className="text-[11px] font-bold uppercase tracking-widest text-[var(--accent-matcha)]">
                      AI Decision Trace ({result.engine === "demo-fallback" ? "Demo Fallback" : result.modelUsed})
                    </li>
                    {result.aiReasoningSteps.map((step, idx) => (
                      <li key={idx} className="leading-snug">
                        {idx + 1}. {step}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Zero-Waste Pastry Pairing Add-On */}
              {result.smartPairing && (
                <div className="rounded-2xl border border-[var(--accent-matcha)]/45 bg-[var(--accent-matcha-soft)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono-tabular text-[11px] font-bold uppercase tracking-widest text-[var(--accent-matcha)]">
                        Zero-Waste AI Pairing · Save {result.smartPairing.discountPercent}%
                      </p>
                      <p className="mt-1 text-base font-bold text-[var(--ink-primary)]">
                        + {result.smartPairing.pastryName}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                        {result.smartPairing.pairingReason}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono-tabular">
                      <span className="block text-xs text-[var(--ink-muted)] line-through">
                        {formatCents(result.smartPairing.originalPriceCents)}
                      </span>
                      <span className="text-base font-bold text-[var(--accent-matcha)]">
                        {formatCents(result.smartPairing.discountedPriceCents)}
                      </span>
                    </div>
                  </div>
                  <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={includePairing}
                      disabled={claimedInfo !== null}
                      onChange={(e) => setIncludePairing(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent-matcha)]"
                    />
                    Include discounted pastry on my barista ticket ({result.smartPairing.quantityLeft} left · closes in {result.smartPairing.closesInMinutes}m)
                  </label>
                </div>
              )}

              {/* Authentic Thermal Barista Order Ticket */}
              <div className="drop-shadow-[0_18px_36px_rgba(0,0,0,0.55)]">
                <div className="ticket-serration-top" />
                <div className="bg-[var(--surface-ticket)] px-6 py-5 text-[var(--surface-ticket-ink)]">
                  <div className="flex items-start justify-between border-b-2 border-dashed border-[#C7B8A5] pb-3.5">
                    <div>
                      <p className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.2em] text-[#785E3E]">
                        BARISTA TICKET
                      </p>
                      <p className="font-mono-tabular mt-0.5 text-2xl font-bold tracking-tight">
                        {result.baristaTicket.ticketCode}
                      </p>
                    </div>
                    <div className="rounded-md bg-[#1D1610] px-2.5 py-1.5 font-mono-tabular text-xs font-bold text-[#F5D399]">
                      {result.baristaTicket.temperature.toUpperCase()} ·{" "}
                      {result.baristaTicket.size}
                    </div>
                  </div>

                  {/* Shorthand Barista Callout Strip */}
                  <div className="mt-4 rounded-lg bg-[#1D1610] px-3.5 py-3 font-mono-tabular text-xs font-semibold tracking-wide text-[#FAF2E6]">
                    {result.baristaTicket.shorthandCallout}
                  </div>

                  <dl className="mt-4 space-y-2.5 text-sm">
                    <div className="flex justify-between gap-4 border-b border-[#E8DAC8] pb-2">
                      <dt className="text-[#6E5942]">Base</dt>
                      <dd className="text-right font-bold">
                        {result.baristaTicket.baseDrink}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-[#E8DAC8] pb-2">
                      <dt className="text-[#6E5942]">Espresso</dt>
                      <dd className="text-right font-semibold">
                        {result.baristaTicket.espressoSpec}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-[#E8DAC8] pb-2">
                      <dt className="text-[#6E5942]">Milk</dt>
                      <dd className="text-right font-semibold">
                        {result.baristaTicket.milkSpec}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-[#E8DAC8] pb-2">
                      <dt className="text-[#6E5942]">Syrup</dt>
                      <dd className="text-right font-semibold">
                        {result.baristaTicket.syrupSpec}
                      </dd>
                    </div>
                    {result.baristaTicket.extraModifiers.length > 0 && (
                      <div className="flex justify-between gap-4 pt-0.5">
                        <dt className="text-[#6E5942]">Notes</dt>
                        <dd className="text-right font-semibold">
                          {result.baristaTicket.extraModifiers.join(" · ")}
                        </dd>
                      </div>
                    )}
                    {includePairing && result.smartPairing && (
                      <div className="flex justify-between gap-4 border-t border-dashed border-[#C7B8A5] pt-2.5">
                        <dt className="font-bold text-[#146B43]">
                          + Rescue Pastry (-{result.smartPairing.discountPercent}%)
                        </dt>
                        <dd className="text-right font-bold text-[#146B43]">
                          {result.smartPairing.pastryName} ({formatCents(result.smartPairing.discountedPriceCents)})
                        </dd>
                      </div>
                    )}
                  </dl>

                  {/* 1-Tap Closed-Loop Claim CTA */}
                  <div className="mt-5 space-y-2.5">
                    {claimedInfo ? (
                      <div className="rounded-lg bg-[#146B43] px-4 py-3 text-center text-sm font-bold text-white">
                        {claimedInfo.pastryRescued
                          ? `Ticket Locked · Rescued ${claimedInfo.pastryName} (${formatCents(claimedInfo.wasteRescuedCents)} saved)`
                          : "Ticket Locked · Ready for Barista Counter"}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleClaimTicket}
                        disabled={claimingTicket}
                        className="w-full rounded-lg bg-[#146B43] px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                      >
                        {claimingTicket
                          ? "Locking Ticket…"
                          : includePairing && result.smartPairing
                            ? `Claim Ticket & Rescue ${result.smartPairing.pastryName}`
                            : "Lock Ticket for Barista Counter"}
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={copyBaristaTicket}
                        className="flex items-center justify-center gap-2 rounded-lg bg-[#1D1610] px-3 py-2.5 text-sm font-bold text-[#FAF2E6] hover:bg-[#31251B]"
                      >
                        {copiedTicket ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedTicket ? "Copied" : "Copy Slip"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCounterMode(true)}
                        className="flex items-center justify-center gap-2 rounded-lg border-2 border-[#1D1610] px-3 py-2.5 text-sm font-bold text-[#1D1610] hover:bg-[#1D1610] hover:text-[#FAF2E6]"
                      >
                        <Expand className="h-4 w-4" />
                        Show Barista
                      </button>
                    </div>
                  </div>

                  <p className="mt-3.5 text-center font-mono-tabular text-[11px] text-[#7D6850]">
                    {result.engine.toUpperCase()} · {result.modelUsed}
                  </p>
                </div>
                <div className="ticket-serration-bottom" />
              </div>

              {/* Runner-Up */}
              <div className="border-t border-[var(--border-hairline)] pt-4">
                <div className="flex items-baseline justify-between font-mono-tabular text-xs text-[var(--ink-muted)]">
                  <span>RUNNER-UP ON THIS MENU</span>
                  <span className="font-semibold text-[var(--ink-secondary)]">
                    {result.runnerUp.price}
                  </span>
                </div>
                <p className="mt-1 text-base font-semibold text-[var(--ink-primary)]">
                  {result.runnerUp.name}
                </p>
                <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
                  {result.runnerUp.whyConsider}
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Fullscreen High-Contrast Show-to-Barista Modal */}
      {showCounterMode && result && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Barista counter ticket"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          onClick={() => setShowCounterMode(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--surface-ticket)] p-7 text-[var(--surface-ticket-ink)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-xs font-bold uppercase tracking-[0.2em] text-[#785E3E]">
                TICKET {result.baristaTicket.ticketCode}
              </span>
              <button
                type="button"
                aria-label="Close counter view"
                onClick={() => setShowCounterMode(false)}
                className="rounded-lg p-1.5 text-[#5D4A36] hover:bg-[#E8DAC8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <h3 className="font-display mt-2 text-3xl font-bold leading-tight">
              {result.baristaTicket.baseDrink}
            </h3>
            <div className="mt-4 rounded-xl bg-[#1D1610] p-4 font-mono-tabular text-sm font-bold leading-relaxed text-[#F5D399]">
              {result.baristaTicket.shorthandCallout}
            </div>
            <ul className="mt-5 space-y-2 text-base font-medium">
              <li>Shots: {result.baristaTicket.espressoSpec}</li>
              <li>Milk: {result.baristaTicket.milkSpec}</li>
              <li>Syrup: {result.baristaTicket.syrupSpec}</li>
              {result.baristaTicket.extraModifiers.map((m) => (
                <li key={m}>Note: {m}</li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setShowCounterMode(false)}
              className="mt-6 w-full rounded-xl bg-[#1D1610] py-3.5 text-base font-bold text-[#FAF2E6]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
