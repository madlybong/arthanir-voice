<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  PhArrowCounterClockwise,
  PhCheckCircle,
  PhCopy,
  PhKeyboard,
  PhMicrophone,
  PhPause,
  PhPlay,
  PhPrinter,
  PhReceipt,
  PhScales,
  PhShieldCheck,
  PhSpeakerHigh,
  PhSpeakerSlash,
  PhSparkle,
  PhTruck,
  PhWarningOctagon,
  PhWaveform,
} from '@phosphor-icons/vue'
import {
  SAMPLE_UTTERANCE_CHIPS,
  SEEDED_ITEMS,
  SEEDED_PARTIES,
  SELLER_COMPANY,
  type SampleUtteranceChip,
} from './data/masterData'
import { formatIndianCurrency, computeGstinCheckDigit } from './engine/normalizer'
import {
  computeGstBreakdown,
  createEmptyDraft,
  processVoiceTurn,
  type DocMode,
  type LedgerEntry,
  type NormalizedTokenBadge,
  type TransactionDraft,
  type VoiceHudState,
} from './engine/orchestrator'
import {
  createSyntheticAuditAudioEvidence,
  playEarcon,
  speakReadback,
  startLiveMicCapture,
  type LiveMicCaptureHandle,
} from './engine/audio'
import {
  clearPersistedLedger,
  loadPersistedLedger,
  savePersistedLedger,
} from './engine/storage'
import PrintableSlipModal from './components/PrintableSlipModal.vue'

const activeLang = ref<'en-IN' | 'bn-IN' | 'hi-IN'>('en-IN')
const ttsMuted = ref(false)
const hudState = ref<VoiceHudState>('IDLE')
const draft = ref<TransactionDraft>(createEmptyDraft('INVOICE'))
const rawTranscript = ref('')
const interimTranscript = ref('')
const systemReadback = ref(
  'Tap Push-to-Talk (or press Space) and speak a GST Invoice or Weighbridge GRN in Indian English, Bengali, or Hinglish.',
)
const tokenBadges = ref<NormalizedTokenBadge[]>([])
const manualUtterance = ref('')
const showMasterCatalog = ref(false)
const copiedHashId = ref<string | null>(null)
const playingEntryId = ref<string | null>(null)
const activeSlipEntry = ref<LedgerEntry | null>(null)
const speechApiSupported = ref(false)

const waveformBars = ref<number[]>(Array.from({ length: 24 }, (_, i) => 14 + ((i * 7) % 18)))
const lastAudioEvidence = ref<{ audioUrl: string; durationSec: number; sha256Hash: string } | null>(
  null,
)

const ledgerEntries = ref<LedgerEntry[]>([])
let activePlayer: HTMLAudioElement | null = null
let activeRecognition: SpeechRecognition | null = null
let activeMicHandle: LiveMicCaptureHandle | null = null
let invoiceSeq = 1042
let grnSeq = 409

const HUD_STEPS: Array<{ id: VoiceHudState; step: string; label: string }> = [
  { id: 'IDLE', step: '01', label: 'Idle Ready' },
  { id: 'LISTENING', step: '02', label: 'Listening (80Hz HPF)' },
  { id: 'SLOT_PROMPTING', step: '03', label: 'Slot Prompting' },
  { id: 'REVIEW_CONFIRM', step: '04', label: 'Review & Confirm' },
]

const taxBreakdown = computed(() => computeGstBreakdown(draft.value))

const hasValidationError = computed(
  () =>
    draft.value.gstinValid === false ||
    Boolean(draft.value.weightError) ||
    draft.value.vehicleValid === false,
)

const activeRemarks = computed(() =>
  draft.value.remarksLang === 'BN'
    ? draft.value.remarksBn || 'কোনো মন্তব্য নেই (গেট ভয়েস এন্ট্রি)'
    : draft.value.remarksEn || 'Speak transaction details to populate gate remarks automatically.',
)

function getSlotStatus(
  slotKey: string,
  hasValue: boolean,
  hasError = false,
): 'error' | 'verified' | 'missing' | 'idle' {
  if (hasError) return 'error'
  if (hasValue || draft.value.filledSlots.includes(slotKey)) return 'verified'
  if (hudState.value === 'SLOT_PROMPTING' || draft.value.filledSlots.length > 0) return 'missing'
  return 'idle'
}

function slotCardClasses(status: 'error' | 'verified' | 'missing' | 'idle'): string {
  switch (status) {
    case 'error':
      return 'border-rose-500/80 bg-rose-950/25 ring-1 ring-rose-500/40'
    case 'verified':
      return 'border-emerald-500/60 bg-emerald-950/20'
    case 'missing':
      return 'border-amber-500/70 bg-amber-950/20'
    default:
      return 'border-stone-800 bg-stone-900/70'
  }
}

async function hydrateOrSeedLedger() {
  const persisted = await loadPersistedLedger()
  if (persisted && persisted.length > 0) {
    ledgerEntries.value = persisted
    invoiceSeq = 1041 + persisted.filter((e) => e.mode === 'INVOICE').length
    grnSeq = 409 + persisted.filter((e) => e.mode === 'GRN').length
    return
  }
  await resetDemoLedger()
}

async function resetDemoLedger() {
  activePlayer?.pause()
  playingEntryId.value = null
  await clearPersistedLedger()
  invoiceSeq = 1041
  grnSeq = 409
  const sampleSeed =
    'Create GST invoice for Riya Traders Kolkata, 30 bags OPC cement at 390 rupees, truck WB 19 G 2204'
  const evidence = await createSyntheticAuditAudioEvidence(sampleSeed)
  ledgerEntries.value = [
    {
      id: 'seed-1',
      docNumber: 'INV-26-1041',
      mode: 'INVOICE',
      partyName: 'Riya Traders',
      partyCity: 'Kolkata (WB-19)',
      gstin: SEEDED_PARTIES[0]!.gstin,
      itemName: 'OPC 53 Cement',
      hsn: '2523',
      qtyLabel: '30 bags',
      rate: 390,
      taxSplitLabel: '14% CGST + 14% SGST',
      taxableValue: 11700,
      totalTax: 3276,
      grandTotal: 14976,
      vehicleNo: 'WB-19-G-2204',
      remarks: 'Gate voice entry verified: 30 bags OPC 53 Cement (Riya Traders) via WB-19-G-2204',
      rawTranscript: sampleSeed,
      timestampIso: new Date(Date.now() - 14 * 60_000).toISOString(),
      timestampDisplay: '14 mins ago',
      audioUrl: evidence.audioUrl,
      audioDurationSec: evidence.durationSec,
      sha256Hash: evidence.sha256Hash,
    },
  ]
  await savePersistedLedger(ledgerEntries.value)
}

async function commitCurrentDraft() {
  const d = draft.value
  const tax = taxBreakdown.value
  const evidence =
    lastAudioEvidence.value ??
    (await createSyntheticAuditAudioEvidence(rawTranscript.value || `${d.partyName}-${Date.now()}`))

  const docNumber = d.mode === 'GRN' ? `GRN-26-0${++grnSeq}` : `INV-26-${++invoiceSeq}`
  const qtyVal = d.mode === 'GRN' ? d.netWeight ?? 0 : d.quantity ?? 0
  const taxSplitLabel = tax.isIntraState
    ? `${tax.cgstRate}% CGST + ${tax.sgstRate}% SGST`
    : `${tax.igstRate}% IGST`
  const totalTax = Math.round((tax.cgstAmount + tax.sgstAmount + tax.igstAmount) * 100) / 100

  const entry: LedgerEntry = {
    id: `led-${Date.now()}`,
    docNumber,
    mode: d.mode,
    partyName: d.partyName,
    partyCity: `${d.partyCity} (${d.partyStateCode})`,
    gstin: d.gstin,
    itemName: d.itemName,
    hsn: d.hsn,
    qtyLabel:
      d.mode === 'GRN' && d.grossWeight && d.tareWeight
        ? `${qtyVal} ${d.unit} (${d.grossWeight}G - ${d.tareWeight}T)`
        : `${qtyVal} ${d.unit}`,
    rate: d.rate ?? 0,
    taxSplitLabel,
    taxableValue: tax.taxableValue,
    totalTax,
    grandTotal: tax.grandTotal,
    vehicleNo: d.vehicleNo,
    remarks: d.remarksLang === 'BN' && d.remarksBn ? d.remarksBn : d.remarksEn,
    rawTranscript: rawTranscript.value,
    timestampIso: new Date().toISOString(),
    timestampDisplay: new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    audioUrl: evidence.audioUrl,
    audioDurationSec: evidence.durationSec,
    sha256Hash: evidence.sha256Hash,
  }

  ledgerEntries.value = [entry, ...ledgerEntries.value]
  await savePersistedLedger(ledgerEntries.value)
  lastAudioEvidence.value = null
  playEarcon('success')
  const msg = `${docNumber} committed for ${d.partyName}. SHA-256 voice evidence chained.`
  systemReadback.value = msg
  speakReadback(msg, activeLang.value, ttsMuted.value)
  draft.value = createEmptyDraft(d.mode)
  hudState.value = 'IDLE'
}

async function handleRecognizedUtterance(
  utterance: string,
  opts?: { simulateNoise?: boolean; utteranceBn?: string; syntheticAudio?: boolean },
) {
  rawTranscript.value = utterance
  interimTranscript.value = ''

  if (opts?.syntheticAudio && !opts.simulateNoise) {
    lastAudioEvidence.value = await createSyntheticAuditAudioEvidence(`${utterance}-${Date.now()}`)
  }

  const outcome = processVoiceTurn(hudState.value, draft.value, utterance, {
    simulateNoise: opts?.simulateNoise,
    utteranceBn: opts?.utteranceBn,
  })

  draft.value = outcome.draft
  tokenBadges.value = outcome.tokens

  if (outcome.shouldCommit) {
    await commitCurrentDraft()
    return
  }

  hudState.value = outcome.nextState
  systemReadback.value = outcome.spokenResponse
  playEarcon(outcome.earcon)
  speakReadback(outcome.spokenResponse, activeLang.value, ttsMuted.value)
}

async function runSampleChip(chip: SampleUtteranceChip) {
  if (hudState.value === 'LISTENING') {
    await stopListeningSession()
  }
  activeLang.value = chip.lang
  if (chip.utteranceBn) {
    draft.value.remarksLang = 'BN'
  }
  await handleRecognizedUtterance(chip.utterance, {
    simulateNoise: chip.simulateNoise,
    utteranceBn: chip.utteranceBn,
    syntheticAudio: true,
  })
}

async function submitManualUtterance() {
  const text = manualUtterance.value.trim()
  if (!text) return
  manualUtterance.value = ''
  await handleRecognizedUtterance(text, { syntheticAudio: true })
}

async function runTargetedQuickReply(replyText: string) {
  await handleRecognizedUtterance(replyText, { syntheticAudio: true })
}

function getValidGstinEndingRepair(): string {
  const g = draft.value.gstin
  if (g.length >= 14) {
    const prefix14 = g.slice(0, 14)
    const check = computeGstinCheckDigit(prefix14)
    return `${g.slice(12, 14)}${check}`
  }
  return '1Z5'
}

async function togglePushToTalk() {
  if (hudState.value === 'LISTENING') {
    await stopListeningSession()
    return
  }

  const SpeechRec =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : undefined

  if (!SpeechRec) {
    playEarcon('warning')
    systemReadback.value =
      'Browser SpeechRecognition API unavailable here — use the 1-click Gate Voice Chips or Type/Simulate bar below.'
    return
  }

  playEarcon('start')
  const previousState = hudState.value
  hudState.value = 'LISTENING'
  interimTranscript.value = ''
  systemReadback.value = `Listening in ${activeLang.value}... Speak naturally, then tap Stop or press Space.`

  activeMicHandle = await startLiveMicCapture((bars) => {
    waveformBars.value = bars
  })

  const recognition = new SpeechRec()
  recognition.lang = activeLang.value
  recognition.interimResults = true
  recognition.continuous = false
  recognition.maxAlternatives = 1

  let finalCaptured = ''

  recognition.onresult = (event: SpeechRecognitionEvent) => {
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i]
      if (!res?.[0]) continue
      if (res.isFinal) {
        finalCaptured += `${res[0].transcript} `
      } else {
        interim += res[0].transcript
      }
    }
    interimTranscript.value = interim.trim()
  }

  recognition.onerror = async () => {
    const clip = await activeMicHandle?.stop()
    activeMicHandle = null
    activeRecognition = null
    resetWaveform()
    hudState.value = previousState
    await handleRecognizedUtterance('', { simulateNoise: true })
    if (clip) lastAudioEvidence.value = clip
  }

  recognition.onend = async () => {
    const clip = await activeMicHandle?.stop()
    activeMicHandle = null
    activeRecognition = null
    resetWaveform()
    if (clip) {
      lastAudioEvidence.value = clip
    }
    const cleanFinal = (finalCaptured || interimTranscript.value).trim()
    if (cleanFinal) {
      // Restore logical state before processing turn so REVIEW_CONFIRM / SLOT_PROMPTING transitions work
      hudState.value = previousState
      await handleRecognizedUtterance(cleanFinal)
    } else if (hudState.value === 'LISTENING') {
      hudState.value = previousState
      await handleRecognizedUtterance('', { simulateNoise: true })
    }
  }

  activeRecognition = recognition
  recognition.start()
}

async function stopListeningSession() {
  if (activeRecognition) {
    activeRecognition.stop()
  }
}

function resetWaveform() {
  waveformBars.value = Array.from({ length: 24 }, (_, i) => 14 + ((i * 7) % 18))
}

function switchDocMode(mode: DocMode) {
  if (draft.value.mode === mode) return
  draft.value.mode = mode
  draft.value.unit = mode === 'GRN' ? 'tonne' : draft.value.unit || 'bags'
}

function handleTabKeydown(ev: KeyboardEvent) {
  if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
    ev.preventDefault()
    const nextMode: DocMode = draft.value.mode === 'INVOICE' ? 'GRN' : 'INVOICE'
    switchDocMode(nextMode)
    const nextBtnId = nextMode === 'INVOICE' ? 'tab-invoice' : 'tab-grn'
    document.getElementById(nextBtnId)?.focus()
  }
}

function clearDraft() {
  draft.value = createEmptyDraft(draft.value.mode)
  hudState.value = 'IDLE'
  rawTranscript.value = ''
  tokenBadges.value = []
  systemReadback.value = 'Draft cleared. Ready for next gate voice command.'
  playEarcon('prompt')
}

function togglePlayEvidence(entry: LedgerEntry) {
  if (playingEntryId.value === entry.id) {
    activePlayer?.pause()
    playingEntryId.value = null
    return
  }
  activePlayer?.pause()
  const audio = new Audio(entry.audioUrl)
  activePlayer = audio
  playingEntryId.value = entry.id
  audio.onended = () => {
    playingEntryId.value = null
  }
  void audio.play()
}

async function copySha256(entry: LedgerEntry) {
  try {
    await navigator.clipboard.writeText(entry.sha256Hash)
    copiedHashId.value = entry.id
    setTimeout(() => {
      if (copiedHashId.value === entry.id) copiedHashId.value = null
    }, 1800)
  } catch {
    // Ignore clipboard permission restrictions
  }
}

function onGlobalKeydown(ev: KeyboardEvent) {
  const tag = (ev.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

  if (ev.code === 'Space') {
    ev.preventDefault()
    void togglePushToTalk()
  } else if (ev.key === 'Enter' && hudState.value === 'REVIEW_CONFIRM' && !hasValidationError.value) {
    ev.preventDefault()
    void commitCurrentDraft()
  }
}

onMounted(() => {
  speechApiSupported.value = Boolean(
    typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition),
  )
  void hydrateOrSeedLedger()
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  activePlayer?.pause()
  activeRecognition?.abort()
})
</script>

<template>
  <div class="min-h-[100dvh] bg-stone-950 text-stone-100 flex flex-col">
    <!-- Top Industrial Header Bar -->
    <header class="border-b border-stone-800 bg-stone-900/90 backdrop-blur-sm">
      <div class="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg bg-amber-500 text-stone-950 flex items-center justify-center font-black tracking-tighter text-lg">
            AV
          </div>
          <div>
            <div class="flex items-center gap-2">
              <h1 class="text-base sm:text-lg font-bold tracking-tight text-stone-100">
                Arthanir Voice
              </h1>
              <span class="text-[11px] font-mono-tabular uppercase px-2 py-0.5 rounded bg-stone-800 text-amber-400 border border-stone-700">
                Gate &amp; Godown Studio
              </span>
            </div>
            <p class="text-xs text-stone-400 font-mono-tabular">
              {{ SELLER_COMPANY.location }} • Seller State {{ SELLER_COMPANY.stateCode }} ({{ SELLER_COMPANY.stateName }}) • GSTIN {{ SELLER_COMPANY.gstin }}
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Language Selector -->
          <div
            class="inline-flex rounded-lg border border-stone-800 bg-stone-950 p-0.5"
            role="group"
            aria-label="Speech recognition language"
          >
            <button
              type="button"
              class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer"
              :class="activeLang === 'en-IN' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400 hover:text-stone-200'"
              @click="activeLang = 'en-IN'"
            >
              en-IN English
            </button>
            <button
              type="button"
              class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer"
              :class="activeLang === 'bn-IN' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400 hover:text-stone-200'"
              @click="activeLang = 'bn-IN'"
            >
              bn-IN বাংলা / Benglish
            </button>
            <button
              type="button"
              class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer"
              :class="activeLang === 'hi-IN' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400 hover:text-stone-200'"
              @click="activeLang = 'hi-IN'"
            >
              hi-IN Hinglish
            </button>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-800 bg-stone-950 text-xs text-stone-300 hover:border-stone-700 cursor-pointer"
            @click="ttsMuted = !ttsMuted"
          >
            <PhSpeakerSlash v-if="ttsMuted" :size="15" class="text-rose-400" />
            <PhSpeakerHigh v-else :size="15" class="text-emerald-400" />
            <span>{{ ttsMuted ? 'TTS Muted' : 'TTS Readback On' }}</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-800 bg-stone-950 text-xs text-stone-300 hover:border-stone-700 cursor-pointer"
            @click="showMasterCatalog = !showMasterCatalog"
          >
            <PhShieldCheck :size="15" class="text-amber-400" />
            <span>{{ showMasterCatalog ? 'Hide Master Data' : 'Seeded GSTIN & HSN Data' }}</span>
          </button>
        </div>
      </div>
    </header>

    <main class="max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 flex flex-col gap-5">
      <!-- Collapsible Seeded Master Catalog Drawer -->
      <section
        v-if="showMasterCatalog"
        class="rounded-xl border border-stone-800 bg-stone-900/90 p-4 grid grid-cols-1 lg:grid-cols-2 gap-4"
        aria-label="Seeded master data for voice testing"
      >
        <div>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2">
            Seeded Parties (Intra-State WB-19 vs Inter-State JH-20 / OD-21)
          </h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="p in SEEDED_PARTIES"
              :key="p.id"
              class="rounded-lg border border-stone-800 bg-stone-950 p-2.5 text-xs"
            >
              <div class="font-semibold text-stone-100">{{ p.name }} — {{ p.city }}</div>
              <div class="text-stone-400">{{ p.nameBn }}</div>
              <div class="font-mono-tabular text-[11px] text-emerald-400 mt-1">
                GSTIN: {{ p.gstin }} ({{ p.stateCode === '19' ? 'CGST+SGST' : 'IGST' }})
              </div>
            </div>
          </div>
        </div>
        <div>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2">
            Seeded Industrial Materials &amp; Statutory HSN Rates
          </h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div
              v-for="item in SEEDED_ITEMS"
              :key="item.id"
              class="rounded-lg border border-stone-800 bg-stone-950 p-2.5 text-xs"
            >
              <div class="font-semibold text-stone-100">{{ item.name }}</div>
              <div class="text-stone-400">{{ item.nameBn }}</div>
              <div class="font-mono-tabular text-[11px] text-amber-300 mt-1">
                HSN {{ item.hsn }} • {{ item.gstRate }}% GST • Ref ₹{{ item.defaultRate.toLocaleString('en-IN') }}/{{ item.unit }}
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- TOP ZONE: 4-Stage Voice HUD -->
      <section
        class="rounded-2xl border bg-stone-900/95 p-4 sm:p-5 transition-colors"
        :class="{
          'border-amber-500/80 ring-1 ring-amber-500/30': hudState === 'LISTENING' || hudState === 'SLOT_PROMPTING',
          'border-emerald-500/80 ring-1 ring-emerald-500/30': hudState === 'REVIEW_CONFIRM',
          'border-stone-800': hudState === 'IDLE',
        }"
        aria-label="4-Stage Voice HUD"
      >
        <!-- 4-State Machine Pipeline Strip -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          <div
            v-for="st in HUD_STEPS"
            :key="st.id"
            class="rounded-lg px-3 py-2 border text-xs flex items-center justify-between transition-colors"
            :class="
              hudState === st.id
                ? st.id === 'REVIEW_CONFIRM'
                  ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300 font-semibold'
                  : 'border-amber-500 bg-amber-950/40 text-amber-300 font-semibold'
                : 'border-stone-800 bg-stone-950/60 text-stone-500'
            "
          >
            <span>{{ st.label }}</span>
            <span class="font-mono-tabular text-[11px]">{{ st.step }}</span>
          </div>
        </div>

        <!-- Primary PTT + Waveform + Spoken Readback Row -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <!-- Tactile Push-to-Talk Button -->
          <div class="lg:col-span-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              class="flex-1 min-h-[68px] rounded-xl px-4 py-3 font-semibold text-sm flex items-center justify-center gap-3 transition-all cursor-pointer border"
              :class="
                hudState === 'LISTENING'
                  ? 'bg-rose-500 hover:bg-rose-400 text-stone-950 border-rose-300'
                  : 'bg-amber-500 hover:bg-amber-400 text-stone-950 border-amber-300'
              "
              @click="togglePushToTalk"
            >
              <PhMicrophone :size="24" weight="fill" />
              <div class="text-left">
                <div class="font-bold leading-tight">
                  {{ hudState === 'LISTENING' ? 'Listening... Tap to Stop' : 'Push-to-Talk (Space)' }}
                </div>
                <div class="text-[11px] opacity-80 font-mono-tabular">
                  {{ speechApiSupported ? `Live Mic • ${activeLang}` : 'Use Gate Chips / Simulator Below' }}
                </div>
              </div>
            </button>

            <!-- 24-Bar 80Hz High-Pass Waveform -->
            <div
              class="h-[68px] px-3 rounded-xl border border-stone-800 bg-stone-950 flex items-center justify-center gap-[3px] min-w-[136px]"
              aria-hidden="true"
            >
              <span
                v-for="(h, idx) in waveformBars"
                :key="idx"
                class="w-1 rounded-full transition-all duration-75"
                :class="hudState === 'LISTENING' ? 'bg-amber-400' : 'bg-stone-700'"
                :style="{ height: `${Math.max(16, Math.min(92, h))}%` }"
              />
            </div>
          </div>

          <!-- Spoken System Response + Raw Transcript + Normalized Tokens -->
          <div class="lg:col-span-8 rounded-xl border border-stone-800 bg-stone-950 p-3.5 flex flex-col gap-2">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-start gap-2">
                <PhWaveform :size="18" class="text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <div class="text-[11px] uppercase tracking-wider text-stone-400 font-mono-tabular">
                    What Arthanir Says Back
                  </div>
                  <p class="text-sm sm:text-base font-medium text-stone-100 leading-snug">
                    {{ systemReadback }}
                  </p>
                </div>
              </div>
              <button
                type="button"
                class="text-xs px-2.5 py-1 rounded border border-stone-800 text-stone-300 hover:border-stone-700 shrink-0 cursor-pointer"
                @click="speakReadback(systemReadback, activeLang, false)"
              >
                Replay
              </button>
            </div>

            <div
              v-if="rawTranscript || interimTranscript"
              class="pt-2 border-t border-stone-800/80 flex flex-wrap items-center gap-2 text-xs"
            >
              <span class="text-stone-400 font-mono-tabular">Heard:</span>
              <span class="text-stone-200 italic">"{{ interimTranscript || rawTranscript }}"</span>
            </div>

            <!-- Normalized Token Badges -->
            <div v-if="tokenBadges.length > 0" class="flex flex-wrap gap-1.5 pt-1">
              <span
                v-for="(tb, i) in tokenBadges"
                :key="i"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono-tabular border"
                :class="{
                  'border-emerald-500/50 bg-emerald-950/40 text-emerald-300': tb.status === 'ok',
                  'border-amber-500/50 bg-amber-950/40 text-amber-300': tb.status === 'warn',
                  'border-rose-500/60 bg-rose-950/40 text-rose-300': tb.status === 'error',
                }"
              >
                <span class="opacity-75">{{ tb.label }}:</span>
                <span class="font-semibold">{{ tb.value }}</span>
              </span>
            </div>

            <!-- Contextual Voice Disambiguation / Repair Action Strip -->
            <div
              v-if="draft.pendingSlot === 'PARTY_DISAMBIGUATION' && draft.ambiguousParties.length >= 2"
              class="mt-1 pt-2 border-t border-amber-500/30 flex flex-wrap items-center gap-2"
            >
              <span class="text-xs text-amber-300 font-medium">Close phonetic match — say or tap:</span>
              <button
                v-for="(cand, idx) in draft.ambiguousParties"
                :key="cand.id"
                type="button"
                class="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/60 text-xs text-amber-200 hover:bg-amber-500/25 font-medium cursor-pointer"
                @click="runTargetedQuickReply(String(idx + 1))"
              >
                [{{ idx + 1 }}] {{ cand.name }} • {{ cand.city }}
              </button>
            </div>

            <div
              v-else-if="draft.pendingSlot === 'VEHICLE'"
              class="mt-1 pt-2 border-t border-amber-500/30 flex flex-wrap items-center gap-2"
            >
              <span class="text-xs text-amber-300">Missing Truck Slot — speak or tap sample reply:</span>
              <button
                type="button"
                class="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/60 text-xs text-amber-200 hover:bg-amber-500/25 font-mono-tabular cursor-pointer"
                @click="runTargetedQuickReply('WB 73 E 1180')"
              >
                "WB 73 E 1180"
              </button>
            </div>

            <div
              v-else-if="draft.pendingSlot === 'GSTIN_REPAIR'"
              class="mt-1 pt-2 border-t border-rose-500/30 flex flex-wrap items-center gap-2"
            >
              <span class="text-xs text-rose-300">Modulo-36 Guardrail — speak last 3 chars or tap repair:</span>
              <button
                type="button"
                class="px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/60 text-xs text-rose-200 hover:bg-rose-500/25 font-mono-tabular cursor-pointer"
                @click="runTargetedQuickReply(getValidGstinEndingRepair())"
              >
                Speak Corrected Ending "{{ getValidGstinEndingRepair() }}"
              </button>
            </div>

            <div
              v-else-if="draft.pendingSlot === 'WEIGHT_REPAIR'"
              class="mt-1 pt-2 border-t border-rose-500/30 flex flex-wrap items-center gap-2"
            >
              <span class="text-xs text-rose-300">Tare &gt; Gross Guardrail — speak corrected tare weight:</span>
              <button
                type="button"
                class="px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/60 text-xs text-rose-200 hover:bg-rose-500/25 font-mono-tabular cursor-pointer"
                @click="runTargetedQuickReply('tare 6.5 tonne')"
              >
                Speak "tare 6.5 tonne"
              </button>
            </div>
          </div>
        </div>

        <!-- Sample Voice Utterance Chips (Mic-Free Judge Testing) + Custom Utterance Simulator -->
        <div class="mt-4 pt-3.5 border-t border-stone-800 flex flex-col gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-medium text-stone-400 inline-flex items-center gap-1.5">
              <PhSparkle :size="14" class="text-amber-400" />
              Mic-Free Gate Voice Simulator Chips (Click any scenario to test end-to-end):
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <button
              v-for="chip in SAMPLE_UTTERANCE_CHIPS"
              :key="chip.id"
              type="button"
              class="text-left rounded-lg border border-stone-800 bg-stone-950/90 hover:border-amber-500/60 hover:bg-stone-900 px-3 py-2 transition-colors cursor-pointer"
              @click="runSampleChip(chip)"
            >
              <div class="text-[10px] font-mono-tabular uppercase tracking-wider text-amber-400">
                {{ chip.badge }}
              </div>
              <div class="text-xs font-medium text-stone-200 truncate mt-0.5">
                {{ chip.label }}
              </div>
            </button>
          </div>

          <!-- Custom Spoken Sentence Simulator Input -->
          <form class="flex flex-col sm:flex-row gap-2" @submit.prevent="submitManualUtterance">
            <div class="relative flex-1">
              <PhKeyboard :size="16" class="text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                v-model="manualUtterance"
                type="text"
                aria-label="Simulate spoken command by text"
                placeholder='Or type any spoken phrase (e.g. "Change quantity to 60 bags", "Approve", "Create invoice for Kaveri Hardware 10 tonne river sand at 1450 truck OD 02 AB 5501")'
                class="w-full rounded-lg border border-stone-800 bg-stone-950 pl-9 pr-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <button
              type="submit"
              class="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-100 shrink-0 cursor-pointer"
            >
              Simulate Utterance
            </button>
          </form>
        </div>
      </section>

      <!-- CENTER ZONE: Split Draft Workspace + Live GST Breakdown -->
      <section class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- Left 8 Cols: Structured Draft Card with Accessible Tabs -->
        <div class="lg:col-span-8 rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden">
          <div class="border-b border-stone-800 px-4 sm:px-5 flex flex-wrap items-center justify-between gap-2 bg-stone-950/50">
            <div
              role="tablist"
              aria-label="Transaction document type"
              class="flex items-center gap-1 overflow-x-auto"
              @keydown="handleTabKeydown"
            >
              <button
                id="tab-invoice"
                type="button"
                role="tab"
                :aria-selected="draft.mode === 'INVOICE'"
                :tabindex="draft.mode === 'INVOICE' ? 0 : -1"
                class="px-4 py-3 text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer text-stone-400 hover:text-stone-200"
                @click="switchDocMode('INVOICE')"
              >
                <PhReceipt :size="17" />
                <span>GST Dispatch Invoice</span>
              </button>
              <button
                id="tab-grn"
                type="button"
                role="tab"
                :aria-selected="draft.mode === 'GRN'"
                :tabindex="draft.mode === 'GRN' ? 0 : -1"
                class="px-4 py-3 text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer text-stone-400 hover:text-stone-200"
                @click="switchDocMode('GRN')"
              >
                <PhScales :size="17" />
                <span>Weighbridge GRN</span>
              </button>
            </div>

            <div class="flex items-center gap-3 py-2 text-xs">
              <span class="inline-flex items-center gap-1 text-emerald-400">
                <span class="w-2 h-2 rounded-full bg-emerald-400" /> Voice Verified
              </span>
              <span class="inline-flex items-center gap-1 text-amber-400">
                <span class="w-2 h-2 rounded-full bg-amber-400" /> Missing Slot
              </span>
              <span class="inline-flex items-center gap-1 text-rose-400">
                <span class="w-2 h-2 rounded-full bg-rose-400" /> Guardrail Error
              </span>
            </div>
          </div>

          <div
            role="tabpanel"
            :aria-labelledby="draft.mode === 'INVOICE' ? 'tab-invoice' : 'tab-grn'"
          >
            <div class="p-4 sm:p-5 flex flex-col gap-4">
              <!-- Slot Grid -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <!-- Slot 1: Party / Supplier -->
                <div
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('party', Boolean(draft.partyName), draft.ambiguousParties.length > 0))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>{{ draft.mode === 'GRN' ? 'Supplier Party' : 'Customer Party' }}</span>
                    <span v-if="draft.partyName" class="text-emerald-400 font-semibold">VERIFIED</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-sm font-semibold text-stone-100">
                    {{ draft.partyName || 'Awaiting spoken party name...' }}
                  </div>
                  <div v-if="draft.partyCity" class="text-xs text-stone-400 mt-0.5">
                    {{ draft.partyCity }}, {{ draft.partyStateName }} (State {{ draft.partyStateCode }})
                  </div>
                </div>

                <!-- Slot 2: 15-Char Statutory GSTIN -->
                <div
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('gstin', Boolean(draft.gstin && draft.gstinValid !== false), draft.gstinValid === false))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>15-Char Statutory GSTIN</span>
                    <span v-if="draft.gstinValid === false" class="text-rose-400 font-semibold">MOD-36 ERROR</span>
                    <span v-else-if="draft.gstin" class="text-emerald-400 font-semibold">MOD-36 OK ✓</span>
                    <span v-else class="text-stone-500">AUTO / SPOKEN</span>
                  </div>
                  <div class="mt-1 text-sm font-mono-tabular font-semibold text-stone-100">
                    {{ draft.gstin || 'Auto-derived or speak GSTIN...' }}
                  </div>
                  <div v-if="draft.gstinError" class="text-xs text-rose-300 mt-1">
                    {{ draft.gstinError }}
                  </div>
                </div>

                <!-- Slot 3: Material / Item + HSN -->
                <div
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('item', Boolean(draft.itemName)))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>Material &amp; Statutory HSN</span>
                    <span v-if="draft.itemName" class="text-emerald-400 font-semibold">HSN {{ draft.hsn }} • {{ draft.gstRate }}%</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-sm font-semibold text-stone-100">
                    {{ draft.itemName || 'Awaiting spoken item (Cement, TMT, Sand, Wire)...' }}
                  </div>
                  <div v-if="draft.itemNameBn" class="text-xs text-stone-400 mt-0.5">
                    {{ draft.itemNameBn }}
                  </div>
                </div>

                <!-- Slot 4: Quantity (Invoice) OR Gross/Tare/Net Weights (GRN) -->
                <div
                  v-if="draft.mode === 'INVOICE'"
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('quantity', draft.quantity !== null && draft.quantity > 0))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>Dispatch Quantity</span>
                    <span v-if="draft.quantity" class="text-emerald-400 font-semibold">VERIFIED</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-base font-mono-tabular font-bold text-stone-100">
                    {{ draft.quantity !== null ? `${draft.quantity} ${draft.unit}` : 'Awaiting spoken quantity...' }}
                  </div>
                </div>

                <div
                  v-else
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('netWeight', draft.netWeight !== null && draft.netWeight > 0, Boolean(draft.weightError)))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>Weighbridge Gross / Tare / Net</span>
                    <span v-if="draft.weightError" class="text-rose-400 font-semibold">TARE &gt;= GROSS</span>
                    <span v-else-if="draft.netWeight" class="text-emerald-400 font-semibold">NET VERIFIED</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-sm font-mono-tabular font-bold text-stone-100">
                    <template v-if="draft.grossWeight !== null && draft.tareWeight !== null && !draft.weightError">
                      Net {{ draft.netWeight }} {{ draft.unit }} ({{ draft.grossWeight }}G − {{ draft.tareWeight }}T)
                    </template>
                    <template v-else-if="draft.netWeight !== null">
                      Net {{ draft.netWeight }} {{ draft.unit }}
                    </template>
                    <template v-else>
                      Awaiting gross/tare or net weight...
                    </template>
                  </div>
                  <div v-if="draft.weightError" class="text-xs text-rose-300 mt-1">
                    {{ draft.weightError }}
                  </div>
                </div>

                <!-- Slot 5: Unit Rate -->
                <div
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('rate', draft.rate !== null && draft.rate > 0))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>Unit Rate (INR)</span>
                    <span v-if="draft.rate" class="text-emerald-400 font-semibold">VERIFIED</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-base font-mono-tabular font-bold text-stone-100">
                    {{ draft.rate !== null ? `₹${draft.rate.toLocaleString('en-IN')} / ${draft.unit}` : 'Awaiting unit rate...' }}
                  </div>
                </div>

                <!-- Slot 6: Truck / RTO Vehicle Number -->
                <div
                  class="rounded-xl border p-3.5 transition-colors"
                  :class="slotCardClasses(getSlotStatus('vehicle', Boolean(draft.vehicleNo && draft.vehicleValid !== false), draft.vehicleValid === false))"
                >
                  <div class="flex items-center justify-between text-[11px] font-mono-tabular uppercase text-stone-400">
                    <span>Truck RTO / Gate Challan</span>
                    <span v-if="draft.vehicleValid === false" class="text-rose-400 font-semibold">RTO FORMAT</span>
                    <span v-else-if="draft.vehicleNo" class="text-emerald-400 font-semibold">RTO OK ✓</span>
                    <span v-else class="text-amber-400">REQUIRED</span>
                  </div>
                  <div class="mt-1 text-sm font-mono-tabular font-bold text-stone-100 flex items-center gap-2">
                    <PhTruck :size="16" class="text-stone-400" />
                    <span>{{ draft.vehicleNo || 'Awaiting truck RTO number...' }}</span>
                  </div>
                  <div v-if="draft.vehicleError" class="text-xs text-rose-300 mt-1">
                    {{ draft.vehicleError }}
                  </div>
                </div>
              </div>

              <!-- Bilingual [English | বাংলা] Gate Remarks Bar -->
              <div class="rounded-xl border border-stone-800 bg-stone-950/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div class="text-[11px] font-mono-tabular uppercase text-stone-400">
                    Gate Narration / Statutory Remarks
                  </div>
                  <p class="text-xs text-stone-200 mt-0.5">
                    {{ activeRemarks }}
                  </p>
                </div>
                <div class="inline-flex rounded-lg border border-stone-800 bg-stone-900 p-0.5 shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    class="px-2.5 py-1 text-xs rounded-md cursor-pointer"
                    :class="draft.remarksLang === 'EN' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400'"
                    @click="draft.remarksLang = 'EN'"
                  >
                    English
                  </button>
                  <button
                    type="button"
                    class="px-2.5 py-1 text-xs rounded-md cursor-pointer"
                    :class="draft.remarksLang === 'BN' ? 'bg-amber-500 text-stone-950 font-semibold' : 'text-stone-400'"
                    @click="draft.remarksLang = 'BN'"
                  >
                    বাংলা
                  </button>
                </div>
              </div>

              <!-- Action Bar -->
              <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-800 bg-stone-950 text-xs font-medium text-stone-300 hover:border-stone-700 cursor-pointer"
                  @click="clearDraft"
                >
                  <PhArrowCounterClockwise :size="15" />
                  <span>Reset Draft</span>
                </button>

                <div class="flex flex-wrap items-center gap-2">
                  <span v-if="hudState === 'REVIEW_CONFIRM'" class="text-xs text-stone-400">
                    Say <strong class="text-emerald-300">"Approve"</strong> / <strong class="text-emerald-300">"Thik ache"</strong> or edit in-place
                  </span>
                  <button
                    type="button"
                    :disabled="hudState !== 'REVIEW_CONFIRM' || hasValidationError"
                    class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all"
                    :class="
                      hudState === 'REVIEW_CONFIRM' && !hasValidationError
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-stone-950 cursor-pointer'
                        : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                    "
                    @click="commitCurrentDraft"
                  >
                    <PhCheckCircle :size="18" weight="fill" />
                    <span>Approve &amp; Commit (Enter)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Right 4 Cols: Live Paise-Exact INR GST Tax Breakdown -->
        <aside class="lg:col-span-4 rounded-2xl border border-stone-800 bg-stone-900/90 p-4 sm:p-5 flex flex-col gap-4">
          <div class="flex items-center justify-between border-b border-stone-800 pb-3">
            <div>
              <h2 class="text-sm font-bold text-stone-100">Live GST Calculation</h2>
              <p class="text-xs text-stone-400">
                {{
                  taxBreakdown.isIntraState
                    ? `Intra-State Supply (WB-${SELLER_COMPANY.stateCode} -> WB-${draft.partyStateCode})`
                    : `Inter-State Supply (WB-${SELLER_COMPANY.stateCode} -> ${draft.partyStateName}-${draft.partyStateCode})`
                }}
              </p>
            </div>
            <span
              class="px-2.5 py-1 rounded text-xs font-mono-tabular font-semibold"
              :class="
                taxBreakdown.isIntraState
                  ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/40'
                  : 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
              "
            >
              {{ taxBreakdown.isIntraState ? 'CGST + SGST' : 'IGST' }}
            </span>
          </div>

          <dl class="flex flex-col gap-2.5 text-sm font-mono-tabular">
            <div class="flex items-center justify-between text-stone-300">
              <dt>Taxable Value</dt>
              <dd>{{ formatIndianCurrency(taxBreakdown.taxableValue) }}</dd>
            </div>

            <template v-if="taxBreakdown.isIntraState">
              <div class="flex items-center justify-between text-stone-400 text-xs">
                <dt>CGST ({{ taxBreakdown.cgstRate }}%)</dt>
                <dd>{{ formatIndianCurrency(taxBreakdown.cgstAmount) }}</dd>
              </div>
              <div class="flex items-center justify-between text-stone-400 text-xs">
                <dt>SGST ({{ taxBreakdown.sgstRate }}%)</dt>
                <dd>{{ formatIndianCurrency(taxBreakdown.sgstAmount) }}</dd>
              </div>
            </template>
            <template v-else>
              <div class="flex items-center justify-between text-stone-400 text-xs">
                <dt>IGST ({{ taxBreakdown.igstRate }}%)</dt>
                <dd>{{ formatIndianCurrency(taxBreakdown.igstAmount) }}</dd>
              </div>
            </template>

            <div class="pt-3 border-t border-stone-800 flex items-baseline justify-between">
              <dt class="text-xs uppercase tracking-wider text-stone-400 font-sans font-semibold">
                Grand Total (INR)
              </dt>
              <dd class="text-2xl font-bold text-amber-400">
                {{ formatIndianCurrency(taxBreakdown.grandTotal) }}
              </dd>
            </div>
          </dl>

          <div class="rounded-xl border border-stone-800 bg-stone-950 p-3 text-xs text-stone-400 space-y-1.5">
            <div class="font-semibold text-stone-200 flex items-center gap-1.5">
              <PhWarningOctagon :size="15" class="text-amber-400" />
              <span>Zero Auto-Submit Statutory Safety</span>
            </div>
            <p class="leading-relaxed">
              Voice utterances populate and validate fields deterministically (Modulo-36 GSTIN, RTO mask, Gross &gt; Tare) but never mutate the ledger until explicit spoken or Enter confirmation.
            </p>
          </div>
        </aside>
      </section>

      <!-- BOTTOM ZONE: Statutory Audit Ledger & SHA-256 Voice Evidence -->
      <section class="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden">
        <div class="px-4 sm:px-5 py-3.5 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="ledger-table-caption" class="text-sm font-bold text-stone-100">
              Committed Statutory Ledger &amp; SHA-256 Voice Audit Trail
            </h2>
            <p class="text-xs text-stone-400">
              Persisted locally in IndexedDB — chains a playable voice clip, Web Crypto SHA-256 digest, and printable Gate Pass.
            </p>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-xs font-mono-tabular text-stone-400">
              {{ ledgerEntries.length }} Verified Record{{ ledgerEntries.length === 1 ? '' : 's' }}
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-800 bg-stone-950 text-xs text-stone-300 hover:border-stone-700 cursor-pointer"
              @click="resetDemoLedger"
            >
              <PhArrowCounterClockwise :size="13" />
              <span>Reset Ledger</span>
            </button>
          </div>
        </div>

        <div
          tabindex="0"
          role="region"
          aria-labelledby="ledger-table-caption"
          class="ledger-table-wrapper"
        >
          <table class="ledger-table text-left text-xs">
            <thead class="bg-stone-950 text-stone-400 uppercase font-mono-tabular text-[11px]">
              <tr>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Doc No</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Party &amp; GSTIN</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Material &amp; Qty</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Vehicle RTO</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">GST Split</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Grand Total</th>
                <th scope="col" class="px-4 py-3 border-b border-stone-800">Voice Evidence &amp; SHA-256</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-800/80">
              <tr
                v-for="row in ledgerEntries"
                :key="row.id"
                class="hover:bg-stone-800/30 transition-colors"
              >
                <th scope="row" class="px-4 py-3 font-mono-tabular font-semibold text-stone-100 whitespace-nowrap">
                  <div class="flex items-center gap-2">
                    <span
                      class="px-1.5 py-0.5 rounded text-[10px]"
                      :class="
                        row.mode === 'GRN'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      "
                    >
                      {{ row.mode }}
                    </span>
                    <span>{{ row.docNumber }}</span>
                  </div>
                  <div class="text-[11px] font-normal text-stone-500 mt-0.5">
                    {{ row.timestampDisplay }}
                  </div>
                </th>

                <td class="px-4 py-3 whitespace-nowrap">
                  <div class="font-medium text-stone-100">{{ row.partyName }}</div>
                  <div class="font-mono-tabular text-[11px] text-stone-400">{{ row.gstin }}</div>
                </td>

                <td class="px-4 py-3 whitespace-nowrap">
                  <div class="text-stone-200">{{ row.itemName }} (HSN {{ row.hsn }})</div>
                  <div class="font-mono-tabular text-[11px] text-stone-400">
                    {{ row.qtyLabel }} @ ₹{{ row.rate.toLocaleString('en-IN') }}
                  </div>
                </td>

                <td class="px-4 py-3 font-mono-tabular text-stone-200 whitespace-nowrap">
                  {{ row.vehicleNo }}
                </td>

                <td class="px-4 py-3 whitespace-nowrap">
                  <div class="text-stone-200">{{ row.taxSplitLabel }}</div>
                  <div class="font-mono-tabular text-[11px] text-stone-400">
                    Tax: {{ formatIndianCurrency(row.totalTax) }}
                  </div>
                </td>

                <td class="px-4 py-3 font-mono-tabular font-bold text-amber-300 whitespace-nowrap">
                  {{ formatIndianCurrency(row.grandTotal) }}
                </td>

                <td class="px-4 py-3 whitespace-nowrap">
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-700 bg-stone-950 hover:border-amber-500 text-stone-200 cursor-pointer"
                      @click="togglePlayEvidence(row)"
                    >
                      <PhPause v-if="playingEntryId === row.id" :size="13" weight="fill" class="text-amber-400" />
                      <PhPlay v-else :size="13" weight="fill" class="text-emerald-400" />
                      <span class="font-mono-tabular text-[11px]">{{ row.audioDurationSec }}s Clip</span>
                    </button>

                    <button
                      type="button"
                      class="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200 font-mono-tabular text-[11px] cursor-pointer"
                      :title="`SHA-256: ${row.sha256Hash}`"
                      @click="copySha256(row)"
                    >
                      <PhCopy :size="12" />
                      <span>
                        {{ copiedHashId === row.id ? 'Copied!' : `${row.sha256Hash.slice(0, 8)}...${row.sha256Hash.slice(-4)}` }}
                      </span>
                    </button>

                    <button
                      type="button"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-[11px] font-medium cursor-pointer"
                      @click="activeSlipEntry = row"
                    >
                      <PhPrinter :size="13" />
                      <span>Gate Pass</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>

    <PrintableSlipModal :entry="activeSlipEntry" @close="activeSlipEntry = null" />
  </div>
</template>
