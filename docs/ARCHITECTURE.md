# Arthanir Voice — System Architecture

## 1. 4-State Deterministic Orchestrator (`src/engine/orchestrator.ts`)

To ensure voice input never creates an unreviewed or invalid tax/inventory entry, every voice interaction transitions through a strict 4-state finite state machine:

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> LISTENING: Spacebar / Push-to-Talk
    LISTENING --> SLOT_PROMPTING: Missing Required Slot / Ambiguity / Guardrail Error
    LISTENING --> REVIEW_CONFIRM: All Statutory Slots Complete & Valid
    SLOT_PROMPTING --> LISTENING: Operator Speaks Follow-Up Slot
    SLOT_PROMPTING --> REVIEW_CONFIRM: Final Missing Slot Resolved
    REVIEW_CONFIRM --> LISTENING: Spoken In-Place Edit ("Change quantity to 60 bags")
    REVIEW_CONFIRM --> IDLE: "Approve" / "Thik ache" / Enter -> Commit + SHA-256 Hash
```

### Required Statutory Slots
- **GST Dispatch Invoice (`INVOICE`):** `[Customer Party, Valid GSTIN, Material, HSN, Quantity > 0, Unit Rate > 0, RTO Vehicle No]`
- **Weighbridge GRN (`GRN`):** `[Supplier Party, Valid GSTIN, Material, HSN, Net Weight > 0 (or Gross > Tare), Unit Rate > 0, RTO Vehicle / Challan No]`

---

## 2. Bilingual Normalizer & Indic Phonetic Engine (`src/engine/normalizer.ts`)

1. **Indic Digit & Multiplier Parsing (`parseBilingualIndianNumber`):**
   - Transliterates Bengali (`০–৯`) and Devanagari (`०–९`) numerals to ASCII.
   - Expands spoken digit repetitions (`"double two"` -> `"22"`, `"triple zero"` -> `"000"`).
   - Evaluates English, Bengali script, Benglish, and Hinglish multipliers (`crore` / `কোটি` = $10^7$, `lakh` / `লক্ষ` = $10^5$, `thousand` / `হাজার` / `hajar` = $10^3$, `point` / `দশমিক` / `dashomik`).
2. **Cross-Script Consonant Skeleton (`phoneticIndicKey`):**
   - Normalizes Bengali (including decomposed nukta sequences `য়`, `ড়`, `ঢ়`), Devanagari, and English Latin characters into a single phonetic consonant skeleton (collapsing aspirates `kh/gh/ch/th/dh/ph/bh`, sibilants `sh/s`, labials `v/w/b`, and medial unstressed vowels).
   - Ensures `"টাটা স্টিল"`, `"टाटा स्टील"`, `"Tata Stil"`, and `"Tata Steel"` map to `"ttstl"`, and `"রিয়া ট্রেডার্স"`, `"रिया ट्रेडर्स"`, `"Riya Tredars"`, and `"Riya Traders"` map to `"rytrdrs"`.
3. **Official GSTN Modulo-36 Checksum (`validateGstinWithChecksum`):**
   - Validates Indian State Code (`01`–`38`), embedded 10-character PAN structure, 14th character `'Z'`, and computes the 15th check character over `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ` using alternating weights `1, 2`.

---

## 3. Audio Conditioning, Cryptographic Evidence & Local Persistence

1. **80 Hz High-Pass Gate Filter (`src/engine/audio.ts`):**
   - Connects `MediaStreamAudioSourceNode -> BiquadFilterNode (highpass @ 80 Hz) -> AnalyserNode` to attenuate low-frequency diesel engine rumble while driving the 24-bar HUD visualizer.
2. **Tamper-Evident SHA-256 Voice Evidence:**
   - Captures `.webm` (`audio/webm;codecs=opus`) from `MediaRecorder` (or synthesizes a deterministic 16 kHz PCM `.wav` clip during mic-free simulation) and hashes raw audio bytes with `crypto.subtle.digest('SHA-256', bytes)`.
3. **Offline-Ready Browser Persistence (`src/engine/storage.ts`):**
   - Serializes committed ledger records and audio clips into `IndexedDB` (`arthanir_voice_db`) with `localStorage` fallback so records, playable voice clips, and printable Gate Passes persist across browser reloads without any server dependency.
