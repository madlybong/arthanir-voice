# script.md: arthanir-voice-demo

Mode: demo
Aspect: 16:9
Max duration: 175
FPS: 30
Audience: general
Brand: arthanir-carbon
Locale: en-IN
Voice: edge:en-IN-PrabhatNeural
Voices: narrator=edge:en-IN-PrabhatNeural, operator=edge:en-IN-PrabhatNeural, operator_bn=edge:bn-IN-BashkarNeural, operator_hi=edge:hi-IN-MadhurNeural, app=edge:en-IN-NeerjaExpressiveNeural
Voice speed: 1.00
Captions: auto
Music: synth:warm
Music level: -22
Sound effects: on

## Narration
- s01 [narrator]: At Indian factory gates, storekeepers with dusty hands cannot type long tax codes into English ERP forms, so they scribble kaccha paper slips.
- s02 [narrator]: Meet Arthanir Voice, a zero-key browser studio pre-loaded with verified West Bengal, Jharkhand, and Odisha parties plus statutory HSN slabs.
- s03 [narrator]: Watch an operator raise an intra-state GST invoice in seconds.
- s03@action:trigger-invoice-0.1 [operator]: Create GST invoice for Riya Traders Kolkata, 50 bags cement at 390 rupees, truck WB 23 D 4412.
- s03@after [app]: Ready. GST Invoice for Riya Traders, 50 bags, total 24,960 rupees with 28 percent CGST and SGST. Say Approve.
- s03@after [operator]: Approve.
- s03@action:approve-invoice+0.25 [narrator]: One spoken word commits INV-26-1042 locally with a voice clip, SHA-256 hash, and printable Gate Pass.
- s04@action:switch-benglish [narrator]: Now switch to Benglish for a Jharkhand weighbridge receipt.
- s04@action:trigger-grn-0.1 [operator_bn]: Tata Steel theke 24.5 tonne TMT bar esheche, gross 32.7, tare 8.2, rate 52 thousand, truck JH 05 AN 9081.
- s04@after [app]: Ready. Weighbridge GRN for Tata Steel, net 24.5 tonnes, total 15 lakh 3,320 rupees with 18 percent IGST.
- s04@after [operator_bn]: Thik ache.
- s04@action:approve-grn+0.25 [narrator]: It auto-switches to IGST, supports Bengali remarks, and posts GRN-26-0410 to the ledger.
- s05@action:trigger-missing [narrator]: Missing a slot?
- s05@after [app]: Got 120 bags cement for Shree Balaji Infra. What is the truck number?
- s05@after [operator_hi]: Truck number WB 73 E 1180.
- s05@action:trigger-riya-0.3 [narrator]: If two parties match phonetically:
- s05@after [app]: Say 1 for Riya Traders Kolkata, or 2 for Riya Enterprise Durgapur.
- s05@after [operator_hi]: Do, Riya Enterprise Durgapur.
- s06@action:trigger-bad-gstin [narrator]: Tampered GSTIN check digits are blocked in red.
- s06@after [app]: Invalid Modulo-36 GSTIN check digit. Please repeat just the last 3 characters.
- s06@action:repair-gstin-0.6 [narrator]: Targeted repair turns it green, and 90 decibel gate noise never wipes verified slots.
- s06@action:trigger-noise+0.25 [app]: Too noisy at the gate, please repeat just the last spoken detail.
- s07 [narrator]: Zero secret keys, browser-native statutory math, and SHA-256 voice evidence for India's industrial gates.

## Scenes
| id | start | end | visual | note |
|---|---|---|---|---|
| s01 | 0.00s | 11.13s | stage: graphics/hook.html ; Software Stops at the Factory Gate | Opening hook |
| s02 | 11.13s | 22.28s | capture: url=http://localhost:5173 ; actions=captures/s02-master-data.json | Seeded master data |
| s03 | 22.28s | 65.29s | capture: url=http://localhost:5173 ; actions=captures/s03-flow1-invoice.json | Flow 1 GST Dispatch Invoice + Gate Pass |
| s04 | 65.29s | 106.22s | capture: url=http://localhost:5173 ; actions=captures/s04-flow2-benglish-grn.json | Flow 2 Benglish Weighbridge GRN |
| s05 | 106.22s | 137.05s | capture: url=http://localhost:5173 ; actions=captures/s05-flow3-multiturn-disambig.json | Flow 3 Missing slot & 1v2 disambiguation |
| s06 | 137.05s | 161.60s | capture: url=http://localhost:5173 ; actions=captures/s06-flow3-guardrails-noise.json | Flow 3 Modulo-36 guardrail & gate noise |
| s07 | 161.60s | 170.70s | stage: graphics/cta.html ; Eliminate Paper Slips at India's Gates | Closing CTA |

## Sound
- @s01+0.00: impact 0.45
- @s02+0.00: whoosh 0.35 pan=-0.20
- @s03+0.00: pop 0.32
- @s04+0.00: whoosh 0.35 pan=0.20
- @s05+0.00: pop 0.30
- @s06+0.00: tick 0.35
- @s07+0.00: chime 0.48
