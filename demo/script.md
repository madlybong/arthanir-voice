# script.md: arthanir-voice-demo

Mode: demo
Aspect: 16:9
Max duration: 175
FPS: 30
Audience: general
Brand: arthanir-carbon
Voice: kokoro:af_heart
Voice speed: 1.03
Captions: auto
Music: synth:warm
Music level: -22
Sound effects: on

## Narration
- s01: At thousands of Indian factory gates and godowns, storekeepers with dusty hands cannot type fifteen-character GSTINs, HSN codes, and truck weights into English ERP forms, so they scribble paper slips and re-type them at night.
- s02: Meet Arthanir Voice, a zero-key, browser-native GST Invoice and Weighbridge GRN studio built for Indian shopfloors, pre-loaded with verified West Bengal, Jharkhand, and Odisha counterparties and statutory HSN slabs.
- s03: In Indian English, one spoken invoice for Riya Traders Kolkata fills all six slots in emerald, validates the Modulo-36 GSTIN, and splits fourteen percent CGST and SGST for twenty-four thousand nine hundred sixty rupees. Approving commits INV-26-1042 to IndexedDB with a playable voice clip, a Web Crypto SHA-256 hash, and an instant printable Tax Invoice Gate Pass.
- s04: Now switch to Benglish. Tata Steel sends twenty-four point five net tonnes from a thirty-two point seven gross and eight point two tare weighbridge slip. Arthanir auto-switches to Weighbridge GRN, detects Jharkhand for eighteen percent inter-state IGST totaling fifteen lakh three thousand three hundred twenty rupees, toggles remarks between English and Bengali, and commits cleanly.
- s05: When an utterance is incomplete, Arthanir prompts only for the missing slot, like Shree Balaji Infra's truck number. And when a spoken name like Riya matches two branches, it asks you to choose one for Kolkata or two for Durgapur.
- s06: Statutory guardrails block tampered Modulo-36 GSTIN check digits in red and request only the last three characters to repair them. Even ninety-decibel truck-horn gate noise never wipes previously verified green slots.
- s07: Zero secret keys, one hundred percent browser-native, bilingual statutory math, and cryptographic voice evidence, eliminating paper slips at India's industrial gates.

## Scenes
| id | start | end | visual | note |
|---|---|---|---|---|
| s01 | 0.00s | 15.58s | stage: graphics/hook.html ; Software Stops at the Factory Gate | Opening hook |
| s02 | 15.58s | 32.25s | capture: url=http://localhost:5173 ; actions=captures/s02-master-data.json | Seeded master data |
| s03 | 32.25s | 57.25s | capture: url=http://localhost:5173 ; actions=captures/s03-flow1-invoice.json | Flow 1 GST Dispatch Invoice + Gate Pass |
| s04 | 57.25s | 84.58s | capture: url=http://localhost:5173 ; actions=captures/s04-flow2-benglish-grn.json | Flow 2 Benglish Weighbridge GRN |
| s05 | 84.58s | 102.08s | capture: url=http://localhost:5173 ; actions=captures/s05-flow3-multiturn-disambig.json | Flow 3 Missing slot & 1v2 disambiguation |
| s06 | 102.08s | 119.58s | capture: url=http://localhost:5173 ; actions=captures/s06-flow3-guardrails-noise.json | Flow 3 Modulo-36 guardrail & gate noise |
| s07 | 119.58s | 131.43s | stage: graphics/cta.html ; Eliminate Paper Slips at India's Gates | Closing CTA |

## Sound
- @s01+0.00: impact 0.42
- @s02+0.00: whoosh 0.35 pan=-0.20
- @s03+0.00: pop 0.30
- @s04+0.00: whoosh 0.35 pan=0.20
- @s05+0.00: pop 0.28
- @s06+0.00: tick 0.32
- @s07+0.00: chime 0.45
