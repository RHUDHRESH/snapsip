# SnapSip — PRODUCT.md

## Product Vision
**SnapSip** eliminates specialty coffee menu paralysis for customers while converting every menu scan into live, actionable demand intelligence that helps cafés eliminate closing-time pastry waste.

## Core User Flows
1. **Customer (3-Second Hook — `/`)**:
   - Point mobile camera at a real café menu (or upload / snap the built-in Demo Menu Board).
   - Dial 3 intuitive sliders: **Kick**, **Sweet**, **Vibe** (+ optional Milk/Temp/Dietary filters).
   - Gemini Multimodal (`gemini-4-hydrogen`) returns the exact matching drink on *that* café's menu and generates a counter-ready **1-Tap Barista Ticket** with shorthand callout and modifiers.
   - Save a PII-free **Signed Taste Card** (HMAC-SHA256 JWT) reusable across any SnapSip café.
2. **Café Team (Live Waste Radar — `/dashboard`)**:
   - Manager-only JWT RBAC dashboard with real-time Server-Sent Events (SSE) streaming.
   - Displays live Flavor Demand telemetry (Kick/Sweet/Vibe vector, Iced/Hot split, top flavor notes, milk demand) alongside closing-window unsold pastry inventory.
   - **1-Click Off-Peak Flash Combos**: Gemini correlates live customer cravings with expiring pastries and publishes live deals straight to customers' screens.
