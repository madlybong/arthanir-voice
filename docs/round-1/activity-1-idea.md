# Round 1 · Activity 1 — Idea Specification

> **Event:** Scaler × Wispr Flow — Build for Bharat ("One idea. A voice-first India.")  
> **Status:** Submitted & Passed Quality Check (17 Nov 2026)

---

## Submitted Entry

**The problem:**  
Across Indian manufacturing units, construction sites, and wholesale godowns, recording incoming material receipts (GRNs), site measurements, and GST dispatch invoices requires entering 15-character GSTINs, HSN codes, vehicle numbers, and Indian-unit amounts (lakhs, crores, tonnes, bags) into rigid English-only ERP forms. In fast-moving physical environments, workers abandon software at the point of transaction and scribble entries into paper registers instead. Re-typing these hours or days later causes GST e-Way Bill delays, truck detention charges, stock mismatches, and costly MSME 45-day payment compliance errors.

**Who has it, where and how often:**  
Storekeepers, weighbridge operators, site engineers, and dispatch clerks at Indian SMEs, EPC contractors, and trading enterprises face this at noisy factory gates, dusty loading bays, and busy godown counters 20 to 60 times every workday whenever a truck arrives, material is issued, or a GST bill must be cut before dispatch.

**The voice-first product:**  
Arthanir Voice is an offline-capable, bilingual voice-first transaction system for Indian enterprises.
1. The operator taps push-to-talk and speaks naturally in Indian English, Bengali, or code-switched speech—for example: "Create GST invoice for Riya Traders Kolkata, 50 bags cement at 390 rupees, truck WB-23-D-4412" or "Tata Steel theke 24.5 tonne TMT bar esheche, rate 52 thousand per tonne."
2. On-device noise-conditioned speech recognition transcribes shopfloor audio in about one second, normalizes spoken Indian numbers ("two lakh fifteen thousand", "pachish lakh", "double two"), phonetically matches regional pronunciation of party and item names against master records, auto-derives CGST/SGST or IGST, and validates the 15-digit GSTIN Modulo-36 checksum locally.
3. If a mandatory statutory detail such as HSN code or vehicle number is missing, Arthanir asks a short spoken follow-up question to fill that exact slot.
4. It reads back a bilingual confirmation card; once approved by voice or a single tap, it posts the GST-compliant invoice or GRN and attaches the compressed voice clip with a SHA-256 hash as tamper-evident statutory audit proof.

**Why voice comes first:**  
At a loading bay, weighbridge, or site store, workers have dusty hands holding paper challans, no desk for a keyboard, and high friction typing complex statutory codes in English—yet they already speak every transaction detail aloud in 8 seconds in their own language. Speaking at the moment of physical handover is the only way operational data enters the ledger live without paper intermediaries, while the voice recording itself becomes verifiable audit evidence.
