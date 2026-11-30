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

export function speakReadback(text: string, lang: 'en-IN' | 'bn-IN' | 'hi-IN', muted: boolean): void {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = 1.04
    u.pitch = 1.0
    const voices = window.speechSynthesis.getVoices()
    const preferred =
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().includes('in')) ||
      voices[0]
    if (preferred) {
      u.voice = preferred
    }
    window.speechSynthesis.speak(u)
  } catch {
    // Ignore browser autoplay restrictions
  }
}

export async function sha256HexFromBytes(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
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
