import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FSceneWordTiming } from "@astrake/recorder";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export interface EdgeVoiceProfile {
  readonly voice: string;
  readonly rate?: string;
  readonly pitch?: string;
}

export const ROLE_EDGE_PROFILES: Record<string, EdgeVoiceProfile> = {
  narrator: { voice: "en-IN-PrabhatNeural", rate: "+8%", pitch: "+0Hz" },
  operator: { voice: "en-IN-PrabhatNeural", rate: "+12%", pitch: "+7Hz" },
  operator_bn: { voice: "bn-IN-BashkarNeural", rate: "+8%", pitch: "+0Hz" },
  operator_hi: { voice: "hi-IN-MadhurNeural", rate: "+8%", pitch: "+0Hz" },
  app: { voice: "en-IN-NeerjaExpressiveNeural", rate: "+9%", pitch: "+2Hz" },
};

/**
 * Native Bengali & Hindi spoken scripts paired with clean romanized captions in script.md
 * so Edge Neural voices speak authentic Indian Bengali/Hindi while captions render cleanly.
 */
export const NATIVE_SPOKEN_BY_TURN_ID: Record<string, string> = {
  "s04-t2":
    "টাটা স্টিল থেকে ২৪.৫ টন টিএমটি বার এসেছে, গ্রস ৩২.৭, টেয়ার ৮.২, দর ৫২ হাজার, ট্রাক JH 05 AN 9081।",
  "s04-t4": "ঠিক আছে।",
  "s05-t3": "ट्रक नंबर WB 73 E 1180।",
  "s05-t6": "दो, रिया एंटरप्राइज दुर्गापुर।",
};

function inspectWavDurationMs(wavBytes: Uint8Array): number {
  if (wavBytes.byteLength < 44) return 0;
  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const channels = view.getUint16(22, true) || 1;
  const sampleRateHz = view.getUint32(24, true) || 24_000;
  const bitsPerSample = view.getUint16(34, true) || 16;
  const dataBytes = Math.max(0, wavBytes.byteLength - 44);
  const totalSamples = dataBytes / ((bitsPerSample / 8) * channels);
  return sampleRateHz > 0 ? Math.round((totalSamples / sampleRateHz) * 1000) : 0;
}

function estimateWordTimingsForCaption(captionText: string, totalDurationMs: number): FSceneWordTiming[] {
  const tokens = captionText
    .trim()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const safeDur = Math.max(totalDurationMs, tokens.length * 140);
  const weights = tokens.map((w) => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, "").length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || tokens.length;

  let cursorMs = 0;
  return tokens.map((word, idx) => {
    const share = (weights[idx] ?? 1) / totalWeight;
    const dur = Math.max(80, safeDur * share);
    const startMs = Math.round(cursorMs * 100) / 100;
    cursorMs += dur;
    const endMs = Math.round(Math.min(safeDur, cursorMs) * 100) / 100;
    return { word, startMs, endMs, confidence: 0.92 };
  });
}

export async function synthesizeEdgeTurnWav(options: {
  readonly turnId: string;
  readonly speaker: string;
  readonly captionText: string;
  readonly outputPath: string;
  readonly ffmpegPath: string;
}): Promise<{
  readonly wavPath: string;
  readonly wavBytes: Uint8Array;
  readonly durationMs: number;
  readonly wordTimings: FSceneWordTiming[];
  readonly voice: string;
}> {
  const profile = ROLE_EDGE_PROFILES[options.speaker.toLowerCase()] ?? ROLE_EDGE_PROFILES.narrator!;
  const spokenText = NATIVE_SPOKEN_BY_TURN_ID[options.turnId] ?? options.captionText;
  const useNativeBoundary = !NATIVE_SPOKEN_BY_TURN_ID[options.turnId];

  mkdirSync(path.dirname(options.outputPath), { recursive: true });
  const tmpMp3 = `${options.outputPath}.tmp.mp3`;

  const tts = new MsEdgeTTS({ connectionTimeoutMs: 15_000, synthesisTimeoutMs: 30_000 });
  const rawBoundaries: Array<{ word: string; startMs: number; endMs: number }> = [];

  try {
    await tts.setMetadata(profile.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: useNativeBoundary,
    });
    const { audioStream, metadataStream } = tts.toStream(spokenText, {
      rate: profile.rate,
      pitch: profile.pitch,
    });

    const audioChunks: Buffer[] = [];
    if (metadataStream) {
      metadataStream.on("error", () => {});
      metadataStream.on("data", (raw: Buffer | string) => {
        try {
          const parsed = JSON.parse(raw.toString()) as {
            Metadata?: Array<{
              Type?: string;
              Data?: { Offset?: number; Duration?: number; text?: { Text?: string } };
            }>;
          };
          for (const item of parsed.Metadata ?? []) {
            if (item.Type !== "WordBoundary") continue;
            const word = item.Data?.text?.Text?.trim();
            if (!word) continue;
            // Edge TTS offsets/durations are in 100-nanosecond ticks (1 ms = 10,000 ticks)
            const startMs = Math.round(((item.Data?.Offset ?? 0) / 10_000) * 100) / 100;
            const durMs = Math.round(((item.Data?.Duration ?? 0) / 10_000) * 100) / 100;
            rawBoundaries.push({ word, startMs, endMs: Math.round((startMs + Math.max(60, durMs)) * 100) / 100 });
          }
        } catch {
          // Ignore malformed metadata chunk
        }
      });
    }

    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        audioChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const mp3Buf = Buffer.concat(audioChunks);
    if (mp3Buf.byteLength === 0) {
      throw new Error(`Edge TTS returned empty audio for turn ${options.turnId} (${profile.voice})`);
    }
    writeFileSync(tmpMp3, mp3Buf);
  } finally {
    tts.close();
  }

  try {
    const conv = Bun.spawn(
      [
        options.ffmpegPath,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        tmpMp3,
        "-ar",
        "24000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        options.outputPath,
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const exitCode = await conv.exited;
    if (exitCode !== 0) {
      const errText = await new Response(conv.stderr).text();
      throw new Error(`ffmpeg mp3->wav failed for ${options.turnId}: ${errText}`);
    }
  } finally {
    rmSync(tmpMp3, { force: true });
  }

  const wavBytes = new Uint8Array(readFileSync(options.outputPath));
  const durationMs = inspectWavDurationMs(wavBytes);

  // Use native word boundaries when spoken words match caption tokens closely; otherwise clean proportional mapping
  const captionWords = options.captionText.trim().split(/\s+/).filter(Boolean);
  let wordTimings: FSceneWordTiming[];
  if (useNativeBoundary && rawBoundaries.length > 0 && Math.abs(rawBoundaries.length - captionWords.length) <= 3) {
    wordTimings = captionWords.map((word, idx) => {
      const b = rawBoundaries[Math.min(idx, rawBoundaries.length - 1)]!;
      return { word, startMs: b.startMs, endMs: Math.min(durationMs, b.endMs), confidence: 0.96 };
    });
  } else {
    wordTimings = estimateWordTimingsForCaption(options.captionText, durationMs);
  }

  return {
    wavPath: options.outputPath,
    wavBytes,
    durationMs,
    wordTimings,
    voice: profile.voice,
  };
}
