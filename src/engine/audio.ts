/**
 * Browser-Native Zero-Key Audio, 80Hz High-Pass DSP Waveform, Earcon Synthesizer,
 * Web Speech STT/TTS Wrapper, and Cryptographic SHA-256 Statutory Audio Evidence Builder.
 */

let sharedAudioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx()
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume()
  }
  return sharedAudioCtx
}

/**
 * Plays crisp tactile earcon chimes (< 140 ms) without external MP3 dependencies.
 */
export function playEarcon(kind: 'start' | 'prompt' | 'warning' | 'success'): void {
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const tones: Record<typeof kind, Array<{ freq: number; start: number; dur: number; type: OscillatorType }>> = {
    start: [
      { freq: 520, start: 0, dur: 0.055, type: 'sine' },
      { freq: 780, start: 0.055, dur: 0.075, type: 'sine' },
    ],
    prompt: [
      { freq: 640, start: 0, dur: 0.06, type: 'triangle' },
      { freq: 860, start: 0.065, dur: 0.08, type: 'triangle' },
    ],
    warning: [
      { freq: 340, start: 0, dur: 0.09, type: 'sawtooth' },
      { freq: 260, start: 0.1, dur: 0.12, type: 'sawtooth' },
    ],
    success: [
      { freq: 523.25, start: 0, dur: 0.06, type: 'sine' },
      { freq: 659.25, start: 0.06, dur: 0.06, type: 'sine' },
      { freq: 1046.5, start: 0.12, dur: 0.13, type: 'sine' },
    ],
  }

  for (const t of tones[kind]) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = t.type
    osc.frequency.setValueAtTime(t.freq, now + t.start)
    gain.gain.setValueAtTime(0.001, now + t.start)
    gain.gain.exponentialRampToValueAtTime(0.08, now + t.start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + t.start + t.dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + t.start)
    osc.stop(now + t.start + t.dur + 0.01)
  }
}

const INDIAN_VOICE_NAME_RE =
  /heera|ravi|neerja|prabhat|bashkar|tanishaa|madhur|swara|kalpana|hemant|india|hindi|bengali|bangla/i

let cachedSpeechVoices: SpeechSynthesisVoice[] = []
let voiceListenerBound = false

function loadCachedVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return []
  const current = window.speechSynthesis.getVoices()
  if (current.length > 0) {
    cachedSpeechVoices = current
  }
  if (!voiceListenerBound && typeof window.speechSynthesis.addEventListener === 'function') {
    voiceListenerBound = true
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      const updated = window.speechSynthesis.getVoices()
      if (updated.length > 0) {
        cachedSpeechVoices = updated
      }
    })
  }
  return cachedSpeechVoices.length > 0 ? cachedSpeechVoices : current
}

export function pickPreferredIndianVoice(
  voices: readonly SpeechSynthesisVoice[],
  lang: 'en-IN' | 'bn-IN' | 'hi-IN',
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) return undefined
  const target = lang.toLowerCase()
  const baseLang = target.split('-')[0] ?? 'en'
  const normLang = (v: SpeechSynthesisVoice) => (v.lang || '').toLowerCase().replace('_', '-')
  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const vl = normLang(v)
    let score = 0
    if (vl === target) score += 100
    else if (vl.startsWith(`${baseLang}-`) && vl.endsWith('-in')) score += 85
    else if (/[-_]in$/i.test(vl)) score += 70
    else if (vl === baseLang || vl.startsWith(`${baseLang}-`)) score += 25
    if (INDIAN_VOICE_NAME_RE.test(v.name || '')) score += 30
    if (/natural|neural|online/i.test(v.name || '')) score += 10
    if (vl === 'en-in') score += 5
    return score
  }

  let best = voices[0]
  let bestScore = best ? scoreVoice(best) : -1
  for (const v of voices) {
    const s = scoreVoice(v)
    if (s > bestScore) {
      best = v
      bestScore = s
    }
  }
  return best
}

export function speakReadback(text: string, lang: 'en-IN' | 'bn-IN' | 'hi-IN', muted: boolean): void {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = 1.04
    u.pitch = 1.0
    const voices = loadCachedVoices()
    const preferred = pickPreferredIndianVoice(voices, lang)
    if (preferred) {
      u.voice = preferred
    }
    window.speechSynthesis.speak(u)
  } catch {
    // Ignore browser autoplay restrictions
  }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotr32(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0
}

/**
 * Pure-TypeScript FIPS 180-4 SHA-256 fallback for plain-HTTP non-localhost origins
 * where `crypto.subtle` is unavailable in browser secure-context restrictions.
 */
export function sha256PureFallback(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const len = bytes.length
  const paddedLen = Math.ceil((len + 9) / 64) * 64
  const padded = new Uint8Array(paddedLen)
  padded.set(bytes, 0)
  padded[len] = 0x80

  const view = new DataView(padded.buffer)
  const bitLenHi = Math.floor((len * 8) / 0x100000000)
  const bitLenLo = (len * 8) >>> 0
  view.setUint32(paddedLen - 8, bitLenHi, false)
  view.setUint32(paddedLen - 4, bitLenLo, false)

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  const w = new Uint32Array(64)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false)
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!
      const w2 = w[i - 2]!
      const s0 = (rotr32(w15, 7) ^ rotr32(w15, 18) ^ (w15 >>> 3)) >>> 0
      const s1 = (rotr32(w2, 17) ^ rotr32(w2, 19) ^ (w2 >>> 10)) >>> 0
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0
    }

    let a = h[0]!
    let b = h[1]!
    let c = h[2]!
    let d = h[3]!
    let e = h[4]!
    let f = h[5]!
    let g = h[6]!
    let hh = h[7]!

    for (let i = 0; i < 64; i++) {
      const S1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0
      const ch = ((e & f) ^ (~e & g)) >>> 0
      const temp1 = (hh + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0
      const S0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0
      const temp2 = (S0 + maj) >>> 0

      hh = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    h[0] = (h[0]! + a) >>> 0
    h[1] = (h[1]! + b) >>> 0
    h[2] = (h[2]! + c) >>> 0
    h[3] = (h[3]! + d) >>> 0
    h[4] = (h[4]! + e) >>> 0
    h[5] = (h[5]! + f) >>> 0
    h[6] = (h[6]! + g) >>> 0
    h[7] = (h[7]! + hh) >>> 0
  }

  return Array.from(h)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('')
}

export async function sha256HexFromBytes(bytes: ArrayBuffer): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.subtle?.digest === 'function') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  return sha256PureFallback(bytes)
}

/**
 * Generates a real playable 16-bit PCM WAV evidence clip + genuine SHA-256 hash
 * when testing via simulated sample chips without a physical microphone.
 */
export async function createSyntheticAuditAudioEvidence(seedText: string): Promise<{
  audioUrl: string
  durationSec: number
  sha256Hash: string
}> {
  const sampleRate = 16000
  const durationSec = 1.4
  const numSamples = Math.floor(sampleRate * durationSec)
  const buffer = new ArrayBuffer(44 + numSamples * 2)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }

  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + numSamples * 2, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, numSamples * 2, true)

  // Deterministic frequency modulation seeded from transcript so every utterance produces a unique SHA-256
  let seed = 0
  for (let i = 0; i < seedText.length; i++) {
    seed = (seed * 31 + seedText.charCodeAt(i)) >>> 0
  }
  const baseFreq = 380 + (seed % 240)

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    const envelope = Math.sin(Math.PI * (i / numSamples)) * 0.22
    const carrier =
      Math.sin(2 * Math.PI * baseFreq * t) * 0.65 +
      Math.sin(2 * Math.PI * (baseFreq * 1.25) * t) * 0.35
    const sample = Math.max(-1, Math.min(1, carrier * envelope))
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true)
  }

  const sha256Hash = await sha256HexFromBytes(buffer)
  const blob = new Blob([buffer], { type: 'audio/wav' })
  const audioUrl = URL.createObjectURL(blob)
  return { audioUrl, durationSec, sha256Hash }
}

export interface LiveMicCaptureHandle {
  stop: () => Promise<{ audioUrl: string; durationSec: number; sha256Hash: string } | null>
}

/**
 * Opens live microphone with an 80Hz High-Pass BiquadFilter (suppressing diesel gate rumble),
 * feeds real-time 24-bar levels to `onWaveform`, and records compressed audio for SHA-256 audit hashing.
 */
export async function startLiveMicCapture(
  onWaveform: (bars: number[]) => void,
): Promise<LiveMicCaptureHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })

    const ctx = getAudioContext()
    let rafId = 0
    let source: MediaStreamAudioSourceNode | null = null

    if (ctx) {
      source = ctx.createMediaStreamSource(stream)
      const hpf = ctx.createBiquadFilter()
      hpf.type = 'highpass'
      hpf.frequency.value = 80
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      source.connect(hpf)
      hpf.connect(analyser)

      const freqData = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteFrequencyData(freqData)
        const bars: number[] = []
        for (let i = 0; i < 24; i++) {
          const v = freqData[i % freqData.length] ?? 0
          bars.push(Math.max(12, Math.round((v / 255) * 100)))
        }
        onWaveform(bars)
        rafId = requestAnimationFrame(tick)
      }
      rafId = requestAnimationFrame(tick)
    }

    const chunks: BlobPart[] = []
    const startMs = performance.now()
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : undefined
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data)
    }
    recorder.start()

    return {
      stop: () =>
        new Promise((resolve) => {
          cancelAnimationFrame(rafId)
          source?.disconnect()
          recorder.onstop = async () => {
            stream.getTracks().forEach((t) => t.stop())
            if (chunks.length === 0) {
              resolve(null)
              return
            }
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
            const bytes = await blob.arrayBuffer()
            const sha256Hash = await sha256HexFromBytes(bytes)
            const durationSec = Math.max(0.5, Math.round(((performance.now() - startMs) / 1000) * 10) / 10)
            resolve({
              audioUrl: URL.createObjectURL(blob),
              durationSec,
              sha256Hash,
            })
          }
          if (recorder.state !== 'inactive') {
            recorder.stop()
          } else {
            stream.getTracks().forEach((t) => t.stop())
            resolve(null)
          }
        }),
    }
  } catch {
    return null
  }
}
