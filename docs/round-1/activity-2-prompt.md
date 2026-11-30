# Round 1 · Activity 2 — Prototype Prompt Specification

> **Event:** Scaler × Wispr Flow — Build for Bharat  
> **Status:** Submitted & Passed Quality Check (17 Nov 2026)

---

## Submitted Entry

Build a working voice-first web prototype called "Arthanir Voice" for recording GST Dispatch Invoices and Goods Receipt Notes (GRNs) hands-free at Indian industrial gates, construction sites, and wholesale godowns.

**Your users and their languages:**  
Users are storekeepers, weighbridge operators, site engineers, and dispatch clerks at Indian SMEs and EPC sites whose hands are dusty or occupied holding challans and checking truck loads. They speak fast Indian English (Eastern, Northern, and Southern accents), Bengali, Hindi, and code-switched "Benglish" or "Hinglish", mixing regional grammar with English trade terms, Indian multipliers ("lakh", "crore", "pachish lakh", "hajar"), digit repetitions ("double two", "triple zero"), vehicle numbers ("WB 23 D 4412"), and 15-character GSTINs.

**The voice flow, step by step:**  
Implement a 4-state machine (Idle -> Listening -> Slot Prompting -> Review & Confirm) triggered by Spacebar or a large Push-to-Talk button:
1. Initiate & Speak: User taps Push-to-Talk (plays start chime) and speaks naturally, e.g., "Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412" or "Tata Steel theke 24.5 tonne TMT bar esheche, gross 32.7 tonne, tare 8.2 tonne, rate 52 thousand."
2. Parse & Normalize: Strip filler words, convert spoken Indian numbers ("two lakh fifteen thousand", "double nine") into exact numbers, phonetically match party and item names to master records, calculate net weight (gross minus tare) and line totals, auto-select intra-state CGST+SGST vs inter-state IGST by state code, and verify spoken 15-character GSTINs via Modulo-36 checksum.
3. Slot Prompting: Required slots for GST Invoice are [Party, Item, Quantity, Rate, HSN, Vehicle No]; for GRN [Supplier, Material, Gross/Tare or Net Weight, Rate, Vehicle/Challan No]. If any slot is missing, ask only for that field: "Got 50 bags OPC Cement for Riya Traders. What is the truck number?" User answers: "WB 23 D 4412."
4. Confirm & Commit: Enter Review & Confirm. User says "Approve" or "Thik ache" (or taps Confirm) to post, or says "Change quantity to 60 bags" to update one field without restarting.

**What the product says or shows back:**  
1. Spoken Readback & Earcons: Play distinct chimes for Listening, Missing Slot, Warning, and Saved. Speak concise confirmations under 15 words, e.g., "Ready: GST Invoice for Riya Traders, 50 bags cement, total 24,960 rupees with 28% GST. Say Approve."
2. Split-Screen Prototype Layout:
- Top Voice HUD: Shows active state, live mic waveform, raw transcript, normalized tokens, language selector (en-IN / bn-IN / Hinglish), and sample-utterance test chips for mic-free testing.
- Center Draft Workspace: Tabs for [GST Dispatch Invoice] and [Weighbridge GRN]. Voice-filled slots glow green, missing slots glow amber, invalid statutory fields glow red, with live INR breakdown (Taxable Value, CGST, SGST or IGST, Grand Total).
- Bottom Audit Ledger: Lists committed records with Invoice/GRN number, Party, Tax Split, Timestamp, playable recorded audio clip, and SHA-256 audio hash badge as statutory audit proof.

**Noise, accents, mixed languages and misheard input:**  
1. Gate Noise & Silence: Apply high-pass mic filtering and silence trimming. On low-confidence or noisy audio (truck horns, chatter), never guess; chime softly, preserve already-filled slots, and ask: "Too noisy at the gate, please repeat just the quantity and rate."
2. Accents & Cross-Script Matching: Use phonetic key matching (normalizing aspirated consonants, s/sh sibilants, and t/d variants) so accented or regional-script transcripts ("Riya Tredars", "Tata Stil") map to master records ("Riya Traders", "Tata Steel"). If two records score close, read and display numbered choices: "Say 1 for Riya Traders Kolkata, or 2 for Riya Enterprise Durgapur."
3. Mixed Languages & Indian Units: Parse English, Bengali, and Hinglish numerals ("pachish lakh", "24 dashomik 5", "double zero") into exact rupee-paise values, with an [English | Bengali] remarks toggle.
4. Misheard Input & Statutory Guardrails: Never auto-submit mutations. If a spoken GSTIN fails Modulo-36 check-digit math or tare weight exceeds gross weight, highlight only that slot in red and ask targeted repair: "GSTIN check digit mismatch at the end, please repeat the last three characters."

**Seeded master data:**  
Pre-seed seller state as West Bengal (code 19), 4 parties with valid GSTINs (Riya Traders WB-19, Shree Balaji Infra WB-19, Tata Steel JH-20, Kaveri Hardware OD-21), and 4 items (OPC 53 Cement HSN 2523 at 28% GST, TMT Fe550D Bar HSN 7214 at 18% GST, River Sand HSN 2505 at 5% GST, MS Binding Wire HSN 7217 at 18% GST).
