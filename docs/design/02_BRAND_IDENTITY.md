# NetPhantom — Brand & Visual Identity Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-02` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `DEC-008`, `NFR-015`, `NFR-017` |

---

## 1. Brand Essence & Positioning

- **Product Name**: **NetPhantom**
- **Tagline**: *See What Your Network Hides.*
- **Visual Personality**: *Surgical, calm, forensic, credible.* NetPhantom looks and behaves like a serious commercial network intelligence platform built by infrastructure engineers—not a sci-fi movie prop or flashy crypto dashboard.
- **Core Visual Metaphor**: **Signal Clarity in Deep Dark Space.** Deep midnight navy and near-black operational surfaces quiet visual noise so real telemetry curves, failing topology edges, and verified diagnostic evidence command effortless focus.

---

## 2. Logo Mark & Wordmark Specification

### 2.1 Geometric Emblem ("Spectral Node")
- **Concept**: A crisp geometric hexagonal/diamond network node silhouette intersected by an internal precision signal trace (two connected vertices with a subtle hollow core representing hidden network behavior revealed).
- **Construction Grid**: `24×24 px` integer viewBox, `1.75 px` uniform stroke weight, clean mitered corners matching Lucide iconography.
- **Color Usage**:
  - **Primary (Dark Surfaces)**: Outer geometry in `#60A5FA` (Electric Blue), inner diagnostic signal vertex in `#A78BFA` (Violet) or solid `#F1F5F9` monochrome in compact headers.
  - **Monochrome Print / Export**: Solid `#0F172A` on white print-to-PDF reports (`FR-029`).
- **Clear Space**: Minimum `8 px` padding around mark in sidebar/header; never apply drop-shadow bloom or animated pulse rings to the brand logo.

### 2.2 Wordmark Lockup
- **Typography**: `Space Grotesk`, Weight `600` (SemiBold), Letter-spacing `-0.025em`.
- **Casing**: `NetPhantom` (PascalCase — never `NETPHANTOM` in body UI, reserving uppercase strictly for dense micro-labels/badges).
- **Compact Mode (Collapsed Sidebar / Mobile Header)**: Emblem only (`24×24 px`) with accessible `aria-label="NetPhantom Home"`.

---

## 3. Color Philosophy & Semantic Restraint

NetPhantom uses a **tiered dark slate-navy architecture** instead of pure `#000000` black (preventing OLED halation/eye strain) or flat gray (preserving distinctive cybersecurity depth):

1. **Midnight Canvas (`#060911`)**: Deepest base background behind primary layout chrome.
2. **Architectural Surfaces (`#0A0F1A` → `#0E1525` → `#141D31`)**: Three subtle elevation steps distinguished primarily by crisp `1px` borders (`#1E2A42` / `#2A3A57`) rather than muddy shadows or blur.
3. **Purposeful Dual Accents**:
   - **Electric Blue (`#2563EB` fill / `#60A5FA` text)** is the universal interactive anchor (primary actions, active navigation bar, focus rings, primary latency series).
   - **Violet (`#7C3AED` / `#8B5CF6` / `#C4B5FD`)** carries explicit **product semantics**: `SIMULATED` network provenance and **Layer 4 AI-Generated** narrative badges—never used arbitrarily for generic buttons.
4. **Restrained Status Colors**: Emerald (healthy & `REAL AGENT`), Amber (degraded warning & `DEMO SANDBOX`), and Red (critical failure/outage). Muted tinted backgrounds (`#0B2922`, `#2D210B`, `#341319`) keep severity scannable without screaming neon saturation.

---

## 4. Typography Identity (`DEC-008` Locked)

Three purpose-assigned typefaces create immediate technical authority:

| Font Family | Role | Rationale |
| :--- | :--- | :--- |
| **`Space Grotesk`** | Page titles (`H1`), section titles (`H2`), modal titles, brand wordmark | Crisp geometric technical character with strong visual identity distinct from generic Inter-only SaaS templates. |
| **`Inter`** | Body copy, navigation items, buttons, form labels, table descriptions, AI narratives | Unmatched legibility at small UI sizes (`12px–14px`) on both HiDPI desktops and mobile screens. |
| **`JetBrains Mono`** | All telemetry numbers (`18.4 ms`, `0.0%`), IP/MAC addresses, DNS RCODEs, timestamps, node keys (`rtr-core-1`), CLI commands, confidence percentages | Engineered monospace with `font-variant-numeric: tabular-nums` so live-updating metrics and table columns never jitter horizontally. |

---

## 5. Iconography & Surface Craft

- **Icon System**: Exclusive use of **Lucide React** (`1.5px` stroke at `16px`, `1.75px` stroke at `20px`) for uniform geometric precision.
- **Canonical Module Icon Mapping**:
  - Overview Dashboard: `LayoutDashboard`
  - Local Monitor: `Activity`
  - Device Center: `Server`
  - PhantomSim: `Network`
  - PhantomTrace: `Route`
  - PhantomDetect: `Radar`
  - PhantomAI: `BrainCircuit`
  - Diagnostic History: `History`
  - Analytics & Reports: `BarChart3`
  - Settings: `Settings`
- **Border Radius Discipline**:
  - Inputs, Buttons, Table rows, Badges: `6px` (`--radius-sm` / `--radius-md`).
  - Operational Panels & Cards: `8px` (`--radius-lg`).
  - Modals & Popovers: `10px` (`--radius-xl`).
  - Status Dots / Pill Chips: `9999px` (used sparingly for status dots and compact tags, never large containers).
- **Controlled Elevation**: Flat panels by default (`box-shadow: none`); subtle dark elevation shadow reserved exclusively for floating popovers, dropdowns, toasts, and modal dialogs.

---

## 6. Voice, Tone & Microcopy Standards

NetPhantom speaks like a **calm, precise Site Reliability Engineer**:

| Context | Avoid (Generic / AI Slop) | NetPhantom Standard |
| :--- | :--- | :--- |
| **Offline Local Agent** | *"Oops! Nothing here yet! Connect now to unlock magic!"* | *"No active local agent connected. Last heartbeat: never. Run the read-only Windows agent locally to stream live telemetry, or explore PhantomSim."* |
| **AI Fallback Mode** | *"AI Error 503 — Service Broken"* | *"Deterministic Mode · Gemini unavailable. Root cause, confidence breakdown, and evidence citations remain fully operational."* |
| **Confidence Display** | *"AI is 91% sure!"* | *"91% Deterministic Confidence · 4 corroborating evidence signals"* |
| **Troubleshooting Advice** | *"Click Fix Network Now"* | *"Recommended Verification (Read-Only): Test fallback DNS using `nslookup example.com 1.1.1.1`. NetPhantom never modifies host settings automatically."* |
| **Unavailable Probe** | Showing `0.0 ms` | *"ICMP Unavailable (Non-admin / Firewalled) · Using TCP 443 RTT fallback"* |
