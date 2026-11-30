import { buildValidGstin } from '../engine/normalizer'

export interface MasterParty {
  id: string
  name: string
  nameBn: string
  city: string
  stateCode: string
  stateName: string
  gstin: string
  role: 'customer' | 'supplier' | 'both'
  aliases: string[]
}

export interface MasterItem {
  id: string
  name: string
  nameBn: string
  hsn: string
  gstRate: 5 | 12 | 18 | 28
  unit: 'bags' | 'tonne' | 'kg'
  defaultRate: number
  aliases: string[]
}

export interface SampleUtteranceChip {
  id: string
  badge: string
  label: string
  lang: 'en-IN' | 'bn-IN' | 'hi-IN'
  utterance: string
  utteranceBn?: string
  simulateNoise?: boolean
  followUpHint?: string
}

export const SELLER_COMPANY = {
  name: 'Arthanir Industrial Depot Pvt. Ltd.',
  location: 'Dankuni Industrial Gate, Kolkata',
  stateCode: '19',
  stateName: 'West Bengal',
  gstin: buildValidGstin('19AABCA1024K1Z'),
}

export const SEEDED_PARTIES: MasterParty[] = [
  {
    id: 'PTY-RIYA-KOL',
    name: 'Riya Traders',
    nameBn: 'রিয়া ট্রেডার্স (কলকাতা)',
    city: 'Kolkata',
    stateCode: '19',
    stateName: 'West Bengal',
    gstin: buildValidGstin('19AABCR4102F1Z'),
    role: 'both',
    aliases: ['riya traders kolkata', 'riya traders', 'riya tredars', 'রিয়া ট্রেডার্স', 'रिया ट्रेडर्स'],
  },
  {
    id: 'PTY-RIYA-DGP',
    name: 'Riya Enterprise',
    nameBn: 'রিয়া এন্টারপ্রাইজ (দুর্গাপুর)',
    city: 'Durgapur',
    stateCode: '19',
    stateName: 'West Bengal',
    gstin: buildValidGstin('19AAECR7820M1Z'),
    role: 'both',
    aliases: ['riya enterprise durgapur', 'riya enterprise', 'রিয়া এন্টারপ্রাইজ', 'रिया एंटरप्राइज'],
  },
  {
    id: 'PTY-BALAJI-SLG',
    name: 'Shree Balaji Infra',
    nameBn: 'শ্রী বালাজি ইনফ্রা (শিলিগুড়ি)',
    city: 'Siliguri',
    stateCode: '19',
    stateName: 'West Bengal',
    gstin: buildValidGstin('19AAICS5510P1Z'),
    role: 'customer',
    aliases: ['shree balaji infra', 'balaji infra', 'sri balaji', 'শ্রী বালাজি ইনফ্রা', 'श्री बालाजी इन्फ्रा'],
  },
  {
    id: 'PTY-TATA-JSR',
    name: 'Tata Steel',
    nameBn: 'টাটা স্টিল (জামশেদপুর)',
    city: 'Jamshedpur',
    stateCode: '20',
    stateName: 'Jharkhand',
    gstin: buildValidGstin('20AAACT2727Q1Z'),
    role: 'both',
    aliases: ['tata steel', 'tata stil', 'tata steel jamshedpur', 'টাটা স্টিল', 'टाटा स्टील'],
  },
  {
    id: 'PTY-KAVERI-BBS',
    name: 'Kaveri Hardware',
    nameBn: 'কাভেরি হার্ডওয়্যার (ভুবনেশ্বর)',
    city: 'Bhubaneswar',
    stateCode: '21',
    stateName: 'Odisha',
    gstin: buildValidGstin('21AABCK9034D1Z'),
    role: 'both',
    aliases: ['kaveri hardware', 'kaberi hardware', 'kaveri bhubaneswar', 'কাভেরি হার্ডওয়্যার', 'कावेरी हार्डवेयर'],
  },
]

export const SEEDED_ITEMS: MasterItem[] = [
  {
    id: 'ITM-OPC53',
    name: 'OPC 53 Cement',
    nameBn: 'ওপিসি ৫৩ সিমেন্ট',
    hsn: '2523',
    gstRate: 28,
    unit: 'bags',
    defaultRate: 390,
    aliases: ['opc 53 cement', 'opc cement', 'ultratech cement', 'cement', 'সিমেন্ট', 'सीमेंट'],
  },
  {
    id: 'ITM-TMT550',
    name: 'TMT Fe550D Bar',
    nameBn: 'টিএমটি Fe550D রড',
    hsn: '7214',
    gstRate: 18,
    unit: 'tonne',
    defaultRate: 52000,
    aliases: ['tmt fe550d bar', 'tmt bar', 'tmt steel', 'tmt rod', 'sariya', 'টিএমটি বার', 'টিএমটি রড', 'टीएमटी सरिया'],
  },
  {
    id: 'ITM-SAND',
    name: 'River Sand',
    nameBn: 'নদীর বালি',
    hsn: '2505',
    gstRate: 5,
    unit: 'tonne',
    defaultRate: 1450,
    aliases: ['river sand', 'sand', 'balu', 'বালি', 'নদীর বালি', 'बालू'],
  },
  {
    id: 'ITM-WIRE',
    name: 'MS Binding Wire',
    nameBn: 'এমএস বাইন্ডিং তার',
    hsn: '7217',
    gstRate: 18,
    unit: 'kg',
    defaultRate: 74,
    aliases: ['ms binding wire', 'binding wire', 'ms wire', 'বাইন্ডিং তার', 'बाइंडिंग वायर'],
  },
]

export const SAMPLE_UTTERANCE_CHIPS: SampleUtteranceChip[] = [
  {
    id: 'chip-full-invoice',
    badge: 'en-IN • Full Invoice',
    label: 'Riya Traders • 50 bags Cement @ ₹390',
    lang: 'en-IN',
    utterance: 'Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412',
  },
  {
    id: 'chip-benglish-grn',
    badge: 'Benglish • Weighbridge GRN',
    label: 'Tata Steel • 32.7t Gross / 8.2t Tare TMT',
    lang: 'bn-IN',
    utterance: 'Tata Steel theke 24.5 tonne TMT bar esheche, gross 32.7 tonne, tare 8.2 tonne, rate 52 thousand, truck JH 05 AN 9081',
    utteranceBn: 'টাটা স্টিল থেকে ২৪.৫ টন টিএমটি বার এসেছে, গ্রস ৩২.৭ টন, টেয়ার ৮.২ টন, দর ৫২ হাজার, ট্রাক JH-05-AN-9081',
  },
  {
    id: 'chip-bengali-script',
    badge: 'বাংলা • Cross-Script',
    label: 'টাটা স্টিল • চব্বিশ দশমিক পাঁচ টন',
    lang: 'bn-IN',
    utterance: 'টাটা স্টিল থেকে চব্বিশ দশমিক পাঁচ টন টিএমটি বার এসেছে দর বাহান্ন হাজার টাকা ট্রাক JH 05 AN 9081',
    utteranceBn: 'টাটা স্টিল থেকে চব্বিশ দশমিক পাঁচ টন টিএমটি বার এসেছে, দর বাহান্ন হাজার টাকা, ট্রাক JH-05-AN-9081',
  },
  {
    id: 'chip-missing-slot',
    badge: 'Multi-Turn • Missing Slot',
    label: 'Balaji Infra (Omits Truck No -> Prompts)',
    lang: 'en-IN',
    utterance: 'Create GST invoice for Shree Balaji Infra Siliguri, 120 bags OPC cement at 385 rupees',
    followUpHint: 'Then say or click: "WB 73 E 1180"',
  },
  {
    id: 'chip-ambiguous-party',
    badge: 'Accent/Ambiguity • 1 vs 2',
    label: '"Riya" Only -> Disambiguates Kolkata vs Durgapur',
    lang: 'en-IN',
    utterance: 'Create GST invoice for Riya, 40 bags OPC cement at 390 rupees, truck WB 11 C 8821',
    followUpHint: 'Then say "1" or "2"',
  },
  {
    id: 'chip-bad-gstin',
    badge: 'Guardrail • Bad Modulo-36',
    label: 'Kaveri Hardware • Invalid GSTIN Check Digit',
    lang: 'en-IN',
    utterance: 'Create GST invoice for Kaveri Hardware, 200 kg binding wire at 74 rupees, truck OD 02 AB 5501, GSTIN 21AABCK9034D1Z0',
  },
  {
    id: 'chip-bad-tare',
    badge: 'Guardrail • Tare > Gross',
    label: 'Weighbridge Error • 22t Tare > 18.5t Gross',
    lang: 'en-IN',
    utterance: 'Record GRN from Tata Steel, TMT bar, gross 18.5 tonne, tare 22 tonne, rate 52 thousand, truck JH 05 B 3310',
  },
  {
    id: 'chip-gate-noise',
    badge: '90dB Gate Noise',
    label: 'Truck Horn Noise -> Preserves Filled Slots',
    lang: 'en-IN',
    utterance: '[90dB diesel horn & gate clatter]',
    simulateNoise: true,
  },
]
