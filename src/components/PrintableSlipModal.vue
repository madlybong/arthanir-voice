<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { PhPrinter, PhShieldCheck, PhX } from '@phosphor-icons/vue'
import { SELLER_COMPANY } from '../data/masterData'
import { formatIndianCurrency } from '../engine/normalizer'
import type { LedgerEntry } from '../engine/orchestrator'

const props = defineProps<{
  entry: LedgerEntry | null
}>()

const emit = defineEmits<{
  close: []
}>()

const dialogEl = ref<HTMLDialogElement | null>(null)
let pressedOutside = false

function isOutsideBounds(ev: PointerEvent, el: HTMLDialogElement): boolean {
  const r = el.getBoundingClientRect()
  return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom
}

function onPointerDown(ev: PointerEvent) {
  const el = dialogEl.value
  if (!el || 'closedBy' in HTMLDialogElement.prototype) return
  pressedOutside = ev.target === el && isOutsideBounds(ev, el)
}

function onPointerUp(ev: PointerEvent) {
  const el = dialogEl.value
  if (!el || 'closedBy' in HTMLDialogElement.prototype) return
  if (pressedOutside && ev.target === el && isOutsideBounds(ev, el)) {
    el.close()
  }
  pressedOutside = false
}

function handleNativeClose() {
  if (dialogEl.value) {
    dialogEl.value.returnValue = ''
  }
  emit('close')
}

function triggerPrint() {
  window.print()
}

watch(
  () => props.entry,
  (next) => {
    const el = dialogEl.value
    if (!el) return
    if (next && !el.open) {
      el.showModal()
    } else if (!next && el.open) {
      el.close()
    }
  },
)

onMounted(() => {
  if (props.entry && dialogEl.value && !dialogEl.value.open) {
    dialogEl.value.showModal()
  }
})
</script>

<template>
  <dialog
    ref="dialogEl"
    v-bind="({ closedby: 'any' } as Record<string, string>)"
    aria-labelledby="slip-dialog-title"
    class="gate-pass-dialog m-auto w-[min(92vw,680px)] rounded-2xl border border-stone-700 bg-stone-950 text-stone-100 p-0 shadow-2xl"
    @close="handleNativeClose"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
  >
    <div v-if="entry" class="p-5 sm:p-6 print-slip-surface">
      <!-- Top Action Header (hidden when printing) -->
      <div class="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-stone-800 no-print">
        <div class="flex items-center gap-2">
          <span
            class="px-2 py-0.5 rounded text-xs font-mono-tabular font-semibold"
            :class="entry.mode === 'GRN' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'"
          >
            {{ entry.mode === 'GRN' ? 'WEIGHBRIDGE GRN PASS' : 'GST TAX INVOICE' }}
          </span>
          <h1 id="slip-dialog-title" class="text-base font-bold font-mono-tabular">
            {{ entry.docNumber }}
          </h1>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer"
            @click="triggerPrint"
          >
            <PhPrinter :size="15" weight="bold" />
            <span>Print / Save PDF</span>
          </button>

          <form method="dialog">
            <button
              type="submit"
              autofocus
              aria-label="Close gate pass dialog"
              class="p-1.5 rounded-lg border border-stone-800 bg-stone-900 text-stone-300 hover:text-stone-100 cursor-pointer"
            >
              <PhX :size="16" />
            </button>
          </form>
        </div>
      </div>

      <!-- Printable Statutory Slip Body -->
      <div class="space-y-4 text-xs">
        <div class="flex flex-wrap justify-between gap-4 border-b border-stone-800 pb-3">
          <div>
            <div class="text-[10px] font-mono-tabular uppercase tracking-wider text-stone-400">
              Registered Depot / Issuer
            </div>
            <div class="text-sm font-bold text-stone-100 print-dark-text">{{ SELLER_COMPANY.name }}</div>
            <div class="text-stone-400">{{ SELLER_COMPANY.location }} ({{ SELLER_COMPANY.stateName }} - {{ SELLER_COMPANY.stateCode }})</div>
            <div class="font-mono-tabular text-amber-400 print-dark-text mt-0.5">
              GSTIN: {{ SELLER_COMPANY.gstin }}
            </div>
          </div>

          <div class="sm:text-right font-mono-tabular">
            <div class="text-sm font-bold text-stone-100 print-dark-text">{{ entry.docNumber }}</div>
            <div class="text-stone-400">Issued: {{ entry.timestampDisplay }}</div>
            <div class="text-stone-200 print-dark-text font-semibold mt-0.5">
              Truck RTO: {{ entry.vehicleNo }}
            </div>
          </div>
        </div>

        <div class="rounded-xl border border-stone-800 bg-stone-900/60 p-3.5">
          <div class="text-[10px] font-mono-tabular uppercase tracking-wider text-stone-400">
            {{ entry.mode === 'GRN' ? 'Supplier Counterparty' : 'Billed / Consignee Counterparty' }}
          </div>
          <div class="text-sm font-bold text-stone-100 print-dark-text mt-0.5">
            {{ entry.partyName }} — {{ entry.partyCity }}
          </div>
          <div class="font-mono-tabular text-emerald-400 print-dark-text mt-0.5">
            Counterparty GSTIN: {{ entry.gstin }} (Modulo-36 Verified)
          </div>
        </div>

        <!-- Line Item & Tax Breakdown -->
        <div class="rounded-xl border border-stone-800 overflow-hidden">
          <div class="grid grid-cols-12 bg-stone-900 px-3.5 py-2 font-mono-tabular text-[11px] text-stone-400 uppercase">
            <div class="col-span-5">Material &amp; HSN</div>
            <div class="col-span-3 text-right">Qty / Net Wt</div>
            <div class="col-span-2 text-right">Rate</div>
            <div class="col-span-2 text-right">Taxable</div>
          </div>
          <div class="grid grid-cols-12 px-3.5 py-3 items-center border-t border-stone-800 font-mono-tabular">
            <div class="col-span-5 font-sans">
              <div class="font-semibold text-stone-100 print-dark-text">{{ entry.itemName }}</div>
              <div class="text-[11px] text-stone-400 font-mono-tabular">HSN {{ entry.hsn }}</div>
            </div>
            <div class="col-span-3 text-right text-stone-200 print-dark-text">{{ entry.qtyLabel }}</div>
            <div class="col-span-2 text-right text-stone-200 print-dark-text">₹{{ entry.rate.toLocaleString('en-IN') }}</div>
            <div class="col-span-2 text-right font-semibold text-stone-100 print-dark-text">
              {{ formatIndianCurrency(entry.taxableValue) }}
            </div>
          </div>
          <div class="border-t border-stone-800 bg-stone-900/50 px-3.5 py-2.5 space-y-1 font-mono-tabular">
            <div class="flex justify-between text-stone-400">
              <span>Statutory Tax ({{ entry.taxSplitLabel }})</span>
              <span>{{ formatIndianCurrency(entry.totalTax) }}</span>
            </div>
            <div class="flex justify-between text-sm font-bold text-amber-400 print-dark-text pt-1 border-t border-stone-800">
              <span>Grand Total (INR)</span>
              <span>{{ formatIndianCurrency(entry.grandTotal) }}</span>
            </div>
          </div>
        </div>

        <div v-if="entry.remarks" class="text-stone-300 print-dark-text">
          <span class="text-stone-500 uppercase font-mono-tabular text-[10px] mr-1.5">Remarks:</span>
          <span>{{ entry.remarks }}</span>
        </div>

        <!-- Cryptographic Voice Audit Stamp -->
        <div class="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3 space-y-1">
          <div class="flex items-center gap-1.5 text-emerald-300 print-dark-text font-semibold">
            <PhShieldCheck :size="16" weight="fill" />
            <span>Cryptographic Voice Evidence Stamp (Web Crypto SHA-256)</span>
          </div>
          <div class="font-mono-tabular text-[11px] break-all text-stone-300 print-dark-text">
            {{ entry.sha256Hash }}
          </div>
          <div v-if="entry.rawTranscript" class="text-[11px] text-stone-400 italic">
            Spoken Transcript: "{{ entry.rawTranscript }}" ({{ entry.audioDurationSec }}s audio evidence)
          </div>
        </div>
      </div>
    </div>
  </dialog>
</template>
