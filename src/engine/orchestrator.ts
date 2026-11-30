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
  replaceSpokenSingleDigits,
  VALID_GST_STATE_CODES,
  validateGstinWithChecksum,
} from './normalizer'

export type VoiceHudState = 'IDLE' | 'LISTENING' | 'SLOT_PROMPTING' | 'REVIEW_CONFIRM'
export type DocMode = 'INVOICE' | 'GRN'

export type PendingSlotKind =
  | 'PARTY_DISAMBIGUATION'
  | 'GSTIN'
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

const CITY_STATE_LOOKUP: Array<{ pattern: RegExp; city: string; stateCode: string }> = [
  { pattern: /\b(delhi|new delhi|दिल्ली)\b/i, city: 'Delhi', stateCode: '07' },
  { pattern: /\b(mumbai|pune|nagpur|nashik|thane|maharashtra)\b/i, city: 'Mumbai', stateCode: '27' },
  { pattern: /\b(bengaluru|bangalore|mysuru|mysore|karnataka)\b/i, city: 'Bengaluru', stateCode: '29' },
  { pattern: /\b(chennai|coimbatore|madurai|tamil nadu|tamilnadu)\b/i, city: 'Chennai', stateCode: '33' },
  { pattern: /\b(hyderabad|warangal|telangana)\b/i, city: 'Hyderabad', stateCode: '36' },
  { pattern: /\b(ahmedabad|surat|vadodara|rajkot|gujarat)\b/i, city: 'Ahmedabad', stateCode: '24' },
  { pattern: /\b(jaipur|udaipur|jodhpur|kota|rajasthan)\b/i, city: 'Jaipur', stateCode: '08' },
  { pattern: /\b(noida|lucknow|kanpur|agra|varanasi|uttar pradesh)\b/i, city: 'Lucknow', stateCode: '09' },
  { pattern: /\b(patna|gaya|bihar)\b/i, city: 'Patna', stateCode: '10' },
  { pattern: /\b(kolkata|calcutta|howrah|dankuni|durgapur|siliguri|asansol|west bengal)\b/i, city: 'Kolkata', stateCode: '19' },
  { pattern: /\b(jamshedpur|ranchi|dhanbad|bokaro|jharkhand)\b/i, city: 'Jamshedpur', stateCode: '20' },
  { pattern: /\b(bhubaneswar|cuttack|rourkela|odisha|orissa)\b/i, city: 'Bhubaneswar', stateCode: '21' },
  { pattern: /\b(indore|bhopal|jabalpur|madhya pradesh)\b/i, city: 'Indore', stateCode: '23' },
  { pattern: /\b(raipur|bhilai|chhattisgarh)\b/i, city: 'Raipur', stateCode: '22' },
  { pattern: /\b(gurgaon|gurugram|faridabad|panipat|haryana)\b/i, city: 'Gurugram', stateCode: '06' },
  { pattern: /\b(ludhiana|amritsar|jalandhar|punjab)\b/i, city: 'Ludhiana', stateCode: '03' },
  { pattern: /\b(kochi|ernakulam|trivandrum|thiruvananthapuram|kerala)\b/i, city: 'Kochi', stateCode: '32' },
  { pattern: /\b(guwahati|assam)\b/i, city: 'Guwahati', stateCode: '18' },
  { pattern: /\b(goa|panaji)\b/i, city: 'Panaji', stateCode: '30' },
  { pattern: /\b(chandigarh)\b/i, city: 'Chandigarh', stateCode: '04' },
  { pattern: /\b(vijayawada|visakhapatnam|vizag|andhra pradesh)\b/i, city: 'Visakhapatnam', stateCode: '37' },
]

function inferLocationFromText(text: string): { city: string; stateCode: string; stateName: string } | null {
  for (const entry of CITY_STATE_LOOKUP) {
    if (entry.pattern.test(text)) {
      return {
        city: entry.city,
        stateCode: entry.stateCode,
        stateName: VALID_GST_STATE_CODES[entry.stateCode] ?? `State ${entry.stateCode}`,
      }
    }
  }
  return null
}

const NON_PARTY_WORDS = new Set([
  'a', 'an', 'the', 'my', 'our', 'this', 'that', 'new', 'gst', 'invoice', 'bill', 'grn',
  'dispatch', 'weighbridge', 'hello', 'hi', 'hey', 'please', 'create', 'make', 'record',
  'send', 'cement', 'opc', 'tmt', 'bar', 'sand', 'river', 'wire', 'binding', 'ms',
  'bag', 'bags', 'bori', 'bora', 'katta', 'tonne', 'tonnes', 'ton', 'tons', 'mt', 'kg', 'kgs',
  'rate', 'price', 'rupees', 'rupaye', 'truck', 'gaadi', 'gadi', 'vehicle', 'unregistered', 'b2c',
])

function sanitizeAdHocPartyName(rawCandidate: string, matchedCity?: string): string | null {
  let cleaned = rawCandidate
    .replace(/\b(?:gstin|gst|invoice|bill|grn)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (matchedCity) {
    cleaned = cleaned.replace(new RegExp(`\\b${matchedCity}\\b`, 'ig'), '').trim()
  }
  cleaned = cleaned.replace(/^[,.\-:\s]+|[,.\-:\s]+$/g, '').trim()
  if (cleaned.length < 3) return null

  const words = cleaned.split(/\s+/).filter(Boolean)
  if (words.length === 0 || words.length > 5) return null
  const meaningful = words.filter((w) => !NON_PARTY_WORDS.has(w.toLowerCase()))
  if (meaningful.length === 0) return null
  // Reject if every meaningful word is purely numeric
  if (meaningful.every((w) => /^\d+$/.test(w))) return null

  return words
    .map((w) => (/^[a-z]/.test(w) ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ')
}

function extractAdHocParty(
  utterance: string,
  pendingSlot: PendingSlotKind,
): { name: string; city: string; stateCode: string; stateName: string } | null {
  const loc = inferLocationFromText(utterance)
  let rawCandidate: string | null = null

  const prepMatch =
    /\b(?:for|to|from|party|supplier|customer)\s+([a-zA-Z\u0900-\u09ff][a-zA-Z\u0900-\u09ff\s.&'-]{2,45}?)(?=\s*(?:,|\d|\bat\b|\brate\b|\bwith\b|\bgstin|\btruck|\bgaadi|\bgadi|\bvehicle|\bgross|\btare|\bopc|\btmt|\bcement|\briver|\bbinding|\bbags|\bbori|\btonne|\bkg|$))/i.exec(
      utterance,
    )
  if (prepMatch?.[1]) {
    rawCandidate = prepMatch[1]
  } else {
    const postMatch =
      /(?:^|,)\s*([a-zA-Z\u0900-\u09ff][a-zA-Z\u0900-\u09ff\s.&'-]{2,45}?)\s+(?:ko|se|theke|থেকে|को|से)(?=\s|,|$)/i.exec(
        utterance,
      )
    if (postMatch?.[1]) {
      rawCandidate = postMatch[1]
    } else if (pendingSlot === 'PARTY') {
      rawCandidate = utterance
    }
  }

  if (!rawCandidate) return null
  const name = sanitizeAdHocPartyName(rawCandidate, loc?.city)
  if (!name) return null

  return {
    name,
    city: loc?.city ?? 'Outstation',
    stateCode: loc?.stateCode ?? SELLER_COMPANY.stateCode,
    stateName: loc?.stateName ?? SELLER_COMPANY.stateName,
  }
}

function extractVehicleCandidate(utterance: string): string | null {
  const expanded = replaceSpokenSingleDigits(expandSpokenDigitRepetitions(replaceIndicDigits(utterance)))
  // Match RTO patterns like WB 23 D 4412, JH 05 AN 9081, KL 07 CD 8899, or spoken "WB 22 D 000 1"
  const rtoRegex = /\b([A-Z]{2})[\s-]*(\d{1,2})[\s-]*([A-Z]{1,3})[\s-]*(\d[\s-]?\d[\s-]?\d[\s-]?\d)\b/gi
  let match: RegExpExecArray | null
  while ((match = rtoRegex.exec(expanded)) !== null) {
    const st = match[1]!.toUpperCase()
    if (
      [
        'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
        'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
        'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY',
        'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UK', 'UP', 'WB',
      ].includes(st)
    ) {
      const tailDigits = match[4]!.replace(/[\s-]/g, '')
      return `${st}${match[2]}${match[3]!.toUpperCase()}${tailDigits}`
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

  if (!draft.gstin) {
    return {
      slot: 'GSTIN',
      prompt: `Got ${draft.partyName} (${draft.partyStateName}). Please speak their 15-character GSTIN, or say unregistered for a B2C bill.`,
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
    /\b(approve|confirm|post|submit|save|thik ache|theek hai|thik hai|haan|yes)\b|ঠিক আছে|হ্যাঁ|পোস্ট|ठीक है|हाँ|हां|कन्फर्म/i.test(
      trimmed,
    ) &&
    !/\b(change|update|modify|edit|rate|quantity|bags|bori|tonne|truck|gaadi)\b/i.test(lower)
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

  // 5b. Handle GSTIN or Unregistered B2C selection for ad-hoc parties
  if (draft.pendingSlot === 'GSTIN') {
    if (/\b(unregistered|b2c|no gstin|no gst|skip|cash|retail)\b|अनरजिस्टर्ड|বিটুসি/i.test(trimmed)) {
      draft.gstin = 'UNREGISTERED-B2C'
      draft.gstinValid = true
      draft.gstinError = null
      markSlotFilled(draft, 'gstin')
      tokens.push({ label: 'GSTIN', value: 'Unregistered (B2C)', status: 'ok' })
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
    const compactRaw = expandSpokenDigitRepetitions(replaceIndicDigits(trimmed))
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
    if (compactRaw.length >= 13) {
      const check = validateGstinWithChecksum(compactRaw.slice(0, 15))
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
  if (/\b(grn|weighbridge|gross|tare|esheche|received|aaya)\b|এসেছে|জিআরএন|आया/i.test(trimmed)) {
    draft.mode = 'GRN'
    tokens.push({ label: 'Doc Mode', value: 'Weighbridge GRN', status: 'ok' })
  } else if (/\b(invoice|gst bill|dispatch bill)\b|ইনভয়েস|বিল|बिल|इनवॉइस/i.test(trimmed)) {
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

  // 8. Phonetic Party Matching (+ Ambiguity Check + Ad-Hoc Fallback)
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
  } else if (!draft.partyName) {
    const adHoc = extractAdHocParty(trimmed, draft.pendingSlot)
    if (adHoc) {
      draft.partyId = 'AD-HOC'
      draft.partyName = adHoc.name
      draft.partyNameBn = ''
      draft.partyCity = adHoc.city
      if (!explicitGstin) {
        draft.partyStateCode = adHoc.stateCode
        draft.partyStateName = adHoc.stateName
      }
      markSlotFilled(draft, 'party')
      tokens.push({
        label: 'Ad-Hoc Party',
        value: `${adHoc.name} (${draft.partyStateCode}-${adHoc.city})`,
        status: 'ok',
      })
    }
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
    /(?:gross|গ্রস|ग्रॉस)\s*(?:weight)?\s*([a-zA-Z0-9\u0900-\u09ff.\s-]+?)(?=\s*(?:tonne|ton|mt|kg|টন|टन|কেজি|किलो|,|tare|টেয়ার|टेयर|$))/i,
  )
  const tareVal = extractLabeledNumber(
    trimmed,
    /(?:tare|টেয়ার|टेयर)\s*(?:weight)?\s*([a-zA-Z0-9\u0900-\u09ff.\s-]+?)(?=\s*(?:tonne|ton|mt|kg|টন|टन|কেজি|किलो|,|rate|দর|रेट|दर|truck|gaadi|gadi|$))/i,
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

  // Quantity before unit ("50 bags", "50 bori", "৫০ ব্যাগ", "চব্বিশ দশমিক পাঁচ টন", "200 kg", "Change quantity to 60 bags")
  const qtyUnitMatch =
    /(?:quantity\s*(?:to)?\s*)?([a-zA-Z0-9\u0900-\u09ff.\s-]+?)\s*(bags?|বস্তা|ব্যাগ|bori|boris?|bora|katta|बोरी|बैग|tonnes?|tons?|mt|টন|टन|kgs?|kilograms?|kilo|কেজি|किलो)(?=\s|,|$)/i.exec(
      replaceIndicDigits(trimmed)
        .replace(/(?:gross|গ্রস|ग्रॉस)\s+[0-9.]+\s*(?:tonne|ton|mt|টন|टन)/gi, '')
        .replace(/(?:tare|টেয়ার|टेयर)\s+[0-9.]+\s*(?:tonne|ton|mt|টন|टन)/gi, ''),
    )

  if (qtyUnitMatch?.[1]) {
    // Take trailing numeric phrase tokens right before the unit
    const tailWords =
      qtyUnitMatch[1].trim().split(/[,]|(?:\bfor\b|\bto\b|\bfrom\b|\bko\b|\bse\b|\btheke\b|থেকে|को|से)/i).pop() ??
      qtyUnitMatch[1]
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

  // 11. Extract Unit Rate ("at 390 rupees", "rate 52 thousand", "দর বাহান্ন হাজার টাকা", "rate 390 rupaye gaadi ...")
  const rateMatch =
    /(?:\bat\b|\brate\b|@|দর|রেট|भाव|रेट|दर)\s*([a-zA-Z0-9\u0900-\u09ff.,\s]+?)(?=\s*(?:rupees|rupee|rupaye|rupaiya|rs|taka|টাকা|रुपये|रुपया|per|truck|gaadi|gadi|vehicle|lorry|challan|গাড়ি|ট্রাক|गाड़ी|gstin|\b[A-Z]{2}\s*\d|,|$))/i.exec(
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
