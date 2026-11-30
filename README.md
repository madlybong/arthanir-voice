# Arthanir Voice — Voice-First GST & Weighbridge Gate Studio

[![Docker Compose Smoke Check](https://github.com/madlybong/arthanir-voice/actions/workflows/docker-smoke.yml/badge.svg)](https://github.com/madlybong/arthanir-voice/actions/workflows/docker-smoke.yml)
![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)
![Zero Secret Keys](https://img.shields.io/badge/Secret_Keys-Zero_Required-10b981.svg)
![Tests: 37/37 Passing](https://img.shields.io/badge/Tests-37%2F37_Passing_(206_assertions)-10b981.svg)
![Docker Port: 3388](https://img.shields.io/badge/Docker_Port-3388-f59e0b.svg)

> **Theme:** `Livelihoods and small business` (`Scaler × Wispr Flow — Build for Bharat`)  
> **Live Demo:** https://arthanir.anuvab.in  
> **YouTube Demo (2:51):** https://youtu.be/sMMXonCzRMI  
> **Zero Secret Keys:** Starts with a single command (`docker compose up` on port `3388` or `bun install && bun run dev` on port `5173`) — **no `.env` file, API keys, or backend servers required**.

## The Problem
Across Indian manufacturing units, construction sites, and wholesale godowns, storekeepers and weighbridge operators must record incoming **Goods Receipt Notes (GRNs)** and **GST Dispatch Invoices** with 15-character GSTINs, HSN codes, vehicle RTO numbers, and Indian-unit quantities (`lakh`, `crore`, `tonne`, `bags`) while standing at noisy, dusty gates with occupied hands. Because rigid English-only ERP forms are impossible to type at physical handover, staff scribble *kaccha* paper slips and re-type them at night — causing truck detention delays, e-Way Bill errors, inventory drift, and MSME 45-day payment compliance issues.

## Core End-to-End Voice Flow
**Arthanir Voice** implements a deterministic **4-State Finite State Machine** (`Idle -> Listening -> Slot Prompting -> Review & Confirm`):

1. **Speak Naturally (`en-IN`, `bn-IN` বাংলা / Benglish, `hi-IN` Hinglish):**
   - Press `Space` or tap **Push-to-Talk** (`80 Hz` high-pass mic filter suppresses low-frequency diesel rumble).
   - **Intra-State GST Invoice:** *"Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412"* (`₹19,500 + 14% CGST + 14% SGST = ₹24,960.00`).
   - **Inter-State Benglish Weighbridge GRN:** *"Tata Steel theke 24.5 tonne TMT bar esheche, gross 32.7 tonne, tare 8.2 tonne, rate 52 thousand, truck JH 05 AN 9081"* (`Net 24.5 MT, 18% Inter-State IGST = ₹15,03,320.00`).
2. **Bilingual Statutory Normalizer & Cross-Script Phonetic Matching:**
   - Converts spoken Indian multipliers (`lakh`, `crore`, `পঁচিশ লক্ষ`, `বাহান্ন হাজার`, `"double two"`) into paise-exact numbers.
   - Maps cross-script and accented pronunciations (`টাটা স্টিল`, `टाटा स्टील`, `"Tata Stil"`, `রিয়া ট্রেডার্স`, `"Riya Tredars"`) to canonical master records via an Indic consonant skeleton.
   - Verifies 15-character GSTINs using the official **GSTN Modulo-36 check-digit** algorithm and auto-selects **CGST+SGST** (intra-state WB-19) vs **IGST** (inter-state JH-20 / OD-21).
3. **Multi-Turn Slot Prompting & Guardrails (When Things Go Wrong):**
   - **Missing Slot:** Asks *only* for the missing field (*"Got 120 bags OPC 53 Cement for Shree Balaji Infra. What is the truck number?"*).
   - **Close-Match Ambiguity:** Saying *"Riya"* prompts numbered voice disambiguation (*"Say 1 for Riya Traders Kolkata, or 2 for Riya Enterprise Durgapur"*).
   - **Gate Noise:** Low-confidence / noisy audio never guesses and never wipes already-filled green slots.
   - **Statutory Guardrails:** Blocks invalid Modulo-36 GSTIN check digits and `Tare >= Gross` weighbridge errors in red with targeted spoken repair prompts.
4. **Spoken Approval, Cryptographic Voice Audit Trail & Printable Gate Pass:**
   - Say **"Approve"** / **"Thik ache"** (or press `Enter`) to post, or say *"Change quantity to 60 bags"* to edit in-place.
   - Every committed entry persists locally in **IndexedDB**, chains a **playable voice clip** and its **Web Crypto SHA-256 hash**, and generates a 1-click **Printable GST Tax Invoice / Weighbridge Gate Pass**.

## Quickstart (Zero Secret Keys)

### Option A — Single-Command Docker Compose (Recommended for Evaluation)

No `.env` file or API keys are needed (see [`.env.example`](.env.example); the container serves directly on literal port `3388`):

```bash
docker compose up --build
```

Open **`http://localhost:3388`** once the container starts. The multi-stage build compiles `dist/` with Bun and serves the static SPA via Nginx (including a pure-TypeScript SHA-256 fallback in `src/engine/audio.ts` when `crypto.subtle` is unavailable on non-localhost HTTP origins). Every push to `main` is verified on Ubuntu via [`.github/workflows/docker-smoke.yml`](.github/workflows/docker-smoke.yml) with zero `.env` files.

### Option B — Local Bun Development

```bash
# Install dependencies with Bun
bun install

# Start development server at http://localhost:5173
bun run dev

# Run full verification gate (strict TypeScript + 37 bun:test cases + Vite production build)
bun run check
```

> **Judge Testing Without a Microphone:** Alongside live Web Speech + Web Audio capture in Chrome/Edge, the HUD includes **8 one-click Gate Voice Simulator Chips** and a **Custom Utterance Bar** supporting Indian English (`en-IN`), Bengali/Benglish (`bn-IN`), Hindi/Devanagari/Hinglish (`hi-IN`), all 36 Indian GST state codes & RTO plates, ad-hoc parties (with GSTIN or `unregistered` B2C), `1 vs 2` disambiguation, Modulo-36 repair, `Tare > Gross` blocking, and 90 dB gate noise.

## 60-Second Judge Verification Guide (No Mic Required)

1. Open **`https://arthanir.anuvab.in`** (or run `docker compose up --build` and open `http://localhost:3388`).
2. **Intra-State GST Dispatch Invoice (`en-IN`):** Click **`en-IN • Full Invoice`** -> verifies Riya Traders (`WB-19`), computes `50 bags × ₹390 + 14% CGST + 14% SGST = ₹24,960.00`, waits in `REVIEW_CONFIRM` (**zero auto-submit**) -> click **Approve** -> generates `INV-26-1042` with playable `.wav`/`.webm` voice clip, **SHA-256 digest**, and printable Gate Pass modal.
3. **Inter-State Benglish Weighbridge GRN (`bn-IN`):** Click **`bn-IN • Weighbridge GRN`** -> auto-switches to **Weighbridge GRN**, parses `"Tata Steel theke 24.5 tonne ... rate 52 thousand"`, calculates **Net 24.5 MT** (`32.7G - 8.2T`) and **18% IGST = ₹15,03,320.00**.
4. **Multi-Turn Slot Prompt, Disambiguation & Guardrails:** Try **`2 · Slot Prompt`**, **`3 · Ambiguity (1 vs 2)`** (`"Riya"` -> reply `"2"`), **`6 · Bad GSTIN Mod-36`**, **`7 · Tare >= Gross`**, and **`8 · 90 dB Gate Noise`** (verifies green slots stay intact!).

## Engineering & Verification Snapshot

| Capability / Check | Measured Implementation & Status |
|---|---|
| **Custom Source + Test LOC** | **`4,430` lines** (`src/`: 3,857 lines across Vue/TS/CSS · `tests/`: 573 lines) |
| **Automated Test Suite (`bun test`)** | **`37 pass / 0 fail`** (**`206` assertions** across [`tests/voiceEngine.spec.ts`](tests/voiceEngine.spec.ts) & [`tests/swarmJudge.spec.ts`](tests/swarmJudge.spec.ts)) |
| **Docker Single-Command Boot** | Multi-stage `oven/bun:1-alpine` -> `nginx:1.27-alpine` on port `3388` (`/healthz` = `200 ok`), CI-verified on Ubuntu via [`.github/workflows/docker-smoke.yml`](.github/workflows/docker-smoke.yml) |
| **Audio Conditioning & Evidence** | `80 Hz` high-pass `BiquadFilterNode`, `pickPreferredIndianVoice` Indian TTS prioritization, Web Crypto SHA-256 + pure-TS FIPS 180-4 fallback (`sha256PureFallback`) for plain-HTTP Docker hosts |
| **Indian Statutory Coverage** | Official GSTN **Modulo-36** check-digit verifier, **all 36 Indian GST state codes & RTOs**, Indian multipliers (`lakh`/`crore`/`dashomik`/`हज़ार`), cross-script Indic consonant skeleton, and ad-hoc B2C/GSTIN party flow |

## Reproducible Demo Video (`demo/`)

A standalone [`@astrake/recorder`](https://github.com/astrake-india/astrake-recorder) studio pipeline lives under [`demo/`](demo/) so root `bun install` stays fast and dependency-light:

```bash
cd demo
bun install
bun run render
```

This starts a local preview of `dist/`, captures live UI flows headlessly via Playwright, synthesizes bilingual Indian neural voiceover via [`msedge-tts`](demo/edge-tts.ts) (`en-IN-PrabhatNeural`, `bn-IN-BashkarNeural`, `hi-IN-MadhurNeural`, `en-IN-NeerjaExpressiveNeural`) + procedural SFX/ambient audio, renders `1920x1080 @ 30fps` H.264 MP4 output, and runs the automated QA suite.

## Documentation
- [AI Context & Codebase Map](docs/AI_CONTEXT.md)
- [System Architecture & 4-State FSM](docs/ARCHITECTURE.md)
- [Round 1 Design Specifications (`docs/round-1/`)](docs/round-1/)

## Author & License
Built by **Anuvab Chakraborty** (`@madlybong`). Released under the [MIT License](LICENSE).
