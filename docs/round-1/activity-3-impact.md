# Round 1 · Activity 3 — Impact Specification

> **Event:** Scaler × Wispr Flow — Build for Bharat  
> **Status:** Submitted & Completed Round 1 (25 Nov 2026)

---

## Submitted Entry

**Who benefits, and roughly how many:**  
Primary beneficiaries are frontline storekeepers, weighbridge operators, site engineers, and dispatch clerks across Indian manufacturing units, EPC construction sites, and wholesale godowns, alongside the SME owners and back-office accountants who reconcile their books. Out of India's 1.4+ crore GST-registered businesses, roughly 30 lakh industrial SMEs, contractors, and wholesale distributors operate physical goods gates and stockyards, employing an estimated 60 to 80 lakh frontline operators who handle 20 to 60 material movements every workday in regional or code-switched speech.

**What changes compared with today:**  
Today, workers with dusty, occupied hands scribble truck numbers, gross and tare weights, and quantities into kaccha paper registers while trucks idle at the gate. Hours later, an accountant deciphers handwriting and re-types entries into English-only ERP screens, causing 15 to 30 minute dispatch delays, transposed GSTIN or HSN errors, stock drift, and missed MSME 45-day supplier payment compliance windows.
With Arthanir Voice, the operator speaks an 8-second command in Indian English, Bengali, or Hinglish right at physical handover. Within 20 seconds, including offline transcription, spoken lakh and crore normalization, Modulo-36 GSTIN verification, and readback approval, a compliant GST invoice or GRN posts live to the ledger with a SHA-256-hashed voice clip attached as audit proof. Paper slips and night-time double entry disappear.

**How you'd know it worked:**  
Across a 60-day pilot in 25 factories, construction sites, and godowns, we would track four measurable signals with clear targets:
1. Live gate capture rate >= 85%: At least 85% of daily GRNs and GST dispatch bills are posted by voice within 60 seconds of physical handover rather than batched at night.
2. Turnaround time cut by >= 70%: Median time from physical check to verified ledger entry drops from 15 minutes (paper slip plus office re-typing) to under 25 seconds, saving 2+ hours of evening clerical typing per site daily.
3. Statutory error rate < 1%: Over 99% first-pass accuracy on GSTINs, HSN codes, and weights, measured by an 80%+ drop in e-Way Bill rejections, credit-note reversals, and 3-way PO-GRN-Invoice mismatches.
4. Week-8 habit retention >= 75%: Operators continue choosing Push-to-Talk over paper registers after two months without supervisor enforcement.

**The main risk:**  
The biggest limit is acoustic and social friction at real Indian gates. In 85 to 95 dB environments (idling diesel trucks, pressure horns, overlapping chatter) or when unindexed local supplier nicknames are spoken, recognition errors rise; if an operator must repeat an entry more than twice while drivers wait, they will immediately revert to paper. Secondarily, at crowded wholesale counters, clerks may hesitate to speak confidential party unit rates aloud within earshot of competing brokers or transporters.
