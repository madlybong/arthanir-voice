# Arthanir Voice — Agent & Engineering Guidelines

> **Project:** `arthanir-voice` — Standalone Voice-First Bilingual GST Dispatch Invoice & Weighbridge GRN Gate Studio  
> **Author:** Anuvab Chakraborty (`madlybong`)  
> **License:** MIT

---

## 1. Standalone Identity & Zero-Key Mandate

- **100% Standalone Repository:** `arthanir-voice` is an independent, self-contained open-source web application (`Vue 3.5 + Vite 6 + Tailwind CSS v4 + TypeScript + Bun`).
- **Zero Secret Keys:** The application MUST start and function 100% out of the box via `bun install && bun run dev` with **no `.env` files, API keys, cloud tokens, or external servers**.
- **Bun-Native Runtime & Test Suite:** Use `bun` (`bun.lock`, `bun:test`, `bun --bun vite`, `vue-tsc`) as the sole package manager, test runner, and build toolchain.

---

## 2. Core Architectural Invariants

1. **Deterministic 4-State Voice Finite State Machine (`src/engine/orchestrator.ts`):**
   - States: `IDLE -> LISTENING -> SLOT_PROMPTING -> REVIEW_CONFIRM`.
   - **Zero Auto-Submit Safety:** Spoken utterances populate, normalize, and validate fields deterministically, and may auto-switch between `[GST Dispatch Invoice]` and `[Weighbridge GRN]`, but **never commit** a ledger entry without explicit user confirmation (`"Approve"`, `"Thik ache"`, or `Enter` / button click in `REVIEW_CONFIRM`).
   - **Noise & Error Preservation:** Low-confidence audio or gate noise must never wipe previously verified green slots.
2. **Bilingual & Multilingual Statutory Precision (`src/engine/normalizer.ts`):**
   - Supports Indian English (`en-IN`), Bengali (`bn-IN` / `বাংলা` / code-switched `"Benglish"`), and Hindi/Hinglish (`hi-IN`).
   - Parses spoken Indian multipliers (`lakh`, `crore`, `পঁচিশ লক্ষ`, `বাহান্ন হাজার`, `dashomik`, `"double two"`, `"triple zero"`).
   - Validates 15-character Indian GSTINs using the official **GSTN Modulo-36** check-digit algorithm (`computeGstinCheckDigit`, `validateGstinWithChecksum`) and Indian RTO vehicle numbers (`WB-23-D-4412`).
   - Matches party and material names across Latin, Bengali, and Devanagari scripts using an accent-invariant Indic consonant skeleton (`phoneticIndicKey`), triggering numbered voice disambiguation (`1 vs 2`) when two parties match closely.
   - Computes GST in integer paise (`CGST + SGST` when `partyStateCode === sellerStateCode`, `IGST` when inter-state).
3. **Browser-Native Audio Conditioning & Cryptographic Evidence (`src/engine/audio.ts` & `src/engine/storage.ts`):**
   - Applies an `80 Hz` high-pass `BiquadFilterNode` on live microphone streams to attenuate low-frequency truck/diesel rumble and drives a 24-bar real-time HUD waveform.
   - Records compressed voice evidence (`.webm`/`.wav`), computes its real **SHA-256** digest via Web Crypto (`crypto.subtle.digest`), and persists ledger records + playable audio clips locally in `IndexedDB` (with `localStorage` fallback).
   - Always maintain **Mic-Free Gate Simulator Chips** and custom text utterance simulation so evaluators without a physical microphone or Web Speech API support can test every flow end-to-end.
4. **Industrial Instrument UI Discipline:**
   - High-contrast warm carbon dark surfaces (`#0c0a09` / `#161412`) with a single locked Signal Amber accent (`#f59e0b`) and semantic verification states (Emerald = verified slot, Amber = missing/prompting slot, Rose = statutory guardrail error).
   - Tabular monospace numerals (`font-mono-tabular`) for all quantities, weights, GSTINs, rates, taxes, and SHA-256 hashes.
   - Accessible native `<dialog>` modals (with light-dismiss, `Esc`, and `@media print` statutory gate-pass styling), forced-colors-safe tab indicators, and `@container` responsive ledger tables.

---

## 3. Context & Historical References

- Read [docs/AI_CONTEXT.md](docs/AI_CONTEXT.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete module map and domain specifications.
- Read [docs/round-1/](docs/round-1/) for the historical Round 1 specification artifacts (Idea, Prototype Prompt, and Impact metrics).
- If `.hackathon-context/HANDOVER_CONTEXT.md` exists locally on disk (gitignored), read it at session start for local project handover notes, pitch deck briefs, demo video scripts, and reference screenshots.

---

## 4. Verification Gate

Before committing or pushing changes, always run:

```bash
bun run check
```

(`vue-tsc -b --noEmit && bun test && bun --bun vite build`) to verify zero TypeScript errors, 100% passing unit tests, and a clean static production bundle in `dist/`.
