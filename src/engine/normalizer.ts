/**
 * Bilingual & Multilingual Indian Spoken-Form Normalizer
 * Supports Indian English (en-IN), Bengali (bn-IN / বাংলা / Benglish), and Hindi/Hinglish
 * Includes Official GSTN Modulo-36 Check-Digit Verifier, Cross-Script Phonetic Matcher,
 * Indian Lakh/Crore Number Parser, and RTO Vehicle / HSN Validators.
 */

const GSTN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export const VALID_GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
}

/**
 * Computes the official GSTN Modulo-36 check digit for the first 14 characters of a GSTIN.
 */
export function computeGstinCheckDigit(gstin14: string): string {
  const clean = gstin14.trim().toUpperCase()
  if (clean.length !== 14) {
    throw new Error('GSTIN prefix must be exactly 14 characters')
  }

  let factor = 1
  let total = 0

  for (let i = 0; i < 14; i++) {
    const ch = clean[i]!
    const codePoint = GSTN_CHARSET.indexOf(ch)
    if (codePoint === -1) {
      throw new Error(`Invalid character "${ch}" in GSTIN`)
    }
    const digit = factor * codePoint
    const quotient = Math.floor(digit / 36)
    const remainder = digit % 36
    total += quotient + remainder
    factor = factor === 1 ? 2 : 1
  }

  const mod = total % 36
  const checkIndex = (36 - mod) % 36
  return GSTN_CHARSET[checkIndex]!
}

export function buildValidGstin(prefix14: string): string {
  const clean = prefix14.trim().toUpperCase()
  return `${clean}${computeGstinCheckDigit(clean)}`
}

export interface GstinValidationResult {
  valid: boolean
  normalized: string
  stateCode?: string
  stateName?: string
  pan?: string
  expectedCheckDigit?: string
  reason?: string
}

export function validateGstinWithChecksum(input: string): GstinValidationResult {
  const normalized = replaceIndicDigits(input).replace(/[\s-]/g, '').toUpperCase()
  if (normalized.length !== 15) {
    return {
      valid: false,
      normalized,
      reason: `GSTIN must be 15 characters (got ${normalized.length})`,
    }
  }

  const stateCode = normalized.slice(0, 2)
  const codeNum = Number(stateCode)
  if (Number.isNaN(codeNum) || (codeNum < 1 || (codeNum > 38 && codeNum !== 97 && codeNum !== 99))) {
    return {
      valid: false,
      normalized,
      stateCode,
      reason: `Invalid Indian GST State Code "${stateCode}"`,
    }
  }

  const pan = normalized.slice(2, 12)
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan)) {
    return {
      valid: false,
      normalized,
      stateCode,
      pan,
      reason: `Embedded PAN "${pan}" inside GSTIN is structurally invalid`,
    }
  }

  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      stateCode,
      pan,
      reason: '14th character of GSTIN must be "Z"',
    }
  }

  const expectedCheckDigit = computeGstinCheckDigit(normalized.slice(0, 14))
  const actualCheckDigit = normalized[14]!
  if (actualCheckDigit !== expectedCheckDigit) {
    return {
      valid: false,
      normalized,
      stateCode,
      stateName: VALID_GST_STATE_CODES[stateCode],
      pan,
      expectedCheckDigit,
      reason: `Modulo-36 check digit mismatch at end: got "${actualCheckDigit}", expected "${expectedCheckDigit}" (ending ...${normalized.slice(12, 14)}${expectedCheckDigit})`,
    }
  }

  return {
    valid: true,
    normalized,
    stateCode,
    stateName: VALID_GST_STATE_CODES[stateCode] ?? `State ${stateCode}`,
    pan,
    expectedCheckDigit,
  }
}

/**
 * Converts Bengali (০-৯) and Devanagari (०-९) digits into ASCII (0-9).
 */
export function replaceIndicDigits(input: string): string {
  let out = ''
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code >= 0x09e6 && code <= 0x09ef) {
      out += String(code - 0x09e6)
    } else if (code >= 0x0966 && code <= 0x096f) {
      out += String(code - 0x0966)
    } else {
      out += input[i]
    }
  }
  return out
}

const NUMBER_WORDS: Record<string, number> = {
  // English
  zero: 0, nil: 0, oh: 0,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  // Bengali Unicode
  'শূন্য': 0, 'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'ছয়': 6,
  'সাত': 7, 'আট': 8, 'নয়': 9, 'নয়': 9, 'দশ': 10, 'এগারো': 11, 'বারো': 12,
  'পনেরো': 15, 'কুড়ি': 20, 'কুড়ি': 20, 'বিশ': 20, 'চব্বিশ': 24, 'পঁচিশ': 25,
  'ত্রিশ': 30, 'তিরিশ': 30, 'চল্লিশ': 40, 'পঁয়তাল্লিশ': 45, 'পঞ্চাশ': 50,
  'বাহান্ন': 52, 'পঞ্চান্ন': 55, 'ষাট': 60, 'সত্তর': 70, 'আশি': 80, 'নব্বই': 90,
  'একশো': 100, 'দুইশো': 200, 'তিনশো': 300, 'চারশো': 400, 'পাঁচশো': 500,
  // Hindi Devanagari
  'शून्य': 0, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6,
  'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12,
  'पंद्रह': 15, 'बीस': 20, 'चौबीस': 24, 'पच्चीस': 25, 'तीस': 30,
  'चालीस': 40, 'पैंतालीस': 45, 'पचास': 50, 'बावन': 52, 'पचपन': 55,
  'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90, 'सौ': 100,
  // Benglish & Hinglish Romanized
  shunno: 0, ek: 1, dui: 2, do: 2, tin: 3, teen: 3, char: 4, chaar: 4,
  pach: 5, paanch: 5, chhoy: 6, chhah: 6, sat: 7, saat: 7, aat: 8, aath: 8,
  noy: 9, nau: 9, dosh: 10, das: 10, baro: 12, barah: 12, ponero: 15, pandrah: 15,
  kuri: 20, bish: 20, bees: 20, chobbish: 24, chaubees: 24, pachish: 25, pacchis: 25,
  trish: 30, tees: 30, chollish: 40, chaalis: 40, ponchash: 50, pachaas: 50,
  bahanno: 52, bavan: 52, pachanno: 55, shat: 60, saath: 60, shottor: 70, sattar: 70,
  ashi: 80, assi: 80, nobboi: 90, nabbe: 90, eksho: 100, sau: 100,
}

const MULTIPLIERS: Record<string, number> = {
  hundred: 100, 'শো': 100, 'শত': 100, 'सौ': 100, sau: 100,
  thousand: 1_000, 'হাজার': 1_000, 'हज़ार': 1_000, 'हजार': 1_000, hajar: 1_000, hazar: 1_000, hazaar: 1_000,
  lakh: 100_000, lac: 100_000, lakhs: 100_000, 'লক্ষ': 100_000, 'লাখ': 100_000, 'लाख': 100_000, lokkho: 100_000,
  crore: 10_000_000, crores: 10_000_000, 'কোটি': 10_000_000, 'करोड़': 10_000_000, 'करोड': 10_000_000, koti: 10_000_000, karod: 10_000_000,
}

const DECIMAL_MARKERS = new Set(['point', 'dot', 'দশমিক', 'दशमलव', 'doshomik', 'dashomik', 'dashamlav'])
const NUMBER_CONNECTORS = new Set(['and', 'aur', 'ar', 'এবং', 'और'])

export function expandSpokenDigitRepetitions(input: string): string {
  const words = replaceIndicDigits(input).split(/\s+/)
  const out: string[] = []
  for (let i = 0; i < words.length; i++) {
    const lower = words[i]!.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff]/g, '')
    if ((lower === 'double' || lower === 'ডাবল' || lower === 'डबल') && i + 1 < words.length) {
      const nextRaw = words[i + 1]!.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff]/g, '')
      const digit = NUMBER_WORDS[nextRaw] !== undefined ? String(NUMBER_WORDS[nextRaw]) : nextRaw.toUpperCase()
      out.push(digit + digit)
      i++
    } else if ((lower === 'triple' || lower === 'ট্রিপল' || lower === 'ट्रिपल') && i + 1 < words.length) {
      const nextRaw = words[i + 1]!.toLowerCase().replace(/[^a-z0-9\u0900-\u09ff]/g, '')
      const digit = NUMBER_WORDS[nextRaw] !== undefined ? String(NUMBER_WORDS[nextRaw]) : nextRaw.toUpperCase()
      out.push(digit + digit + digit)
      i++
    } else {
      out.push(words[i]!)
    }
  }
  return out.join(' ')
}

/**
 * Parses a spoken Indian English, Bengali, or Hinglish number phrase into a JS number.
 */
export function parseBilingualIndianNumber(phrase: string): number | null {
  const expanded = expandSpokenDigitRepetitions(phrase.trim())
  if (!expanded) return null

  const direct = expanded
    .replace(/[₹,\s]/g, '')
    .replace(/(?:টাকা|रुपये|रुपया|rupees|rupee|rupaye|rupaiya|rs|inr|taka|only)$/i, '')
  if (/^-?\d+(\.\d+)?$/.test(direct)) {
    return Number(direct)
  }

  const tokens = expanded
    .toLowerCase()
    .replace(/[₹,]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)

  let total = 0
  let currentGroup = 0
  let inDecimal = false
  let decimalDigits = ''
  let matchedAny = false

  for (const tok of tokens) {
    if (DECIMAL_MARKERS.has(tok)) {
      total += currentGroup
      currentGroup = 0
      inDecimal = true
      continue
    }

    if (inDecimal) {
      if (/^\d+$/.test(tok)) {
        decimalDigits += tok
        matchedAny = true
        continue
      }
      const dv = NUMBER_WORDS[tok]
      if (dv !== undefined) {
        decimalDigits += String(dv)
        matchedAny = true
        continue
      }
      break
    }

    if (/^\d+(\.\d+)?$/.test(tok)) {
      currentGroup += Number(tok)
      matchedAny = true
      continue
    }

    const mult = MULTIPLIERS[tok]
    if (mult !== undefined) {
      const base = currentGroup === 0 ? 1 : currentGroup
      if (mult === 100) {
        currentGroup = base * 100
      } else {
        total += base * mult
        currentGroup = 0
      }
      matchedAny = true
      continue
    }

    const wv = NUMBER_WORDS[tok]
    if (wv !== undefined) {
      if (wv === 100 && currentGroup > 0) {
        currentGroup *= 100
      } else {
        currentGroup += wv
      }
      matchedAny = true
      continue
    }

    if (NUMBER_CONNECTORS.has(tok)) {
      continue
    }

    if (matchedAny) {
      break
    }
  }

  if (!matchedAny) return null
  let result = total + currentGroup
  if (decimalDigits.length > 0) {
    result += Number(`0.${decimalDigits}`)
  }
  return Math.round(result * 10000) / 10000
}

const INDIC_TO_PHONETIC: Record<string, string> = {
  // Bengali
  'অ': 'a', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri',
  'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
  'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri',
  'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou',
  'ক': 'k', 'খ': 'k', 'গ': 'g', 'ঘ': 'g', 'ঙ': 'ng',
  'চ': 'c', 'ছ': 'c', 'জ': 'j', 'ঝ': 'j', 'ঞ': 'n',
  'ট': 't', 'ঠ': 't', 'ড': 'd', 'ঢ': 'd', 'ণ': 'n',
  'ত': 't', 'থ': 't', 'দ': 'd', 'ধ': 'd', 'ন': 'n',
  'প': 'p', 'ফ': 'p', 'ব': 'b', 'ভ': 'b', 'ম': 'm',
  'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 's', 'ষ': 's', 'স': 's', 'হ': 'h',
  'ড়': 'r', 'ঢ়': 'r', 'য়': 'y', 'ৎ': 't', 'ং': 'ng', 'ঃ': '', 'ঁ': '', '্': '',
  // Devanagari
  'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'क': 'k', 'ख': 'k', 'ग': 'g', 'घ': 'g', 'च': 'c', 'छ': 'c', 'ज': 'j', 'झ': 'j',
  'ट': 't', 'ठ': 't', 'ड': 'd', 'ढ': 'd', 'ण': 'n', 'त': 't', 'थ': 't', 'द': 'd', 'ध': 'd', 'न': 'n',
  'प': 'p', 'फ': 'p', 'ब': 'b', 'भ': 'b', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'b',
  'श': 's', 'ष': 's', 'स': 's', 'ह': 'h', 'ं': 'n', '्': '', '़': '',
}

/**
 * Produces an accent- and script-invariant phonetic skeleton key so
 * "টাটা স্টিল", "टाटा स्टील", "Tata Stil", and "Tata Steel" all collapse to "tatastil".
 */
export function phoneticIndicKey(input: string): string {
  const clean = replaceIndicDigits(input.trim().toLowerCase())
    .replace(/&/g, 'and')
    .replace(/অ্যান্ড|এন্ড/g, 'and')
    .replace(/\u09af\u09bc/g, 'y')
    .replace(/\u09a1\u09bc/g, 'r')
    .replace(/\u09a2\u09bc/g, 'r')

  let translit = ''
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!
    if (INDIC_TO_PHONETIC[ch] !== undefined) {
      translit += INDIC_TO_PHONETIC[ch]
    } else if (/[a-z0-9]/.test(ch)) {
      translit += ch
    }
  }

  const collapsed = translit
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/sh/g, 's')
    .replace(/bh/g, 'b')
    .replace(/ph/g, 'p')
    .replace(/f/g, 'p')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ch/g, 'c')
    .replace(/v/g, 'b')
    .replace(/w/g, 'b')
    .replace(/z/g, 'j')
    .replace(/(.)\1+/g, '$1')

  if (collapsed.length <= 2) return collapsed
  return collapsed[0]! + collapsed.slice(1).replace(/[aeiou]/g, '')
}

const SPOKEN_SINGLE_DIGITS: Record<string, string> = {
  zero: '0', oh: '0', nil: '0',
  one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9',
}

export function replaceSpokenSingleDigits(input: string): string {
  return input.replace(
    /\b(zero|oh|nil|one|two|three|four|five|six|seven|eight|nine)\b/gi,
    (m) => SPOKEN_SINGLE_DIGITS[m.toLowerCase()] ?? m,
  )
}

export function normalizeVehicleNumber(raw: string): { formatted: string; valid: boolean; error?: string } {
  const expanded = replaceSpokenSingleDigits(expandSpokenDigitRepetitions(raw))
  const clean = expanded.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const match = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/.exec(clean)
  if (!match) {
    return {
      formatted: clean,
      valid: false,
      error: `Vehicle number "${clean}" must match Indian RTO format (e.g. WB-23-D-4412)`,
    }
  }
  const [, state, rto, series, num] = match
  const formatted = series ? `${state}-${rto.padStart(2, '0')}-${series}-${num}` : `${state}-${rto.padStart(2, '0')}-${num}`
  return { formatted, valid: true }
}

export function formatIndianCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatSpokenInrSummary(amount: number): string {
  const rounded = Math.round(amount)
  if (rounded >= 10_000_000) {
    const cr = (rounded / 10_000_000).toFixed(2).replace(/\.00$/, '')
    return `${cr} crore rupees`
  }
  if (rounded >= 100_000) {
    const lk = (rounded / 100_000).toFixed(2).replace(/\.00$/, '')
    return `${lk} lakh rupees`
  }
  return `${rounded.toLocaleString('en-IN')} rupees`
}
