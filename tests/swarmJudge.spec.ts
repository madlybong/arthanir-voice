import { describe, expect, it } from 'bun:test'
import {
  buildValidGstin,
  parseBilingualIndianNumber,
  phoneticIndicKey,
  VALID_GST_STATE_CODES,
} from '../src/engine/normalizer'
import {
  computeGstBreakdown,
  createEmptyDraft,
  processVoiceTurn,
} from '../src/engine/orchestrator'

describe('Arthanir Voice — 5-Persona Round 2 Judge Swarm Stress Suite', () => {
  describe('Persona 1: English Industrial Gate Clerk', () => {
    it('handles novel English dispatch invoice (100 bags @ ₹410, MH-12-AB-1234)', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Make a GST bill for Riya Traders Kolkata, 100 bags cement at 410 rupees, truck MH 12 AB 1234',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.shouldCommit).toBe(false)
      expect(turn.draft.partyName).toBe('Riya Traders')
      expect(turn.draft.quantity).toBe(100)
      expect(turn.draft.rate).toBe(410)
      expect(turn.draft.vehicleNo).toBe('MH-12-AB-1234')
      const tax = computeGstBreakdown(turn.draft)
      expect(tax.isIntraState).toBe(true)
      expect(tax.taxableValue).toBe(41000)
      expect(tax.grandTotal).toBe(52480)
    })

    it('handles River Sand 5% inter-state IGST invoice for Kaveri Hardware (Odisha 21)', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create invoice for Kaveri Hardware 15 tonne river sand rate 1450 truck OD 02 CX 7788',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.hsn).toBe('2505')
      expect(turn.draft.gstRate).toBe(5)
      const tax = computeGstBreakdown(turn.draft)
      expect(tax.isIntraState).toBe(false)
      expect(tax.igstAmount).toBe(1087.5)
      expect(tax.grandTotal).toBe(22837.5)
    })

    it('handles MS Binding Wire in kg (500 kg @ ₹74, 18% IGST)', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Dispatch 500 kg binding wire to Kaveri Hardware at 74 rupees truck OD 01 Z 4321',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.unit).toBe('kg')
      expect(turn.draft.quantity).toBe(500)
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(43660)
    })

    it('parses spoken Indian multiplier ("rate 2 thousand") and supports in-place rate edit + Approve', () => {
      const turn1 = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Invoice for Shree Balaji Infra 100 bags OPC cement rate 2 thousand truck WB 73 E 1180',
      )
      expect(turn1.nextState).toBe('REVIEW_CONFIRM')
      expect(turn1.draft.rate).toBe(2000)
      expect(computeGstBreakdown(turn1.draft).grandTotal).toBe(256000)

      const editTurn = processVoiceTurn(turn1.nextState, turn1.draft, 'Change rate to 420')
      expect(editTurn.nextState).toBe('REVIEW_CONFIRM')
      expect(editTurn.draft.rate).toBe(420)
      expect(computeGstBreakdown(editTurn.draft).grandTotal).toBe(53760)

      const approve = processVoiceTurn(editTurn.nextState, editTurn.draft, 'Approve')
      expect(approve.shouldCommit).toBe(true)
      expect(approve.nextState).toBe('IDLE')
    })

    it('supports explicit spaced GSTIN override in English utterance', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Kaveri Hardware GSTIN 21 AABCK 9034 D 1 Z 1, 50 bags cement at 390, truck OD 02 A 1111',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.gstin).toBe('21AABCK9034D1Z1')
      expect(turn.draft.gstinValid).toBe(true)
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(24960)
    })
  })

  describe('Persona 2: Hindi / Hinglish Operator', () => {
    it('parses Hinglish "50 bori ... rate 390 rupaye gaadi WB 23 D 4412" without rate corruption', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Riya Traders Kolkata ko 50 bori cement bhejo rate 390 rupaye gaadi WB 23 D 4412',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.quantity).toBe(50)
      expect(turn.draft.rate).toBe(390)
      expect(turn.draft.vehicleNo).toBe('WB-23-D-4412')
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(24960)
    })

    it('parses Hinglish Weighbridge GRN with "hazaar" and "aaya hai" auto-mode switch', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Tata Steel se 20 tonne TMT bar aaya hai gross 28 tonne tare 8 tonne rate 52 hazaar truck JH 05 AB 1122',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.mode).toBe('GRN')
      expect(turn.draft.netWeight).toBe(20)
      expect(turn.draft.rate).toBe(52000)
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(1227200)
    })

    it('parses Devanagari Hindi invoice numerals, units ("बोरी"), and multiplier ("हज़ार")', () => {
      expect(parseBilingualIndianNumber('पचास')).toBe(50)
      expect(parseBilingualIndianNumber('बावन हज़ार')).toBe(52000)
      expect(parseBilingualIndianNumber('दो लाख पंद्रह हज़ार')).toBe(215000)

      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'रिया ट्रेडर्स कोलकाता को ५० बोरी सीमेंट दर ३९० रुपये गाड़ी WB 23 D 4412',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.partyName).toBe('Riya Traders')
      expect(turn.draft.quantity).toBe(50)
      expect(turn.draft.rate).toBe(390)
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(24960)
    })

    it('commits on spoken Hinglish "theek hai" and Devanagari "ठीक है"', () => {
      const ready = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Riya Traders Kolkata ko 50 bori cement bhejo rate 390 rupaye gaadi WB 23 D 4412',
      )
      expect(ready.nextState).toBe('REVIEW_CONFIRM')

      const c1 = processVoiceTurn(ready.nextState, ready.draft, 'theek hai')
      expect(c1.shouldCommit).toBe(true)

      const c2 = processVoiceTurn(ready.nextState, ready.draft, 'ठीक है')
      expect(c2.shouldCommit).toBe(true)
    })
  })

  describe('Persona 3: Bengali / Benglish Operator', () => {
    it('parses pure Bengali Unicode invoice with "৫০ ব্যাগ" and "৩৯০ টাকা"', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'রিয়া ট্রেডার্স কলকাতা ৫০ ব্যাগ সিমেন্ট রেট ৩৯০ টাকা ট্রাক WB 23 D 4412',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.partyName).toBe('Riya Traders')
      expect(turn.draft.quantity).toBe(50)
      expect(turn.draft.rate).toBe(390)
      expect(turn.draft.vehicleNo).toBe('WB-23-D-4412')
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(24960)
    })

    it('parses Bengali spoken decimals ("চব্বিশ দশমিক পাঁচ টন") and "দর বাহান্ন হাজার টাকা"', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'টাটা স্টিল থেকে চব্বিশ দশমিক পাঁচ টন টিএমটি বার এসেছে, দর বাহান্ন হাজার টাকা, ট্রাক JH 05 AN 9081',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.mode).toBe('GRN')
      expect(turn.draft.partyName).toBe('Tata Steel')
      expect(turn.draft.netWeight).toBe(24.5)
      expect(turn.draft.rate).toBe(52000)
      expect(turn.draft.remarksBn).toContain('টাটা স্টিল')
      expect(computeGstBreakdown(turn.draft).grandTotal).toBe(1503320)
    })

    it('collapses cross-script Bengali, Devanagari, and accented English aliases identically', () => {
      expect(phoneticIndicKey('রিয়া ট্রেডার্স')).toBe(phoneticIndicKey('Riya Traders'))
      expect(phoneticIndicKey('শ্রী বালাজি ইনফ্রা')).toBe(phoneticIndicKey('Shree Balaji Infra'))
      expect(phoneticIndicKey('श्री बालाजी इन्फ्रा')).toBe(phoneticIndicKey('Shree Balaji Infra'))
      expect(phoneticIndicKey('টাটা স্টিল')).toBe(phoneticIndicKey('Tata Steel'))
    })

    it('commits Bengali transaction on spoken "ঠিক আছে"', () => {
      const ready = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'রিয়া ট্রেডার্স কলকাতা ৫০ ব্যাগ সিমেন্ট রেট ৩৯০ টাকা ট্রাক WB 23 D 4412',
      )
      const commit = processVoiceTurn(ready.nextState, ready.draft, 'ঠিক আছে')
      expect(commit.shouldCommit).toBe(true)
      expect(commit.nextState).toBe('IDLE')
    })
  })

  describe('Persona 4: Unscripted & Ad-Hoc Party Judge', () => {
    it('accepts ad-hoc party "Sharma Builders Delhi", infers State 07 IGST, and accepts "unregistered" B2C reply', () => {
      const turn1 = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create GST invoice for Sharma Builders Delhi, 40 bags cement at 400, truck DL 01 CA 9988',
      )
      expect(turn1.nextState).toBe('SLOT_PROMPTING')
      expect(turn1.draft.pendingSlot).toBe('GSTIN')
      expect(turn1.draft.partyName).toBe('Sharma Builders')
      expect(turn1.draft.partyCity).toBe('Delhi')
      expect(turn1.draft.partyStateCode).toBe('07')
      expect(turn1.draft.quantity).toBe(40)
      expect(turn1.draft.rate).toBe(400)
      expect(turn1.draft.vehicleNo).toBe('DL-01-CA-9988')

      const turn2 = processVoiceTurn(turn1.nextState, turn1.draft, 'unregistered')
      expect(turn2.nextState).toBe('REVIEW_CONFIRM')
      expect(turn2.draft.gstin).toBe('UNREGISTERED-B2C')
      expect(turn2.draft.gstinValid).toBe(true)

      const tax = computeGstBreakdown(turn2.draft)
      expect(tax.isIntraState).toBe(false)
      expect(tax.igstAmount).toBe(4480)
      expect(tax.grandTotal).toBe(20480)
    })

    it('accepts ad-hoc party followed by valid Modulo-36 GSTIN and updates state from GSTIN', () => {
      const turn1 = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Invoice for Global Infra 30 bags cement at 390, truck MH 04 DX 5566',
      )
      expect(turn1.nextState).toBe('SLOT_PROMPTING')
      expect(turn1.draft.pendingSlot).toBe('GSTIN')

      const mhGstin = buildValidGstin('27AABCG1234F1Z')
      const turn2 = processVoiceTurn(turn1.nextState, turn1.draft, mhGstin)
      expect(turn2.nextState).toBe('REVIEW_CONFIRM')
      expect(turn2.draft.gstin).toBe(mhGstin)
      expect(turn2.draft.gstinValid).toBe(true)
      expect(turn2.draft.partyStateCode).toBe('27')
      expect(computeGstBreakdown(turn2.draft).isIntraState).toBe(false)
    })

    it('does not misclassify casual greeting "Hello I want to create an invoice" as a party name', () => {
      const turn1 = processVoiceTurn('IDLE', createEmptyDraft('INVOICE'), 'Hello I want to create an invoice')
      expect(turn1.nextState).toBe('SLOT_PROMPTING')
      expect(turn1.draft.pendingSlot).toBe('PARTY')
      expect(turn1.draft.partyName).toBe('')

      const turn2 = processVoiceTurn(turn1.nextState, turn1.draft, 'Apex Concrete')
      expect(turn2.draft.partyName).toBe('Apex Concrete')
      expect(turn2.draft.pendingSlot).toBe('GSTIN')
    })

    it('supports all 36 Indian GST state codes and RTO vehicle prefixes across India', () => {
      expect(Object.keys(VALID_GST_STATE_CODES).length).toBeGreaterThanOrEqual(36)
      for (const plate of ['KL 07 CD 8899', 'KA 01 MJ 4321', 'GA 03 B 1234', 'TN 09 AZ 7777']) {
        const res = processVoiceTurn(
          'IDLE',
          createEmptyDraft('INVOICE'),
          `Create invoice for Kaveri Hardware 10 tonne river sand rate 1450 truck ${plate}`,
        )
        expect(res.nextState).toBe('REVIEW_CONFIRM')
        expect(res.draft.vehicleValid).toBe(true)
      }
    })
  })

  describe('Persona 5: Adversarial Guardrails & Zero-Auto-Submit Safety', () => {
    it('blocks tampered Modulo-36 GSTIN and recovers via targeted 3-character repair', () => {
      const valid = buildValidGstin('21AABCK9034D1Z')
      const tampered = `${valid.slice(0, 14)}${valid.endsWith('0') ? '9' : '0'}`
      const bad = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        `Invoice for Kaveri Hardware GSTIN ${tampered}, 40 bags cement at 390, truck OD 02 AB 5501`,
      )
      expect(bad.nextState).toBe('SLOT_PROMPTING')
      expect(bad.draft.pendingSlot).toBe('GSTIN_REPAIR')
      expect(bad.draft.gstinValid).toBe(false)
      expect(bad.shouldCommit).toBe(false)

      const repaired = processVoiceTurn(bad.nextState, bad.draft, valid.slice(-3))
      expect(repaired.nextState).toBe('REVIEW_CONFIRM')
      expect(repaired.draft.gstin).toBe(valid)
      expect(repaired.draft.gstinValid).toBe(true)
    })

    it('blocks Tare >= Gross and recovers cleanly when corrected tare is spoken', () => {
      const bad = processVoiceTurn(
        'IDLE',
        createEmptyDraft('GRN'),
        'GRN from Tata Steel, TMT bar, gross 25.0 tonne, tare 28.0 tonne, rate 52000, truck JH 05 B 3310',
      )
      expect(bad.nextState).toBe('SLOT_PROMPTING')
      expect(bad.draft.pendingSlot).toBe('WEIGHT_REPAIR')
      expect(bad.shouldCommit).toBe(false)

      const fixed = processVoiceTurn(bad.nextState, bad.draft, 'tare 6.5 tonne')
      expect(fixed.nextState).toBe('REVIEW_CONFIRM')
      expect(fixed.draft.netWeight).toBe(18.5)
    })

    it('never wipes previously verified slots on 90 dB gate noise and never auto-commits on complete slots', () => {
      const partial = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create GST invoice for Shree Balaji Infra, 120 bags OPC cement at 390 rupees',
      )
      expect(partial.nextState).toBe('SLOT_PROMPTING')
      expect(partial.draft.pendingSlot).toBe('VEHICLE')

      const noisy = processVoiceTurn(partial.nextState, partial.draft, '', { simulateNoise: true })
      expect(noisy.nextState).toBe('SLOT_PROMPTING')
      expect(noisy.draft.partyName).toBe('Shree Balaji Infra')
      expect(noisy.draft.quantity).toBe(120)
      expect(noisy.draft.rate).toBe(390)
      expect(noisy.shouldCommit).toBe(false)

      const completed = processVoiceTurn(noisy.nextState, noisy.draft, 'WB 73 E 1180')
      expect(completed.nextState).toBe('REVIEW_CONFIRM')
      expect(completed.shouldCommit).toBe(false)
    })

    it('resets draft cleanly on spoken "Cancel" or Bengali "বাতিল"', () => {
      const ready = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create invoice for Kaveri Hardware 15 tonne river sand rate 1450 truck OD 02 CX 7788',
      )
      const reset1 = processVoiceTurn(ready.nextState, ready.draft, 'Cancel')
      expect(reset1.wasReset).toBe(true)
      expect(reset1.nextState).toBe('IDLE')
      expect(reset1.draft.partyName).toBe('')

      const reset2 = processVoiceTurn(ready.nextState, ready.draft, 'বাতিল')
      expect(reset2.wasReset).toBe(true)
      expect(reset2.nextState).toBe('IDLE')
    })

    it('rejects malformed truck RTO numbers in follow-up VEHICLE turn and recovers on valid RTO', () => {
      const turn1 = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create GST invoice for Shree Balaji Infra, 120 bags OPC cement at 390 rupees',
      )
      expect(turn1.draft.pendingSlot).toBe('VEHICLE')

      const badVeh = processVoiceTurn(turn1.nextState, turn1.draft, 'WB-999')
      expect(badVeh.nextState).toBe('SLOT_PROMPTING')
      expect(badVeh.draft.pendingSlot).toBe('VEHICLE_REPAIR')
      expect(badVeh.draft.vehicleValid).toBe(false)

      const goodVeh = processVoiceTurn(badVeh.nextState, badVeh.draft, 'WB 73 E 1180')
      expect(goodVeh.nextState).toBe('REVIEW_CONFIRM')
      expect(goodVeh.draft.vehicleNo).toBe('WB-73-E-1180')
      expect(goodVeh.draft.vehicleValid).toBe(true)
    })

    it('expands spoken digit repetitions ("double two", "triple zero") in rates and plates', () => {
      expect(parseBilingualIndianNumber('double two')).toBe(22)
      expect(parseBilingualIndianNumber('triple zero')).toBe(0)
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create invoice for Riya Traders Kolkata 10 bags cement at 390 truck WB double two D triple zero one',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      expect(turn.draft.vehicleNo).toBe('WB-22-D-0001')
    })

    it('computes paise-exact fractional GST totals without floating-point drift', () => {
      const turn = processVoiceTurn(
        'IDLE',
        createEmptyDraft('GRN'),
        'GRN from Tata Steel, TMT bar, gross 31.333 tonne, tare 7.111 tonne, rate 51234, truck JH 05 AN 9081',
      )
      expect(turn.nextState).toBe('REVIEW_CONFIRM')
      const tax = computeGstBreakdown(turn.draft)
      expect(tax.effectiveQty).toBe(24.222)
      expect(Number.isInteger(Math.round(tax.grandTotal * 100))).toBe(true)
      expect(tax.grandTotal).toBe(Math.round((Math.round(24.222 * 51234 * 100) * 1.18)) / 100)
    })

    it('prevents approval keywords mixed with edit commands from accidentally committing', () => {
      const ready = processVoiceTurn(
        'IDLE',
        createEmptyDraft('INVOICE'),
        'Create GST invoice for Riya Traders Kolkata, 50 bags OPC cement at 390 rupees, truck WB 23 D 4412',
      )
      expect(ready.nextState).toBe('REVIEW_CONFIRM')
      const editAttempt = processVoiceTurn(ready.nextState, ready.draft, 'Yes change quantity to 60 bags')
      expect(editAttempt.shouldCommit).toBe(false)
      expect(editAttempt.draft.quantity).toBe(60)
      expect(computeGstBreakdown(editAttempt.draft).grandTotal).toBe(29952)
    })
  })
})
