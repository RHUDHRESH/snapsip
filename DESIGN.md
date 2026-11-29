# SnapSip — DESIGN.md (Impeccable Design System)

## Surface Modes
- **Customer Menu Shazam (`/`)**: *Experience + Operate* hybrid — immediate above-the-fold viewfinder & 3 tactile sliders (Kick / Sweet / Vibe) with a high-contrast print-grade thermal Barista Ticket.
- **Barista Waste Radar (`/dashboard`)**: *Operate* mode — calm, high-density operational telemetry with `tabular-nums`, scannable demand distribution, closing-window inventory controls, and 1-click flash combo publishing.

## Color Roles (OKLCH — Perceptually Uniform, Dark-First)
All surfaces and inks are warm-tinted espresso neutrals rather than flat gray or inverted light mode:
- `--surface-canvas`: `oklch(15.5% 0.012 52)` (Deep espresso obsidian)
- `--surface-elevated`: `oklch(19.5% 0.014 52)` (Roasted bean panel)
- `--surface-sunken`: `oklch(12.5% 0.010 50)` (Inset control well)
- `--surface-ticket`: `oklch(97.5% 0.012 82)` (Warm uncoated thermal receipt paper)
- `--ink-primary`: `oklch(95.5% 0.012 75)` (Steamed oat cream)
- `--ink-secondary`: `oklch(78% 0.022 68)` (Derived warm taupe — never dead gray)
- `--ink-muted`: `oklch(62% 0.020 62)` (Secondary metadata)
- `--accent-crema`: `oklch(75% 0.165 68)` (Primary action & focus ring — owns CTA + active slider)
- `--accent-matcha`: `oklch(72% 0.145 158)` (Live telemetry & zero-waste radar action)
- `--status-danger`: `oklch(68% 0.175 26)` (Expiring waste exposure & error alerts)
- `--border-hairline`: `oklch(95% 0.015 70 / 0.10)`
- `--border-strong`: `oklch(75% 0.165 68 / 0.35)`

## Typography
- **Display / Drink Titles**: `Fraunces` (soft serif with optical sizing for café menu craftsmanship)
- **UI & Body Floor**: `Plus Jakarta Sans` (`16px` / `1rem` base body floor; `45–68ch` measure; dark-surface line-height `1.55` and slight positive tracking `+0.005em`)
- **Ticket & Telemetry Numerals**: `JetBrains Mono` with `font-variant-numeric: tabular-nums`

## Layout & Anti-Slop Guardrails
- No stacked decorative hero cards pushing the primary tool below the fold.
- Group related controls via spacing rhythm (`gap-8` across sections, `gap-3` within groups) and subtle hairlines instead of heavy nested borders.
- Primary accent (`--accent-crema`) is reserved for the primary scan CTA and active dial controls—never scattered across decorative badges.
- Strict keyboard focus order matching visual reading order with visible `2px` OKLCH focus rings.

## Motion
- Animate exclusively GPU-composited `transform` and `opacity` properties (`scaleX` for demand bars, `translateY` for scanner beam and ticket reveal).
- Honor `@media (prefers-reduced-motion: reduce)` across all transitions and animations.
