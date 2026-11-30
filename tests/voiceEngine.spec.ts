import { describe, expect, it } from 'bun:test'
import { SEEDED_PARTIES } from '../src/data/masterData'
import {
  buildValidGstin,
  parseBilingualIndianNumber,
  phoneticIndicKey,
  validateGstinWithChecksum,
} from '../src/engine/normalizer'
import {
  computeGstBreakdown,
  createEmptyDraft,
  processVoiceTurn,
} from '../src/engine/orchestrator'

describe('Arthanir Voice — Bilingual Normalizer & Modulo-36 Statutory Engine', () => {
  it('validates all seeded party GSTINs against official Modulo-36 checksum', () => {
    for (const party of SEEDED_PARTIES) {
      const check = validateGstinWithChecksum(party.gstin)
      expect(check.valid).toBe(true)
    }
  })

  it('rejects a tampered 15-character GSTIN check digit', () => {
    const valid = buildValidGstin('21AABCK9034D1Z')
    const wrongLast = valid.endsWith('0') ? `${valid.slice(0, 14)}1` : `${valid.slice(0, 14)}0`
    const check = validateGstinWithChecksum(wrongLast)
    expect(check.valid).toBe(false)
    expect(check.reason).toContain('Modulo-36')
  })

  it('parses Indian English, Bengali script, and Benglish lakh/crore numbers accurately', () => {
    expect(parseBilingualIndianNumber('two lakh fifteen thousand')).toBe(215000)
    expect(parseBilingualIndianNumber('পঁচিশ লক্ষ')).toBe(2500000)
    expect(parseBilingualIndianNumber('চব্বিশ দশমিক পাঁচ')).toBe(24.5)
    expect(parseBilingualIndianNumber('52 thousand')).toBe(52000)
    expect(parseBilingualIndianNumber('বাহান্ন হাজার')).toBe(52000)
  })

  it('matches cross-script Bengali, Hindi, and accented party names to identical phonetic keys', () => {
    expect(phoneticIndicKey('টাটা স্টিল')).toBe(phoneticIndicKey('Tata Steel'))
    expect(phoneticIndicKey('टाटा स्टील')).toBe(phoneticIndicKey('Tata Steel'))
    expect(phoneticIndicKey('Riya Tredars')).toBe(phoneticIndicKey('Riya Traders'))
    expect(phoneticIndicKey('রিয়া ট্রেডার্স')).toBe(phoneticIndicKey('Riya Traders'))
    expect(phoneticIndicKey('रिया ट्रेडर्स')).toBe(phoneticIndicKey('Riya Traders'))
  })

  it('computes exact CGST+SGST for Riya Traders Kolkata (50 bags * 390 + 28% = 24,960)', () => {
    const turn = processVoiceTurn(
      'IDLE',
      createEmptyDraft('INVOICE'),
      'Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412',
    )
    expect(turn.nextState).toBe('REVIEW_CONFIRM')
    const tax = computeGstBreakdown(turn.draft)
    expect(tax.isIntraState).toBe(true)
    expect(tax.taxableValue).toBe(19500)
    expect(tax.cgstAmount).toBe(2730)
    expect(tax.sgstAmount).toBe(2730)
    expect(tax.grandTotal).toBe(24960)
  })

  it('computes Benglish Weighbridge GRN net weight (32.7t gross - 8.2t tare = 24.5t) and inter-state IGST', () => {
    const turn = processVoiceTurn(
      'IDLE',
      createEmptyDraft('INVOICE'),
      'Tata Steel theke 24.5 tonne TMT bar esheche, gross 32.7 tonne, tare 8.2 tonne, rate 52 thousand, truck JH 05 AN 9081',
    )
    expect(turn.draft.mode).toBe('GRN')
    expect(turn.draft.netWeight).toBe(24.5)
    expect(turn.nextState).toBe('REVIEW_CONFIRM')
    const tax = computeGstBreakdown(turn.draft)
    expect(tax.isIntraState).toBe(false)
    expect(tax.igstRate).toBe(18)
    expect(tax.grandTotal).toBe(1503320)
  })

  it('prompts only for missing vehicle number and completes on next turn', () => {
    const turn1 = processVoiceTurn(
      'IDLE',
      createEmptyDraft('INVOICE'),
      'Create GST invoice for Shree Balaji Infra Siliguri, 120 bags OPC cement at 385 rupees',
    )
    expect(turn1.nextState).toBe('SLOT_PROMPTING')
    expect(turn1.draft.pendingSlot).toBe('VEHICLE')

    const turn2 = processVoiceTurn(turn1.nextState, turn1.draft, 'WB 73 E 1180')
    expect(turn2.nextState).toBe('REVIEW_CONFIRM')
    expect(turn2.draft.vehicleNo).toBe('WB-73-E-1180')
  })

  it('disambiguates close party names ("Riya") via numbered voice choice', () => {
    const turn1 = processVoiceTurn(
      'IDLE',
      createEmptyDraft('INVOICE'),
      'Create GST invoice for Riya, 40 bags OPC cement at 390 rupees, truck WB 11 C 8821',
    )
    expect(turn1.nextState).toBe('SLOT_PROMPTING')
    expect(turn1.draft.pendingSlot).toBe('PARTY_DISAMBIGUATION')

    const turn2 = processVoiceTurn(turn1.nextState, turn1.draft, '2')
    expect(turn2.nextState).toBe('REVIEW_CONFIRM')
    expect(turn2.draft.partyName).toBe('Riya Enterprise')
    expect(turn2.draft.partyCity).toBe('Durgapur')
  })

  it('blocks Tare >= Gross weight error and preserves all filled slots on gate noise', () => {
    const badWeight = processVoiceTurn(
      'IDLE',
      createEmptyDraft('GRN'),
      'Record GRN from Tata Steel, TMT bar, gross 18.5 tonne, tare 22 tonne, rate 52 thousand, truck JH 05 B 3310',
    )
    expect(badWeight.nextState).toBe('SLOT_PROMPTING')
    expect(badWeight.draft.pendingSlot).toBe('WEIGHT_REPAIR')

    const noisyTurn = processVoiceTurn(badWeight.nextState, badWeight.draft, '', { simulateNoise: true })
    expect(noisyTurn.draft.partyName).toBe('Tata Steel')
    expect(noisyTurn.draft.itemName).toBe('TMT Fe550D Bar')
    expect(noisyTurn.spokenResponse).toContain('Too noisy at the gate')
  })

  it('supports in-place voice edits in REVIEW_CONFIRM and commits on spoken "Thik ache"', () => {
    const turn1 = processVoiceTurn(
      'IDLE',
      createEmptyDraft('INVOICE'),
      'Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412',
    )
    expect(turn1.nextState).toBe('REVIEW_CONFIRM')

    const editTurn = processVoiceTurn(turn1.nextState, turn1.draft, 'Change quantity to 60 bags')
    expect(editTurn.nextState).toBe('REVIEW_CONFIRM')
    expect(editTurn.draft.quantity).toBe(60)
    expect(computeGstBreakdown(editTurn.draft).grandTotal).toBe(29952)

    const approveTurn = processVoiceTurn(editTurn.nextState, editTurn.draft, 'Thik ache')
    expect(approveTurn.shouldCommit).toBe(true)
    expect(approveTurn.nextState).toBe('IDLE')
  })
})
