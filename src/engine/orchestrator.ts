import {
  SEEDED_ITEMS,
  SEEDED_PARTIES,
  SELLER_COMPANY,
  type MasterItem,
  type MasterParty,
} from '../data/masterData'
import {
  computeGstinCheckDigit,
  expandSpokenDigitRepetitions,
  formatSpokenInrSummary,
  normalizeVehicleNumber,
  parseBilingualIndianNumber,
  phoneticIndicKey,
  replaceIndicDigits,
  validateGstinWithChecksum,
} from './normalizer'

export type VoiceHudState = 'IDLE' | 'LISTENING' | 'SLOT_PROMPTING' | 'REVIEW_CONFIRM'
export type DocMode = 'INVOICE' | 'GRN'

export type PendingSlotKind =
  | 'PARTY_DISAMBIGUATION'
  | 'GSTIN_REPAIR'
  | 'WEIGHT_REPAIR'
  | 'VEHICLE_REPAIR'
  | 'PARTY'
  | 'ITEM'
  | 'QUANTITY'
  | 'WEIGHT'
  | 'RATE'
  | 'VEHICLE'
  | null

export interface NormalizedTokenBadge {
  label: string
  value: string
  status: 'ok' | 'warn' | 'error'
}

export interface TransactionDraft {
  mode: DocMode
  partyId: string | null
  partyName: string
  partyNameBn: string
  partyCity: string
  partyStateCode: string
  partyStateName: string
  gstin: string
  gstinValid: boolean | null
  gstinError: string | null
  itemId: string | null
  itemName: string
  itemNameBn: string
  hsn: string
  gstRate: 5 | 12 | 18 | 28
  unit: string
  quantity: number | null
  grossWeight: number | null
  tareWeight: number | null
  netWeight: number | null
  weightError: string | null
  rate: number | null
  vehicleNo: string
  vehicleValid: boolean | null
  vehicleError: string | null
  challanNo: string
  remarksEn: string
  remarksBn: string
  remarksLang: 'EN' | 'BN'
  filledSlots: string[]
  ambiguousParties: MasterParty[]
  pendingSlot: PendingSlotKind
}

export interface GstTaxBreakdown {
  effectiveQty: number
  isIntraState: boolean
  taxableValue: number
  cgstRate: number
  cgstAmount: number
  sgstRate: number
  sgstAmount: number
  igstRate: number
  igstAmount: number
  grandTotal: number
}

export interface LedgerEntry {
  id: string
  docNumber: string
  mode: DocMode
  partyName: string
  partyCity: string
  gstin: string
  itemName: string
  hsn: string
  qtyLabel: string
  rate: number
  taxSplitLabel: string
  taxableValue: number
  totalTax: number
  grandTotal: number
  vehicleNo: string
  remarks: string
  rawTranscript: string
  timestampIso: string
  timestampDisplay: string
  audioUrl: string
  audioDurationSec: number
  sha256Hash: string
}

export interface TurnOutcome {
  nextState: VoiceHudState
  draft: TransactionDraft
  spokenResponse: string
  earcon: 'start' | 'prompt' | 'warning' | 'success'
  tokens: NormalizedTokenBadge[]
  shouldCommit: boolean
  wasReset: boolean
}

export function createEmptyDraft(mode: DocMode = 'INVOICE'): TransactionDraft {
  return {
    mode,
    partyId: null,
    partyName: '',
    partyNameBn: '',
    partyCity: '',
    partyStateCode: SELLER_COMPANY.stateCode,
    partyStateName: SELLER_COMPANY.stateName,
    gstin: '',
    gstinValid: null,
    gstinError: null,
    itemId: null,
    itemName: '',
    itemNameBn: '',
    hsn: '',
    gstRate: 18,
    unit: mode === 'GRN' ? 'tonne' : 'bags',
    quantity: null,
    grossWeight: null,
    tareWeight: null,
    netWeight: null,
    weightError: null,
    rate: null,
    vehicleNo: '',
    vehicleValid: null,
    vehicleError: null,
    challanNo: '',
    remarksEn: '',
    remarksBn: '',
    remarksLang: 'EN',
    filledSlots: [],
    ambiguousParties: [],
    pendingSlot: null,
  }
}

export function computeGstBreakdown(draft: TransactionDraft): GstTaxBreakdown {
  const effectiveQty =
    draft.mode === 'GRN'
      ? Math.max(0, draft.netWeight ?? draft.quantity ?? 0)
      : Math.max(0, draft.quantity ?? 0)
  const unitRate = Math.max(0, draft.rate ?? 0)
  const taxablePaise = Math.round(effectiveQty * unitRate * 100)
  const isIntraState = (draft.partyStateCode || SELLER_COMPANY.stateCode) === SELLER_COMPANY.stateCode

  let cgstPaise = 0
  let sgstPaise = 0
  let igstPaise = 0

  if (isIntraState) {
    cgstPaise = Math.round((taxablePaise * draft.gstRate) / 200)
    sgstPaise = Math.round((taxablePaise * draft.gstRate) / 200)
  } else {
    igstPaise = Math.round((taxablePaise * draft.gstRate) / 100)
  }

  const grandTotalPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise

  return {
    effectiveQty,
    isIntraState,
    taxableValue: taxablePaise / 100,
    cgstRate: isIntraState ? draft.gstRate / 2 : 0,
    cgstAmount: cgstPaise / 100,
    sgstRate: isIntraState ? draft.gstRate / 2 : 0,
    sgstAmount: sgstPaise / 100,
    igstRate: isIntraState ? 0 : draft.gstRate,
    igstAmount: igstPaise / 100,
    grandTotal: grandTotalPaise / 100,
  }
}

function markSlotFilled(draft: TransactionDraft, slot: string) {
  if (!draft.filledSlots.includes(slot)) {
    draft.filledSlots.push(slot)
  }
}

function applyPartyToDraft(draft: TransactionDraft, party: MasterParty, preserveCustomGstin = false) {
  draft.partyId = party.id
  draft.partyName = party.name
  draft.partyNameBn = party.nameBn
  draft.partyCity = party.city
  draft.partyStateCode = party.stateCode
  draft.partyStateName = party.stateName
  draft.ambiguousParties = []
  markSlotFilled(draft, 'party')

  if (!preserveCustomGstin) {
    draft.gstin = party.gstin
    draft.gstinValid = true
    draft.gstinError = null
    markSlotFilled(draft, 'gstin')
  }
}

function applyItemToDraft(draft: TransactionDraft, item: MasterItem) {
  draft.itemId = item.id
  draft.itemName = item.name
  draft.itemNameBn = item.nameBn
  draft.hsn = item.hsn
  draft.gstRate = item.gstRate
  draft.unit = item.unit
  markSlotFilled(draft, 'item')
  markSlotFilled(draft, 'hsn')
}

function detectPartyInUtterance(utterance: string): {
  exact: MasterParty | null
  ambiguous: MasterParty[]
} {
  const lower = utterance.toLowerCase()
  const utterKey = phoneticIndicKey(utterance)

  // Check full specific aliases first
  const matchedSpecific: MasterParty[] = []
  for (const party of SEEDED_PARTIES) {
    const cityKey = phoneticIndicKey(party.city)
    const nameKey = phoneticIndicKey(party.name)
    if (
      utterKey.includes(nameKey) ||
      (cityKey && utterKey.includes(cityKey) && utterKey.includes(nameKey.slice(0, 4))) ||
      party.aliases.some((a) => utterKey.includes(phoneticIndicKey(a)))
    ) {
      matchedSpecific.push(party)
    }
  }

  if (matchedSpecific.length === 1) {
    return { exact: matchedSpecific[0]!, ambiguous: [] }
  }
  if (matchedSpecific.length > 1) {
    return { exact: null, ambiguous: matchedSpecific.slice(0, 2) }
  }

  // Check partial first-word ambiguity (e.g. "Riya" without Traders/Enterprise/Kolkata/Durgapur)
  if (/\briya\b|রিয়া|रिया/i.test(lower) || utterKey.includes('riya')) {
    const riyaMatches = SEEDED_PARTIES.filter((p) => p.name.toLowerCase().startsWith('riya'))
    if (riyaMatches.length >= 2) {
      return { exact: null, ambiguous: riyaMatches.slice(0, 2) }
    }
  }

  return { exact: null, ambiguous: [] }
}

function detectItemInUtterance(utterance: string): MasterItem | null {
  const utterKey = phoneticIndicKey(utterance)
  let best: { item: MasterItem; len: number } | null = null

  for (const item of SEEDED_ITEMS) {
    for (const alias of [item.name, ...item.aliases]) {
      const key = phoneticIndicKey(alias)
      if (key && utterKey.includes(key)) {
        if (!best || key.length > best.len) {
          best = { item, len: key.length }
        }
      }
    }
  }

  return best?.item ?? null
}

function extractExplicitGstinCandidate(utterance: string): string | null {
  const expanded = expandSpokenDigitRepetitions(replaceIndicDigits(utterance))
  // Look for explicit "gstin ..." or a 15-char alphanumeric token starting with 2 digits
  const gstKeywordMatch = /\bgst(?:in)?\s*[:\-]?\s*([a-zA-Z0-9\s-]{12,26})/i.exec(expanded)
  if (gstKeywordMatch?.[1]) {
    const compact = gstKeywordMatch[1].replace(/[\s-]/g, '').toUpperCase().slice(0, 15)
    if (compact.length >= 13 && /^\d{2}[A-Z]{4,5}/.test(compact)) {
      return compact
    }
  }

  const directToken = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z][A-Z0-9]{2})\b/i.exec(
    expanded.replace(/-/g, ''),
  )
  return directToken?.[1]?.toUpperCase() ?? null
}

function extractVehicleCandidate(utterance: string): string | null {
  const expanded = expandSpokenDigitRepetitions(replaceIndicDigits(utterance))
  // Match RTO patterns like WB 23 D 4412, JH 05 AN 9081, OD 02 AB 5501
  const rtoRegex = /\b([A-Z]{2})[\s-]*(\d{1,2})[\s-]*([A-Z]{1,3})[\s-]*(\d{4})\b/gi
  let match: RegExpExecArray | null
  while ((match = rtoRegex.exec(expanded)) !== null) {
    const st = match[1]!.toUpperCase()
    // Avoid matching random words unless valid 2-letter RTO state prefix
    if (
      [
        'WB', 'JH', 'OD', 'OR', 'MH', 'DL', 'UP', 'BR', 'AS', 'KA',
        'TN', 'AP', 'TG', 'TS', 'GJ', 'RJ', 'MP', 'CG', 'HR', 'PB',
      ].includes(st)
    ) {
      return `${st}${match[2]}${match[3]!.toUpperCase()}${match[4]}`
    }
  }
  return null
}

function extractLabeledNumber(utterance: string, keywordRegex: RegExp): number | null {
  const clean = replaceIndicDigits(utterance)
  const m = keywordRegex.exec(clean)
  if (!m?.[1]) return null
  return parseBilingualIndianNumber(m[1])
}

function evaluateNextPendingSlot(draft: TransactionDraft): {
  slot: PendingSlotKind
  prompt: string
  isError: boolean
} {
  if (draft.ambiguousParties.length >= 2) {
    const [p1, p2] = draft.ambiguousParties
    return {
      slot: 'PARTY_DISAMBIGUATION',
      prompt: `Say 1 for ${p1!.name} ${p1!.city}, or 2 for ${p2!.name} ${p2!.city}.`,
      isError: false,
    }
  }

  if (draft.gstinValid === false) {
    const tail = draft.gstin.slice(-3)
    return {
      slot: 'GSTIN_REPAIR',
      prompt: `GSTIN check digit mismatch near ${tail}, please repeat the last three characters.`,
      isError: true,
    }
  }

  if (draft.weightError) {
    return {
      slot: 'WEIGHT_REPAIR',
      prompt: `${draft.weightError}. Please repeat the correct tare weight.`,
      isError: true,
    }
  }

  if (draft.vehicleValid === false) {
    return {
      slot: 'VEHICLE_REPAIR',
      prompt: 'Vehicle number format looks incomplete. Please repeat the truck RTO number.',
      isError: true,
    }
  }

  if (!draft.partyName) {
    return {
      slot: 'PARTY',
      prompt:
        draft.mode === 'GRN'
          ? 'Which supplier delivered this load?'
          : 'Which customer party is this GST invoice for?',
      isError: false,
    }
  }

  if (!draft.itemName) {
    return {
      slot: 'ITEM',
      prompt: `Got ${draft.partyName}. Which material or item is being recorded?`,
      isError: false,
    }
  }

  if (draft.mode === 'GRN') {
    if (draft.netWeight === null || draft.netWeight <= 0) {
      return {
        slot: 'WEIGHT',
        prompt: `Got ${draft.itemName} from ${draft.partyName}. What is the net weight or gross and tare weight in ${draft.unit}?`,
        isError: false,
      }
    }
  } else if (draft.quantity === null || draft.quantity <= 0) {
    return {
      slot: 'QUANTITY',
      prompt: `Got ${draft.itemName} for ${draft.partyName}. How many ${draft.unit}?`,
      isError: false,
    }
  }

  if (draft.rate === null || draft.rate <= 0) {
    const qtyVal = draft.mode === 'GRN' ? draft.netWeight : draft.quantity
    return {
      slot: 'RATE',
      prompt: `Got ${qtyVal} ${draft.unit} ${draft.itemName}. What is the unit rate in rupees?`,
      isError: false,
    }
  }

  if (!draft.vehicleNo) {
    const qtyVal = draft.mode === 'GRN' ? draft.netWeight : draft.quantity
    return {
      slot: 'VEHICLE',
      prompt: `Got ${qtyVal} ${draft.unit} ${draft.itemName} for ${draft.partyName}. What is the truck number?`,
      isError: false,
    }
  }

  return { slot: null, prompt: '', isError: false }
}

export function buildReviewReadback(draft: TransactionDraft): string {
  const tax = computeGstBreakdown(draft)
  const docLabel = draft.mode === 'GRN' ? 'Weighbridge GRN' : 'GST Invoice'
  const taxTag = tax.isIntraState ? `${draft.gstRate}% CGST-SGST` : `${draft.gstRate}% IGST`
  return `Ready: ${docLabel} for ${draft.partyName}, ${tax.effectiveQty} ${draft.unit} ${draft.itemName}, total ${formatSpokenInrSummary(tax.grandTotal)} with ${taxTag}. Say Approve.`
}

export function processVoiceTurn(
  currentState: VoiceHudState,
  currentDraft: TransactionDraft,
  rawUtterance: string,
  options?: { simulateNoise?: boolean; utteranceBn?: string },
): TurnOutcome {
  const draft: TransactionDraft = {
    ...currentDraft,
    filledSlots: [...currentDraft.filledSlots],
    ambiguousParties: [...currentDraft.ambiguousParties],
  }
  const tokens: NormalizedTokenBadge[] = []
  const trimmed = rawUtterance.trim()

  // 1. Handle Gate Noise / Empty / Clipped Audio without losing already-filled slots
  if (options?.simulateNoise || !trimmed || trimmed.length < 1) {
    const missingHint =
      draft.rate === null && (draft.quantity === null && draft.netWeight === null)
        ? 'quantity and rate'
        : draft.vehicleNo === ''
          ? 'truck number'
          : 'last spoken detail'
    tokens.push({ label: '80Hz HPF + VAD', value: '90dB Gate Noise Rejected', status: 'warn' })
    const nextState: VoiceHudState =
      draft.filledSlots.length > 0 ? 'SLOT_PROMPTING' : currentState === 'LISTENING' ? 'IDLE' : currentState
    return {
      nextState,
      draft,
      spokenResponse: `Too noisy at the gate, please repeat just the ${missingHint}.`,
      earcon: 'warning',
      tokens,
      shouldCommit: false,
      wasReset: false,
    }
  }

  const lower = replaceIndicDigits(trimmed).toLowerCase()

  // 2. Global Reset / Cancel command
  if (/^(cancel|reset|clear|start over|বাতিল)$/i.test(lower)) {
    const fresh = createEmptyDraft(draft.mode)
    return {
      nextState: 'IDLE',
      draft: fresh,
      spokenResponse: 'Draft cleared. Tap Push-to-Talk for the next truck.',
      earcon: 'prompt',
      tokens: [{ label: 'Intent', value: 'RESET_DRAFT', status: 'ok' }],
      shouldCommit: false,
      wasReset: true,
    }
  }

  // 3. Approval command when in REVIEW_CONFIRM
  if (
    currentState === 'REVIEW_CONFIRM' &&
    /\b(approve|confirm|post|submit|save|thik ache|haan|yes)\b|ঠিক আছে|হ্যাঁ|পোস্ট/i.test(trimmed) &&
    !/\b(change|update|modify|edit|rate|quantity|bags|tonne|truck)\b/i.test(lower)
  ) {
    tokens.push({ label: 'Action', value: 'COMMIT_STATUTORY_RECORD', status: 'ok' })
    return {
      nextState: 'IDLE',
      draft,
      spokenResponse: `${draft.mode === 'GRN' ? 'GRN' : 'GST Invoice'} posted with SHA-256 voice audit hash.`,
      earcon: 'success',
      tokens,
      shouldCommit: true,
      wasReset: false,
    }
  }

  // 4. Handle targeted Party Disambiguation ("1" vs "2")
  if (draft.pendingSlot === 'PARTY_DISAMBIGUATION' && draft.ambiguousParties.length >= 2) {
    const [p1, p2] = draft.ambiguousParties
    let chosen: MasterParty | null = null
    if (/^(1|one|first|এক|প্রথম)\b/i.test(lower) || lower.includes(p1!.city.toLowerCase()) || lower.includes('traders')) {
      chosen = p1!
    } else if (
      /^(2|two|second|দুই|দ্বিতীয়)\b/i.test(lower) ||
      lower.includes(p2!.city.toLowerCase()) ||
      lower.includes('enterprise')
    ) {
      chosen = p2!
    }
    if (chosen) {
      applyPartyToDraft(draft, chosen)
      tokens.push({ label: 'Disambiguated', value: `${chosen.name} (${chosen.city})`, status: 'ok' })
      const nextCheck = evaluateNextPendingSlot(draft)
      draft.pendingSlot = nextCheck.slot
      if (nextCheck.slot === null) {
        return {
          nextState: 'REVIEW_CONFIRM',
          draft,
          spokenResponse: buildReviewReadback(draft),
          earcon: 'prompt',
          tokens,
          shouldCommit: false,
          wasReset: false,
        }
      }
      return {
        nextState: 'SLOT_PROMPTING',
        draft,
        spokenResponse: nextCheck.prompt,
        earcon: nextCheck.isError ? 'warning' : 'prompt',
        tokens,
        shouldCommit: false,
        wasReset: false,
      }
    }
  }

  // 5. Handle targeted GSTIN last-3-character repair
  if (draft.pendingSlot === 'GSTIN_REPAIR' && draft.gstin.length >= 12) {
    const compact = expandSpokenDigitRepetitions(replaceIndicDigits(trimmed))
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
    let candidateGstin = compact
    if (compact.length === 3) {
      candidateGstin = draft.gstin.slice(0, 12) + compact
    } else if (compact.length === 1) {
      candidateGstin = draft.gstin.slice(0, 14) + compact
    } else if (compact.includes('CORRECT') || compact.includes('AUTOFIX') || compact.includes('FIX')) {
      const prefix14 = draft.gstin.slice(0, 14)
      candidateGstin = `${prefix14}${computeGstinCheckDigit(prefix14)}`
    }
    if (candidateGstin.length === 15) {
      const check = validateGstinWithChecksum(candidateGstin)
      draft.gstin = check.normalized
      draft.gstinValid = check.valid
      draft.gstinError = check.reason ?? null
      if (check.valid) {
        if (check.stateCode) draft.partyStateCode = check.stateCode
        if (check.stateName) draft.partyStateName = check.stateName
        markSlotFilled(draft, 'gstin')
        tokens.push({ label: 'GSTIN Mod-36', value: `${check.normalized} ✓`, status: 'ok' })
      } else {
        tokens.push({ label: 'GSTIN Mod-36', value: check.reason ?? 'Invalid', status: 'error' })
      }
      const nextCheck = evaluateNextPendingSlot(draft)
      draft.pendingSlot = nextCheck.slot
      return {
        nextState: nextCheck.slot === null ? 'REVIEW_CONFIRM' : 'SLOT_PROMPTING',
        draft,
        spokenResponse: nextCheck.slot === null ? buildReviewReadback(draft) : nextCheck.prompt,
        earcon: nextCheck.isError ? 'warning' : 'prompt',
        tokens,
        shouldCommit: false,
        wasReset: false,
      }
    }
  }

  // 6. Auto-detect Document Mode switch if starting fresh or explicitly named
  if (/\b(grn|weighbridge|gross|tare|esheche|received)\b|এসেছে|জিআরএন/i.test(trimmed)) {
    draft.mode = 'GRN'
    tokens.push({ label: 'Doc Mode', value: 'Weighbridge GRN', status: 'ok' })
  } else if (/\b(invoice|gst bill|dispatch bill)\b|ইনভয়েস|বিল/i.test(trimmed)) {
    draft.mode = 'INVOICE'
    tokens.push({ label: 'Doc Mode', value: 'GST Dispatch Invoice', status: 'ok' })
  }

  // 7. Extract explicit GSTIN if spoken
  const explicitGstin = extractExplicitGstinCandidate(trimmed)
  if (explicitGstin) {
    const check = validateGstinWithChecksum(explicitGstin)
    draft.gstin = check.normalized
    draft.gstinValid = check.valid
    draft.gstinError = check.reason ?? null
    if (check.valid) {
      if (check.stateCode) draft.partyStateCode = check.stateCode
      if (check.stateName) draft.partyStateName = check.stateName
      markSlotFilled(draft, 'gstin')
      tokens.push({ label: 'GSTIN Mod-36', value: `${check.normalized} ✓`, status: 'ok' })
    } else {
      tokens.push({ label: 'GSTIN Mod-36', value: `Invalid Check Digit (${check.normalized})`, status: 'error' })
    }
  }

  // 8. Phonetic Party Matching (+ Ambiguity Check)
  const partyMatch = detectPartyInUtterance(trimmed)
  if (partyMatch.exact) {
    applyPartyToDraft(draft, partyMatch.exact, Boolean(explicitGstin))
    tokens.push({
      label: 'Party Match',
      value: `${partyMatch.exact.name} (${partyMatch.exact.stateCode}-${partyMatch.exact.city})`,
      status: 'ok',
    })
  } else if (partyMatch.ambiguous.length >= 2 && !draft.partyId) {
    draft.ambiguousParties = partyMatch.ambiguous
    tokens.push({
      label: 'Ambiguous Party',
      value: `${partyMatch.ambiguous[0]!.city} vs ${partyMatch.ambiguous[1]!.city}`,
      status: 'warn',
    })
  }

  // 9. Phonetic Item Matching
  const matchedItem = detectItemInUtterance(trimmed)
  if (matchedItem) {
    applyItemToDraft(draft, matchedItem)
    tokens.push({
      label: 'Item + HSN',
      value: `${matchedItem.name} (HSN ${matchedItem.hsn} @ ${matchedItem.gstRate}%)`,
      status: 'ok',
    })
  }

  // 10. Extract Gross / Tare / Net Weights & Quantity
  const grossVal = extractLabeledNumber(
    trimmed,
    /(?:gross|গ্রস)\s*(?:weight)?\s*([a-zA-Z0-9\u0980-\u09ff.\s-]+?)(?=\s*(?:tonne|ton|mt|kg|টন|কেজি|,|tare|টেয়ার|$))/i,
  )
  const tareVal = extractLabeledNumber(
    trimmed,
    /(?:tare|টেয়ার)\s*(?:weight)?\s*([a-zA-Z0-9\u0980-\u09ff.\s-]+?)(?=\s*(?:tonne|ton|mt|kg|টন|কেজি|,|rate|দর|truck|$))/i,
  )

  if (grossVal !== null) {
    draft.grossWeight = grossVal
    markSlotFilled(draft, 'grossWeight')
  }
  if (tareVal !== null) {
    draft.tareWeight = tareVal
    markSlotFilled(draft, 'tareWeight')
  }
  if (draft.pendingSlot === 'WEIGHT_REPAIR' && tareVal === null && grossVal === null) {
    const standalone = parseBilingualIndianNumber(trimmed)
    if (standalone !== null && standalone > 0) {
      draft.tareWeight = standalone
      markSlotFilled(draft, 'tareWeight')
    }
  }

  if (draft.grossWeight !== null && draft.tareWeight !== null) {
    if (draft.tareWeight >= draft.grossWeight) {
      draft.netWeight = null
      draft.weightError = `Tare weight ${draft.tareWeight} ${draft.unit} exceeds gross weight ${draft.grossWeight} ${draft.unit}`
      tokens.push({ label: 'Weighbridge Guardrail', value: 'Tare >= Gross Blocked', status: 'error' })
    } else {
      draft.netWeight = Math.round((draft.grossWeight - draft.tareWeight) * 1000) / 1000
      draft.quantity = draft.netWeight
      draft.weightError = null
      markSlotFilled(draft, 'netWeight')
      markSlotFilled(draft, 'quantity')
      tokens.push({ label: 'Net Weight', value: `${draft.netWeight} ${draft.unit}`, status: 'ok' })
    }
  }

  // Quantity before unit ("50 bags", "চব্বিশ দশমিক পাঁচ টন", "200 kg", "Change quantity to 60 bags")
  const qtyUnitMatch =
    /(?:quantity\s*(?:to)?\s*)?([a-zA-Z0-9\u0980-\u09ff.\s-]+?)\s*(bags?|বস্তা|tonnes?|tons?|mt|টন|kgs?|kilograms?|কেজি)\b/i.exec(
      replaceIndicDigits(trimmed)
        .replace(/gross\s+[0-9.]+\s*(?:tonne|ton|mt)/gi, '')
        .replace(/tare\s+[0-9.]+\s*(?:tonne|ton|mt)/gi, ''),
    )

  if (qtyUnitMatch?.[1]) {
    // Take trailing numeric phrase tokens right before the unit
    const tailWords = qtyUnitMatch[1].trim().split(/[,]|(?:\bfor\b|\bfrom\b|\btheke\b|থেকে)/i).pop() ?? qtyUnitMatch[1]
    const parsedQty = parseBilingualIndianNumber(tailWords.trim())
    if (parsedQty !== null && parsedQty > 0) {
      if (draft.mode === 'GRN') {
        if (draft.grossWeight === null && draft.tareWeight === null) {
          draft.netWeight = parsedQty
          draft.quantity = parsedQty
          draft.weightError = null
          markSlotFilled(draft, 'netWeight')
          markSlotFilled(draft, 'quantity')
          tokens.push({ label: 'Net Weight', value: `${parsedQty} ${draft.unit}`, status: 'ok' })
        }
      } else {
        draft.quantity = parsedQty
        markSlotFilled(draft, 'quantity')
        tokens.push({ label: 'Quantity', value: `${parsedQty} ${draft.unit}`, status: 'ok' })
      }
    }
  } else if ((draft.pendingSlot === 'QUANTITY' || draft.pendingSlot === 'WEIGHT') && !matchedItem) {
    const directQty = parseBilingualIndianNumber(trimmed)
    if (directQty !== null && directQty > 0) {
      if (draft.mode === 'GRN') {
        draft.netWeight = directQty
        draft.quantity = directQty
        markSlotFilled(draft, 'netWeight')
      } else {
        draft.quantity = directQty
        markSlotFilled(draft, 'quantity')
      }
      tokens.push({ label: 'Quantity', value: `${directQty} ${draft.unit}`, status: 'ok' })
    }
  }

  // 11. Extract Unit Rate ("at 390 rupees", "rate 52 thousand", "দর বাহান্ন হাজার টাকা")
  const rateMatch =
    /(?:\bat\b|\brate\b|@|দর|রেট)\s*([a-zA-Z0-9\u0980-\u09ff,\s]+?)(?=\s*(?:rupees|rupee|rs|taka|টাকা|per|truck|গাড়ি|ট্রাক|gstin|,|$))/i.exec(
      replaceIndicDigits(trimmed),
    )
  if (rateMatch?.[1]) {
    const parsedRate = parseBilingualIndianNumber(rateMatch[1])
    if (parsedRate !== null && parsedRate > 0) {
      draft.rate = parsedRate
      markSlotFilled(draft, 'rate')
      tokens.push({ label: 'Unit Rate', value: `₹${parsedRate.toLocaleString('en-IN')}`, status: 'ok' })
    }
  } else if (draft.pendingSlot === 'RATE') {
    const directRate = parseBilingualIndianNumber(trimmed)
    if (directRate !== null && directRate > 0) {
      draft.rate = directRate
      markSlotFilled(draft, 'rate')
      tokens.push({ label: 'Unit Rate', value: `₹${directRate.toLocaleString('en-IN')}`, status: 'ok' })
    }
  }

  // 12. Extract Vehicle Number
  const vehicleCand = extractVehicleCandidate(trimmed)
  if (vehicleCand) {
    const veh = normalizeVehicleNumber(vehicleCand)
    draft.vehicleNo = veh.formatted
    draft.vehicleValid = veh.valid
    draft.vehicleError = veh.error ?? null
    if (veh.valid) {
      draft.challanNo = `CHL-${veh.formatted.slice(-4)}`
      markSlotFilled(draft, 'vehicle')
      tokens.push({ label: 'Vehicle RTO', value: veh.formatted, status: 'ok' })
    }
  } else if (draft.pendingSlot === 'VEHICLE' || draft.pendingSlot === 'VEHICLE_REPAIR') {
    const veh = normalizeVehicleNumber(trimmed)
    if (veh.valid) {
      draft.vehicleNo = veh.formatted
      draft.vehicleValid = true
      draft.vehicleError = null
      draft.challanNo = `CHL-${veh.formatted.slice(-4)}`
      markSlotFilled(draft, 'vehicle')
      tokens.push({ label: 'Vehicle RTO', value: veh.formatted, status: 'ok' })
    } else if (trimmed.length >= 4) {
      draft.vehicleNo = veh.formatted
      draft.vehicleValid = false
      draft.vehicleError = veh.error ?? 'Invalid RTO vehicle number'
      tokens.push({ label: 'Vehicle RTO', value: 'Invalid Format', status: 'error' })
    }
  }

  // 13. Preserve Bilingual Narration / Remarks
  if (options?.utteranceBn || /[\u0980-\u09ff]/.test(trimmed)) {
    draft.remarksBn = options?.utteranceBn ?? trimmed
  } else if (!draft.remarksBn && draft.partyNameBn && draft.itemNameBn) {
    const q = draft.mode === 'GRN' ? draft.netWeight : draft.quantity
    draft.remarksBn = `${draft.partyNameBn} — ${q ?? ''} ${draft.itemNameBn} গেট এন্ট্রি যাচাইকৃত`
  }
  if (draft.partyName && draft.itemName) {
    const q = draft.mode === 'GRN' ? draft.netWeight : draft.quantity
    draft.remarksEn = `Gate voice entry verified: ${q ?? '?'} ${draft.unit} ${draft.itemName} (${draft.partyName})${draft.vehicleNo ? ` via ${draft.vehicleNo}` : ''}`
  }

  // 14. Evaluate next state
  const nextCheck = evaluateNextPendingSlot(draft)
  draft.pendingSlot = nextCheck.slot

  if (nextCheck.slot === null) {
    return {
      nextState: 'REVIEW_CONFIRM',
      draft,
      spokenResponse: buildReviewReadback(draft),
      earcon: 'prompt',
      tokens,
      shouldCommit: false,
      wasReset: false,
    }
  }

  return {
    nextState: 'SLOT_PROMPTING',
    draft,
    spokenResponse: nextCheck.prompt,
    earcon: nextCheck.isError ? 'warning' : 'prompt',
    tokens,
    shouldCommit: false,
    wasReset: false,
  }
}
