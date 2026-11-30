# Arthanir Voice — AI Context & Codebase Map

## 1. Product Purpose

**Arthanir Voice** is a standalone, offline-capable, browser-native voice-first transaction studio built for frontline storekeepers, weighbridge operators, site engineers, and dispatch clerks across Indian manufacturing units, EPC construction sites, and wholesale godowns.

Instead of scribbling *kaccha* paper slips at noisy, dusty truck gates and re-typing them into complex English-only forms at night, operators press `Space` (or tap **Push-to-Talk**) and speak naturally in **Indian English (`en-IN`)**, **Bengali (`bn-IN` / `বাংলা` / code-switched `"Benglish"`)**, or **Hindi/Hinglish (`hi-IN`)** to record verified **GST Dispatch Invoices** and **Weighbridge Goods Receipt Notes (GRNs)** in under 20 seconds — complete with playable recorded audio and a Web Crypto **SHA-256** statutory audit hash.

---

## 2. Repository Structure

```text
arthanir-voice/
├── .github/
│   └── workflows/
│       └── docker-smoke.yml         # Ubuntu Docker Compose CI smoke check (port 3388, zero .env)
├── AGENTS.md                        # Engineering invariants & AI agent guidelines
├── GEMINI.md                        # Workspace configuration & context discovery
├── LICENSE                          # MIT License (Anuvab Chakraborty)
├── README.md                        # Public quickstart, judge verification guide & architecture
├── Dockerfile                       # Multi-stage oven/bun:1-alpine -> nginx:1.27-alpine image
├── docker-compose.yml               # Single-command zero-key deployment on literal port 3388:3388
├── nginx.conf                       # Static SPA routing + /healthz endpoint on port 3388
├── .dockerignore                    # Lean Docker build context exclusions
├── .env.example                     # Zero-secret-key placeholder documentation
├── index.html                       # App entry HTML + inline SVG AV favicon
├── package.json                     # Zero-key Bun scripts (dev, build, preview, test, typecheck, check)
├── bun.lock                         # Bun lockfile for fast deterministic installs
├── tsconfig.json                    # Strict TypeScript configuration
├── vite.config.ts                   # Vite 6 + Vue 3.5 + Tailwind CSS v4 config
├── docs/
│   ├── AI_CONTEXT.md                # This file — codebase & domain reference
│   ├── ARCHITECTURE.md              # 4-state FSM, statutory math, DSP & UI architecture
│   └── round-1/                     # Historical Round 1 product design artifacts
│       ├── activity-1-idea.md       # Problem, target users, voice-first flow & rationale
│       ├── activity-2-prompt.md     # Full prototype specification & edge-case blueprint
│       └── activity-3-impact.md     # Beneficiaries, pilot KPIs & honest shopfloor risks
├── src/
│   ├── main.ts                      # Vue 3 mount entry
│   ├── style.css                    # Tailwind v4 + print pass + @container responsive table CSS
│   ├── App.vue                      # 3-zone Gate Studio (Voice HUD, Draft Workspace, Audit Ledger)
│   ├── components/
│   │   └── PrintableSlipModal.vue   # Accessible <dialog> Tax Invoice & Weighbridge Gate Pass (Print/PDF)
│   ├── data/
│   │   └── masterData.ts            # Seller profile (WB-19), 5 Modulo-36 parties, 4 HSN items, 8 voice chips
│   └── engine/
│       ├── normalizer.ts            # Modulo-36 GSTIN, 36 Indian GST states/RTOs, Indic numbers & phonetic key
│       ├── orchestrator.ts          # 4-state FSM, paise-exact CGST+SGST/IGST math & slot prompting
│       ├── audio.ts                 # 80Hz HPF Web Audio waveform, Indian TTS scoring, Web Speech & SHA-256 fallback
│       └── storage.ts               # IndexedDB + localStorage persistence for ledger & audio clips
├── tests/
│   ├── voiceEngine.spec.ts          # Core normalizer, FSM, SHA-256 fallback & Indian voice priority tests
│   └── swarmJudge.spec.ts           # 5-persona multilingual, ad-hoc B2C & adversarial guardrail stress suite
└── demo/                            # Standalone @astrake/recorder + msedge-tts studio demo video pipeline
```

---

## 3. Seeded Enterprise Master Data (`src/data/masterData.ts`)

- **Seller Depot:** `Arthanir Industrial Depot Pvt. Ltd.`, Dankuni Industrial Gate, Kolkata — **State `19` (West Bengal)**, Modulo-36 verified GSTIN `19AABCA1024K1ZZ`.
- **5 Seeded Counterparties:**
  1. `Riya Traders` — Kolkata, West Bengal (`19`) -> **Intra-State (`CGST + SGST`)**
  2. `Riya Enterprise` — Durgapur, West Bengal (`19`) -> **Intra-State (`CGST + SGST`)** *(paired with Riya Traders to demonstrate `1 vs 2` voice disambiguation when user says `"Riya"` alone)*
  3. `Shree Balaji Infra` — Siliguri, West Bengal (`19`) -> **Intra-State (`CGST + SGST`)**
  4. `Tata Steel` — Jamshedpur, Jharkhand (`20`) -> **Inter-State (`IGST`)**
  5. `Kaveri Hardware` — Bhubaneswar, Odisha (`21`) -> **Inter-State (`IGST`)**
- **4 Seeded Industrial Materials:**
  1. `OPC 53 Cement` — HSN `2523`, `28%` GST (`14%+14%` CGST/SGST or `28%` IGST), unit `bags`, ref rate `₹390`
  2. `TMT Fe550D Bar` — HSN `7214`, `18%` GST, unit `tonne`, ref rate `₹52,000`
  3. `River Sand` — HSN `2505`, `5%` GST, unit `tonne`, ref rate `₹1,450`
  4. `MS Binding Wire` — HSN `7217`, `18%` GST, unit `kg`, ref rate `₹74`

---

## 4. Key Benchmark Calculations (Verified in `tests/voiceEngine.spec.ts`)

1. **Intra-State GST Dispatch Invoice (`Riya Traders Kolkata`):**
   - `50 bags × ₹390 = ₹19,500.00` Taxable Value
   - `14% CGST = ₹2,730.00` + `14% SGST = ₹2,730.00` (`₹5,460.00` total GST)
   - **Grand Total = `₹24,960.00`**
2. **Inter-State Benglish Weighbridge GRN (`Tata Steel Jamshedpur`):**
   - `Gross 32.7 tonne − Tare 8.2 tonne = Net 24.5 tonne`
   - `24.5 tonne × ₹52,000 = ₹12,74,000.00` Taxable Value
   - `18% IGST = ₹2,29,320.00`
   - **Grand Total = `₹15,03,320.00`**
