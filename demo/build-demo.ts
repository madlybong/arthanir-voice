import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  type FSceneCaptionSegment,
  type FSceneWordTiming,
  type SfxCueInput,
  type WebRecorderAction,
  mixAudioTrack,
  probeEncoders,
  readFSceneBundle,
  renderScene,
  synthesizeAmbientBed,
  synthesizeSfxTrack,
  writeFSceneBundle,
} from "@astrake/recorder";
import { buildCaptionSegmentsFromWordTimings } from "@astrake/recorder/ai";
import {
  type StitchBeatInput,
  type StudioNarrationTurn,
  type StudioSceneSpec,
  aspectToDimensions,
  brandToRecorderBrandKit,
  loadStudioProject,
  renderStageToFScene,
  resolveStudioBrand,
  resolveStudioChromiumLaunchOptions,
  runStudioQa,
  shouldDelegatePlaywrightToNode,
  stitchFSceneBundles,
  syncSceneTimingsToScript,
} from "@astrake/recorder/studio";
import { chromium } from "playwright";
import { synthesizeEdgeTurnWav } from "./edge-tts.ts";

const MIN_SPEECH_GAP_MS = 250;
const demoDir = import.meta.dir;
const repoRoot = path.resolve(demoDir, "..");
const mode = (process.argv[2] ?? "render") as "preview" | "draft" | "render";

interface SynthesizedTurn {
  readonly id: string;
  readonly sceneId: string;
  readonly speaker: string;
  readonly anchorKind: "scene" | "offset" | "action" | "after";
  readonly offsetSec: number;
  readonly actionId?: string;
  readonly text: string;
  readonly voice: string;
  readonly words: FSceneWordTiming[];
  readonly durationMs: number;
  readonly wavPath: string;
}

function resolveSpeakerColor(speaker: string): string {
  switch (speaker.toLowerCase()) {
    case "operator":
    case "operator_bn":
    case "operator_hi":
      return "#34D399";
    case "app":
      return "#F59E0B";
    default:
      return "#38BDF8";
  }
}

async function runChecked(cmd: string[], cwd: string, label: string): Promise<void> {
  const proc = Bun.spawn(cmd, {
    cwd,
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`${label} failed with exit code ${code}`);
  }
}

async function waitForServer(url: string, timeoutMs = 20_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function nextRenderPath(rendersDir: string, slug: string): string {
  mkdirSync(rendersDir, { recursive: true });
  const pattern = new RegExp(`^${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-v(\\d+)\\.mp4$`);
  let maxN = 0;
  for (const name of readdirSync(rendersDir)) {
    const match = name.match(pattern);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (n > maxN) maxN = n;
    }
  }
  return path.join(rendersDir, `${slug}-v${maxN + 1}.mp4`);
}

function pruneRenders(rendersDir: string, slug: string, latestPath: string, final: boolean): void {
  const markerPath = path.join(rendersDir, ".final");
  const latestName = path.basename(latestPath);
  const pattern = new RegExp(`^${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-v(\\d+)\\.mp4$`);

  if (final) {
    writeFileSync(markerPath, `${latestName}\n`, "utf8");
  } else if (existsSync(markerPath)) {
    const marked = readFileSync(markerPath, "utf8").trim();
    if (marked && existsSync(path.join(rendersDir, marked))) {
      for (const name of readdirSync(rendersDir)) {
        if (pattern.test(name) && name !== latestName && name !== marked) {
          rmSync(path.join(rendersDir, name), { force: true });
        }
      }
      return;
    }
  }

  for (const name of readdirSync(rendersDir)) {
    if (pattern.test(name) && name !== latestName) {
      rmSync(path.join(rendersDir, name), { force: true });
    }
  }
}

const CLICK_PRE_OVERHEAD_MS = 320;

const CAPTURE_PACING_PROFILE = {
  name: "arthanir-sync",
  typingAvgMs: 95,
  typingMinMs: 78,
  typingMaxMs: 118,
  pinAvgMs: 135,
  pinMinMs: 115,
  pinMaxMs: 155,
  mouseSpeedPxPerSec: 980,
  mouseMinMs: 160,
  mouseMaxMs: 360,
  mouseStepMs: 24,
  preClickBeatMs: 70,
  pause: {
    intro: 300,
    field: 250,
    select: 250,
    click: 250,
    modal: 300,
    submit: 300,
    page: 300,
    scroll: 250,
    inspect: 300,
    closing: 300,
  },
};

function turnDur(turns: SynthesizedTurn[], id: string, fallbackMs: number): number {
  return turns.find((t) => t.id === id)?.durationMs ?? fallbackMs;
}

function glideScrollToFraction(fraction: number, durationMs: number): WebRecorderAction {
  const safeDur = Math.max(150, Math.round(durationMs));
  const safeFrac = Math.max(0, Math.min(1, fraction));
  const script = `(() => new Promise((resolve) => {
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = Math.round(maxY * ${safeFrac.toFixed(4)});
    const startY = window.scrollY;
    const delta = targetY - startY;
    const dur = ${safeDur};
    if (dur < 16) {
      window.scrollTo(0, targetY);
      resolve(true);
      return;
    }
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / dur);
      if (Math.abs(delta) >= 1) {
        window.scrollTo(0, startY + delta * p);
      }
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        resolve(true);
      }
    }
    requestAnimationFrame(step);
  }))()`;
  return {
    type: "evaluate",
    script,
    paceOverride: true,
    pauseAfter: 0,
  } as unknown as WebRecorderAction;
}

function exactWait(ms: number): WebRecorderAction[] {
  const rounded = Math.round(ms);
  if (rounded < 50) return [];
  return [
    {
      type: "wait",
      ms: rounded,
      paceOverride: true,
    } as unknown as WebRecorderAction,
  ];
}

function timedClick(
  id: string | undefined,
  selector: string,
  pauseAfter = 250,
): WebRecorderAction {
  return {
    ...(id ? { id } : {}),
    type: "click",
    selector,
    zoom: false,
    pauseAfter: Math.max(0, Math.round(pauseAfter)),
    paceOverride: true,
  } as unknown as WebRecorderAction;
}

function buildAudioSyncedActions(sceneId: string, turns: SynthesizedTurn[]): WebRecorderAction[] {
  switch (sceneId) {
    case "s02": {
      const t1 = turnDur(turns, "s02-t1", 10_000);
      return [
        { type: "waitForSelector", selector: "button:has-text('Seeded GSTIN & HSN Data')", state: "visible" },
        ...exactWait(350),
        timedClick("open-catalog", "button:has-text('Seeded GSTIN & HSN Data')", 300),
        glideScrollToFraction(1.0, Math.max(2500, t1 - 2800)),
        glideScrollToFraction(0.0, 650),
        timedClick("close-catalog", "button:has-text('Hide Master Data')", 300),
        ...exactWait(250),
      ];
    }
    case "s03": {
      const t1 = turnDur(turns, "s03-t1", 5_300);
      const t2 = turnDur(turns, "s03-t2", 10_000);
      const t3 = turnDur(turns, "s03-t3", 13_000);
      const t4 = turnDur(turns, "s03-t4", 1_800);
      const t5 = turnDur(turns, "s03-t5", 10_000);
      const ledgerGlideMs = Math.max(2200, Math.round(t5 * 0.35));
      const clipPauseMs = Math.max(1100, Math.round(t5 * 0.16));
      const modalHoldMs = Math.max(1900, Math.min(2450, Math.round(t5 * 0.26)));
      return [
        { type: "waitForSelector", selector: "button:has-text('Riya Traders • 50 bags')", state: "visible" },
        glideScrollToFraction(0.18, Math.max(1200, t1 - 550)),
        glideScrollToFraction(0.0, 250),
        timedClick("trigger-invoice", "button:has-text('Riya Traders • 50 bags')", 250),
        glideScrollToFraction(0.55, Math.max(2000, t2 - 200)),
        glideScrollToFraction(0.88, Math.max(2500, t3 + 150)),
        ...exactWait(Math.max(150, t4 - CLICK_PRE_OVERHEAD_MS)),
        timedClick("approve-invoice", "button:has-text('Approve & Commit')", 300),
        glideScrollToFraction(1.0, ledgerGlideMs),
        timedClick("play-clip", "button:has-text('Clip') >> nth=0", clipPauseMs),
        timedClick("open-gate-pass", "button:has-text('Gate Pass') >> nth=0", modalHoldMs),
        timedClick("close-gate-pass", "button[aria-label='Close gate pass dialog']", 350),
      ];
    }
    case "s04": {
      const t1 = turnDur(turns, "s04-t1", 3_900);
      const t2 = turnDur(turns, "s04-t2", 11_200);
      const t3 = turnDur(turns, "s04-t3", 11_300);
      const t4 = turnDur(turns, "s04-t4", 1_800);
      const t5 = turnDur(turns, "s04-t5", 8_500);
      return [
        { type: "waitForSelector", selector: "button:has-text('bn-IN')", state: "visible" },
        timedClick("switch-benglish", "button:has-text('bn-IN')", 250),
        glideScrollToFraction(0.18, Math.max(800, t1 - 750)),
        glideScrollToFraction(0.0, 250),
        timedClick("trigger-grn", "button:has-text('Tata Steel • 32.7t Gross')", 250),
        glideScrollToFraction(0.62, Math.max(2500, t2 - 200)),
        glideScrollToFraction(0.82, Math.max(2000, Math.round(t3 * 0.48))),
        timedClick("toggle-english", "button:text-is('English')", Math.max(700, Math.round(t3 * 0.16))),
        timedClick("toggle-bengali", "button:text-is('বাংলা')", 350),
        glideScrollToFraction(0.94, Math.max(1200, Math.round(t3 * 0.22))),
        ...exactWait(Math.max(150, t4 - CLICK_PRE_OVERHEAD_MS)),
        timedClick("approve-grn", "button:has-text('Approve & Commit')", 300),
        glideScrollToFraction(1.0, Math.max(2500, t5 - 600)),
        ...exactWait(300),
      ];
    }
    case "s05": {
      const t1 = turnDur(turns, "s05-t1", 1_800);
      const t2 = turnDur(turns, "s05-t2", 6_300);
      const t3 = turnDur(turns, "s05-t3", 4_400);
      const t4 = turnDur(turns, "s05-t4", 2_700);
      const t5 = turnDur(turns, "s05-t5", 5_300);
      const t6 = turnDur(turns, "s05-t6", 3_000);
      return [
        { type: "waitForSelector", selector: "button:has-text('Balaji Infra')", state: "visible" },
        timedClick("trigger-missing", "button:has-text('Balaji Infra')", 250),
        glideScrollToFraction(0.68, Math.max(2200, t1 + t2 - 350)),
        glideScrollToFraction(0.0, Math.max(600, Math.round(t3 * 0.52))),
        ...exactWait(Math.max(100, Math.round(t3 * 0.48) - CLICK_PRE_OVERHEAD_MS)),
        timedClick("reply-truck", "button:has-text('WB 73 E 1180')", 450),
        glideScrollToFraction(0.88, 700),
        timedClick("reset-draft", "button:has-text('Reset Draft')", 250),
        glideScrollToFraction(0.0, 450),
        timedClick("trigger-riya", "button:has-text('Disambiguates Kolkata vs Durgapur')", 250),
        glideScrollToFraction(0.35, Math.max(2000, t4 + t5 - 350)),
        glideScrollToFraction(0.0, Math.max(450, Math.round(t6 * 0.45))),
        ...exactWait(Math.max(100, Math.round(t6 * 0.55) - CLICK_PRE_OVERHEAD_MS)),
        timedClick("choose-durgapur", "button:has-text('[2] Riya Enterprise')", 300),
        glideScrollToFraction(0.55, 1300),
      ];
    }
    case "s06": {
      const t1 = turnDur(turns, "s06-t1", 4_000);
      const t2 = turnDur(turns, "s06-t2", 7_000);
      const t3 = turnDur(turns, "s06-t3", 6_900);
      const t4 = turnDur(turns, "s06-t4", 4_800);
      return [
        { type: "waitForSelector", selector: "button:has-text('Kaveri Hardware')", state: "visible" },
        timedClick("trigger-bad-gstin", "button:has-text('Kaveri Hardware')", 250),
        glideScrollToFraction(0.68, Math.max(2800, t1 + t2 - 800)),
        glideScrollToFraction(0.0, 500),
        timedClick("repair-gstin", "button:has-text('Speak Corrected Ending')", 300),
        glideScrollToFraction(0.58, Math.max(1400, Math.round(t3 * 0.52))),
        glideScrollToFraction(0.0, 450),
        timedClick("trigger-noise", "button:has-text('Truck Horn Noise')", 250),
        glideScrollToFraction(0.65, Math.max(2000, t4 - 300)),
        ...exactWait(250),
      ];
    }
    default:
      return [];
  }
}

async function captureWebBeat(options: {
  readonly projectDir: string;
  readonly scene: StudioSceneSpec;
  readonly outSceneDir: string;
  readonly aspect: "16:9" | "9:16" | "1:1";
  readonly actionsOverride?: WebRecorderAction[];
}): Promise<string> {
  const v = options.scene.visual;
  if (!v.url) {
    throw new Error(`Capture beat "${options.scene.id}" must specify url=...`);
  }
  let actions: WebRecorderAction[] = options.actionsOverride ?? [];
  if (actions.length === 0 && v.actionsJson) {
    const actionsAbs = path.resolve(options.projectDir, v.actionsJson);
    if (existsSync(actionsAbs)) {
      actions = JSON.parse(readFileSync(actionsAbs, "utf8")) as WebRecorderAction[];
    }
  }
  const { width, height } = aspectToDimensions(options.aspect);
  const startOptions = {
    url: v.url,
    outputDir: options.outSceneDir,
    width,
    height,
    strict: false,
    captureAudio: false,
    interceptSpeechSynthesis: true,
    pacing: CAPTURE_PACING_PROFILE,
  };

  // Run Playwright CDP capture inside Node when Bun delegates Playwright on Windows
  const runnerScript = `
    import { recordWebSession } from "@astrake/recorder";
    const payload = JSON.parse(process.env.ASTRAKE_CAPTURE_PAYLOAD);
    await recordWebSession(payload.startOptions, payload.actions);
  `;
  const proc = Bun.spawn(["node", "--input-type=module", "-e", runnerScript], {
    cwd: demoDir,
    env: {
      ...process.env,
      ASTRAKE_CAPTURE_PAYLOAD: JSON.stringify({ startOptions, actions }),
    },
    stdout: "inherit",
    stderr: "inherit",
  });
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`Playwright capture for ${options.scene.id} exited with code ${code}`);
  }
  return options.outSceneDir;
}

async function renderIndianStudio(draft: boolean): Promise<void> {
  const spec = loadStudioProject(demoDir);
  const brand = resolveStudioBrand({
    brandFlagOrPath: spec.brandPresetOrPath,
    projectDir: demoDir,
    presetName: spec.brandPresetOrPath,
  });
  const aspect = spec.aspect;
  const fps = draft ? Math.min(24, Math.max(15, Math.round(spec.fps * 0.8))) : spec.fps;

  const workDir = path.join(demoDir, "work");
  const audioDir = path.join(workDir, "audio");
  const beatsDir = path.join(workDir, "beats");
  mkdirSync(audioDir, { recursive: true });
  mkdirSync(beatsDir, { recursive: true });

  const probe = await probeEncoders({});
  const ffmpegPath = probe.ffmpegPath;

  // 1. Synthesize all turns using zero-key Microsoft Edge Neural Indian voices (en-IN, bn-IN, hi-IN)
  const sceneTurns = new Map<string, SynthesizedTurn[]>();
  for (const scene of spec.scenes) {
    const turnsToSynth: StudioNarrationTurn[] =
      scene.turns.length > 0
        ? scene.turns
        : scene.narrationText.trim()
          ? [
              {
                id: `${scene.id}-t1`,
                sceneId: scene.id,
                speaker: "narrator",
                anchorKind: "scene",
                offsetSec: 0,
                text: scene.narrationText,
              },
            ]
          : [];
    const list: SynthesizedTurn[] = [];
    for (const turn of turnsToSynth) {
      const cleanText = turn.text.trim();
      if (!cleanText) continue;
      const wavPath = path.join(audioDir, `voice-${turn.id}.wav`);
      const res = await synthesizeEdgeTurnWav({
        turnId: turn.id,
        speaker: turn.speaker,
        captionText: cleanText,
        outputPath: wavPath,
        ffmpegPath,
      });
      list.push({
        id: turn.id,
        sceneId: turn.sceneId,
        speaker: turn.speaker,
        anchorKind: turn.anchorKind,
        offsetSec: turn.offsetSec,
        actionId: turn.actionId,
        text: cleanText,
        voice: res.voice,
        words: res.wordTimings,
        durationMs: res.durationMs,
        wavPath: res.wavPath,
      });
      console.log(`  [TTS] ${turn.id} [${turn.speaker}] (${res.voice}) -> ${(res.durationMs / 1000).toFixed(2)}s`);
    }
    if (list.length > 0) {
      sceneTurns.set(scene.id, list);
    }
  }

  // 2. Materialize all beats (Playwright captures + deterministic HTML stages)
  const stitchInputs: StitchBeatInput[] = [];
  const allAuditErrors: string[] = [];
  let hasCaptureBeat = false;
  const hasStageBeat = spec.scenes.some((s) => s.visual.kind !== "capture");
  const sharedBrowser =
    hasStageBeat && !shouldDelegatePlaywrightToNode()
      ? await chromium.launch(resolveStudioChromiumLaunchOptions())
      : undefined;

  try {
    for (const scene of spec.scenes) {
      const turns = sceneTurns.get(scene.id) ?? [];
      const speechBudgetSec =
        turns.length > 0
          ? (turns.reduce((acc, t) => acc + t.durationMs, 0) + (turns.length - 1) * MIN_SPEECH_GAP_MS + 550) / 1000
          : 0;
      const stageDurSec = Math.max(scene.autoDurationSec ?? 3.2, speechBudgetSec, 1.0);
      const beatDir = path.join(beatsDir, `${scene.id}.fscene`);

      let resolvedBeatDir: string;
      let beatMinDurationMs: number | undefined;
      if (scene.visual.kind === "capture") {
        hasCaptureBeat = true;
        const syncedActions = buildAudioSyncedActions(scene.id, turns);
        if (syncedActions.length > 0) {
          writeFileSync(
            path.join(workDir, `actions-${scene.id}.json`),
            `${JSON.stringify(syncedActions, null, 2)}\n`,
            "utf8",
          );
        }
        resolvedBeatDir = await captureWebBeat({
          projectDir: demoDir,
          scene,
          outSceneDir: beatDir,
          aspect,
          actionsOverride: syncedActions.length > 0 ? syncedActions : undefined,
        });

        const rawBundle = await readFSceneBundle(resolvedBeatDir);
        if (turns.length > 0) {
          let cursorMs = -MIN_SPEECH_GAP_MS;
          for (const turn of turns) {
            let desiredMs = 150;
            if (turn.anchorKind === "offset") {
              desiredMs = Math.max(0, turn.offsetSec * 1000);
            } else if (turn.anchorKind === "action" && turn.actionId) {
              const act = rawBundle.timeline.actionEvents.find(
                (a) => a.id === turn.actionId || a.metadata?.actionId === turn.actionId,
              );
              desiredMs = act ? Math.max(0, act.timestampMs + turn.offsetSec * 1000) : 150;
            } else if (turn.anchorKind === "after") {
              desiredMs = Math.max(150, cursorMs + MIN_SPEECH_GAP_MS + Math.max(0, turn.offsetSec * 1000));
            }
            const actualStart = Math.max(desiredMs, cursorMs + MIN_SPEECH_GAP_MS);
            cursorMs = actualStart + turn.durationMs;
          }
          const requiredMs = Math.max(rawBundle.manifest.durationMs, cursorMs + 350);
          if (requiredMs > rawBundle.manifest.durationMs) {
            beatMinDurationMs = requiredMs;
          }
        }
      } else {
        const stageRes = await renderStageToFScene({
          projectDir: demoDir,
          scene,
          brand,
          aspect,
          durationSec: stageDurSec,
          fps,
          outSceneDir: beatDir,
          browser: sharedBrowser,
        });
        allAuditErrors.push(...stageRes.audit.errors);
        resolvedBeatDir = stageRes.sceneDir;
      }

      stitchInputs.push({
        id: scene.id,
        sceneDir: resolvedBeatDir,
        label: scene.visual.headline ?? scene.note ?? scene.id,
        minDurationMs: beatMinDurationMs,
      });
    }
  } finally {
    await sharedBrowser?.close().catch(() => {});
  }

  writeFileSync(path.join(workDir, "stage-audit.json"), `${JSON.stringify({ errors: allAuditErrors }, null, 2)}\n`, "utf8");

  // 3. Stitch master.fscene and schedule strictly non-overlapping speech turns
  const masterSceneDir = path.join(workDir, "master.fscene");
  let stitched = await stitchFSceneBundles({
    beats: stitchInputs,
    outSceneDir: masterSceneDir,
    sessionId: spec.slug,
    title: spec.title,
    fps,
  });
  let masterBundle = await readFSceneBundle(masterSceneDir);

  const scheduleAllTurns = (spans: typeof stitched.spans, actionEvents: typeof masterBundle.timeline.actionEvents) => {
    const rawItems: Array<{ turn: SynthesizedTurn; sceneIdx: number; desiredStartMs: number }> = [];
    for (let sIdx = 0; sIdx < spans.length; sIdx++) {
      const span = spans[sIdx];
      if (!span) continue;
      const turns = sceneTurns.get(span.id) ?? [];
      let prevEndInSceneMs = span.startMs;
      for (const turn of turns) {
        let desiredStartMs = span.startMs + 150;
        if (turn.anchorKind === "offset") {
          desiredStartMs = span.startMs + Math.max(0, turn.offsetSec * 1000);
        } else if (turn.anchorKind === "action" && turn.actionId) {
          const matchAct = actionEvents.find(
            (a) =>
              a.id === `${span.id}-${turn.actionId}` ||
              (a.metadata?.actionId === turn.actionId && a.timestampMs >= span.startMs - 1 && a.timestampMs <= span.endMs + 1),
          );
          desiredStartMs = matchAct ? Math.max(span.startMs, matchAct.timestampMs + turn.offsetSec * 1000) : span.startMs + 150;
        } else if (turn.anchorKind === "after") {
          desiredStartMs = prevEndInSceneMs + MIN_SPEECH_GAP_MS + Math.max(0, turn.offsetSec * 1000);
        }
        prevEndInSceneMs = desiredStartMs + turn.durationMs;
        rawItems.push({ turn, sceneIdx: sIdx, desiredStartMs });
      }
    }

    rawItems.sort((a, b) => a.desiredStartMs - b.desiredStartMs || a.sceneIdx - b.sceneIdx);
    const out: Array<{ turn: SynthesizedTurn; actualStartMs: number; actualEndMs: number }> = [];
    let lastEndMs = -MIN_SPEECH_GAP_MS;
    for (const item of rawItems) {
      const actualStartMs = Math.max(0, Math.round(Math.max(item.desiredStartMs, lastEndMs + MIN_SPEECH_GAP_MS)));
      const actualEndMs = Math.round((actualStartMs + item.turn.durationMs) * 100) / 100;
      lastEndMs = actualEndMs;
      out.push({ turn: item.turn, actualStartMs, actualEndMs });
    }
    return out;
  };

  let scheduledTurns = scheduleAllTurns(stitched.spans, masterBundle.timeline.actionEvents);
  const lastScheduledEndMs = scheduledTurns.at(-1)?.actualEndMs ?? 0;
  if (lastScheduledEndMs + 250 > masterBundle.manifest.durationMs && stitchInputs.length > 0) {
    const lastIdx = stitchInputs.length - 1;
    const lastSpan = stitched.spans[lastIdx];
    const lastBeat = stitchInputs[lastIdx];
    if (lastSpan && lastBeat) {
      stitchInputs[lastIdx] = {
        ...lastBeat,
        minDurationMs: Math.max(lastBeat.minDurationMs ?? 0, lastScheduledEndMs + 300 - lastSpan.startMs),
      };
      stitched = await stitchFSceneBundles({
        beats: stitchInputs,
        outSceneDir: masterSceneDir,
        sessionId: spec.slug,
        title: spec.title,
        fps,
      });
      masterBundle = await readFSceneBundle(masterSceneDir);
      scheduledTurns = scheduleAllTurns(stitched.spans, masterBundle.timeline.actionEvents);
    }
  }

  syncSceneTimingsToScript(
    path.join(demoDir, "script.md"),
    stitched.spans.map((s) => ({ id: s.id, startSec: s.startSec, endSec: s.endSec })),
  );

  writeFileSync(
    path.join(workDir, "audio-schedule.json"),
    `${JSON.stringify(
      {
        minGapMs: MIN_SPEECH_GAP_MS,
        intervals: scheduledTurns.map((s) => ({
          id: s.turn.id,
          sceneId: s.turn.sceneId,
          speaker: s.turn.speaker,
          startMs: s.actualStartMs,
          endMs: s.actualEndMs,
          text: s.turn.text,
        })),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const masterCaptions: FSceneCaptionSegment[] = [];
  const narrationMixCues: Array<{
    id: string;
    startMs: number;
    audioPath?: string;
    wavBytes?: Uint8Array;
    gainDb: number;
    ducksBgm: boolean;
    role: "speech" | "sfx" | "bgm";
  }> = [];
  const sceneWordLookup = new Map<string, FSceneWordTiming[]>();

  for (const item of scheduledTurns) {
    const { turn, actualStartMs, actualEndMs } = item;
    const offsetWords = turn.words.map((w) => ({
      ...w,
      startMs: Math.round((actualStartMs + w.startMs) * 100) / 100,
      endMs: Math.round((actualStartMs + w.endMs) * 100) / 100,
    }));
    sceneWordLookup.set(turn.sceneId, [...(sceneWordLookup.get(turn.sceneId) ?? []), ...offsetWords]);

    const segs = buildCaptionSegmentsFromWordTimings(offsetWords, { maxWordsPerSegment: 6 }).map((seg, idx) => ({
      ...seg,
      id: `${turn.id}-${idx + 1}`,
      speaker: turn.speaker,
      speakerColor: resolveSpeakerColor(turn.speaker),
    }));
    masterCaptions.push(...segs);

    masterBundle.timeline.narrationCues.push({
      id: turn.id,
      timestampMs: actualStartMs,
      endTimestampMs: actualEndMs,
      text: turn.text,
      locale: spec.locale,
      voice: turn.voice,
      holdStrategy: "stretch-idle",
    });

    narrationMixCues.push({
      id: turn.id,
      startMs: actualStartMs,
      audioPath: turn.wavPath,
      gainDb: 0,
      ducksBgm: true,
      role: "speech",
    });
  }

  // Strip idleHold metadata so camera.rs does not apply figure-8 Ken Burns oscillation on static frames
  for (const act of masterBundle.timeline.actionEvents) {
    if (act.metadata && "idleHold" in act.metadata) {
      delete (act.metadata as Record<string, unknown>).idleHold;
    }
  }

  console.log("\n=== Tail Holds & Action-vs-Audio Sync Audit ===");
  for (const span of stitched.spans) {
    const tail = masterBundle.timeline.actionEvents.find((a) => a.id === `${span.id}-tail-hold`);
    const tailDurSec = tail && tail.endTimestampMs ? ((tail.endTimestampMs - tail.timestampMs) / 1000).toFixed(2) : "0.00";
    console.log(`  [Scene ${span.id}] ${span.startSec.toFixed(2)}s -> ${span.endSec.toFixed(2)}s | tail-hold=${tailDurSec}s`);
  }
  const turnById = new Map(scheduledTurns.map((s) => [s.turn.id, s]));
  const syncPairs: Array<[string, string, string]> = [
    ["s02", "open-catalog", "s02-t1"],
    ["s03", "trigger-invoice", "s03-t2"],
    ["s03", "approve-invoice", "s03-t4"],
    ["s03", "open-gate-pass", "s03-t5"],
    ["s04", "switch-benglish", "s04-t1"],
    ["s04", "trigger-grn", "s04-t2"],
    ["s04", "toggle-bengali", "s04-t3"],
    ["s04", "approve-grn", "s04-t4"],
    ["s05", "trigger-missing", "s05-t1"],
    ["s05", "reply-truck", "s05-t3"],
    ["s05", "trigger-riya", "s05-t4"],
    ["s05", "choose-durgapur", "s05-t6"],
    ["s06", "trigger-bad-gstin", "s06-t1"],
    ["s06", "repair-gstin", "s06-t3"],
    ["s06", "trigger-noise", "s06-t4"],
  ];
  for (const [scId, actId, tId] of syncPairs) {
    const act = masterBundle.timeline.actionEvents.find(
      (a) => a.id === `${scId}-${actId}` || a.metadata?.actionId === actId,
    );
    const t = turnById.get(tId);
    if (act && t) {
      const actSec = (act.timestampMs / 1000).toFixed(2);
      const tStart = (t.actualStartMs / 1000).toFixed(2);
      const tEnd = (t.actualEndMs / 1000).toFixed(2);
      console.log(`  [Sync] ${scId}:${actId.padEnd(18)} @ ${actSec.padStart(6)}s | ${tId} [${tStart}s -> ${tEnd}s]`);
    }
  }

  const captionsEnabled = spec.captions === "on" || (spec.captions === "auto" && masterCaptions.length > 0);
  masterBundle.timeline.captions = captionsEnabled ? { [spec.locale]: masterCaptions } : {};
  writeFSceneBundle(masterSceneDir, masterBundle.manifest, masterBundle.timeline);

  // 4. Procedural Rust SFX + subtle Arthanir reply earcon + ambient bed + master mix (-14 LUFS)
  const totalDurationMs = masterBundle.manifest.durationMs;
  const sfxCues: SfxCueInput[] = [];
  const spanById = new Map(stitched.spans.map((s) => [s.id, s]));

  if (spec.soundEffects) {
    for (const cue of spec.soundCues) {
      const span = spanById.get(cue.sceneId);
      if (!span) continue;
      sfxCues.push({
        kind: cue.kind as SfxCueInput["kind"],
        startMs: Math.max(0, span.startMs + cue.offsetSec * 1000),
        gain: cue.gain,
        pan: cue.pan,
      });
    }
    for (const item of scheduledTurns) {
      if (item.turn.speaker === "app") {
        sfxCues.push({
          kind: "pop",
          startMs: Math.max(0, item.actualStartMs - 140),
          gain: 0.28,
          pan: 0.15,
        });
      }
    }
    for (const act of masterBundle.timeline.actionEvents) {
      if (act.type === "click" || act.type === "tap") {
        sfxCues.push({ kind: "click", startMs: act.timestampMs, gain: 0.4, pan: 0 });
      }
    }
  }

  if (sfxCues.length > 0) {
    const sfxRes = await synthesizeSfxTrack({
      cues: sfxCues,
      totalDurationMs,
      outputPath: path.join(audioDir, "sfx-track.wav"),
    });
    narrationMixCues.push({
      id: "sfx-master",
      startMs: 0,
      wavBytes: sfxRes.wavBytes,
      gainDb: -3,
      ducksBgm: false,
      role: "sfx",
    });
  }

  const mood = spec.music.includes(":") ? (spec.music.split(":")[1] ?? "warm") : "warm";
  const bgmRes = await synthesizeAmbientBed({
    mood: mood as "clean" | "warm" | "pulse" | "minimal",
    durationMs: totalDurationMs,
    outputPath: path.join(audioDir, "ambient-bed.wav"),
  });

  const masterMixPath = path.join(audioDir, "master-mix.wav");
  await mixAudioTrack({
    cues: narrationMixCues,
    bgmWavBytes: bgmRes.wavBytes,
    outputPath: masterMixPath,
    targetLufs: -14,
    bgmBaseGainDb: spec.musicLevelDb,
    bgmDuckDb: -18,
    minDurationMs: totalDurationMs,
  });

  // 5. Render video through @astrake/recorder's native Rust compositor + 11-check QA
  const rendersDir = path.join(demoDir, "renders");
  const outputPath = nextRenderPath(rendersDir, spec.slug);
  const brandKit = brandToRecorderBrandKit(brand, {
    captionsEnabled,
    fullBleed: !hasCaptureBeat,
  });

  const rendered = await renderScene({
    sceneDir: masterSceneDir,
    outputPath,
    aspect,
    format: "mp4-auto",
    fps,
    brandKit,
    enableCameraZoom: false,
    captionLocale: captionsEnabled ? spec.locale : undefined,
    ffmpegPath,
    verify: true,
    audioPath: masterMixPath,
  });

  pruneRenders(rendersDir, spec.slug, outputPath, !draft);
  console.log(
    `Rendered ${rendered.outputPath} (${rendered.width}x${rendered.height} @ ${rendered.fps}fps, ${(rendered.durationMs / 1000).toFixed(2)}s, ${rendered.encoder})`,
  );

  const qa = await runStudioQa({ projectDir: demoDir, videoPath: rendered.outputPath });
  console.log(`QA ${qa.passed ? "PASS" : "FAIL"} (${qa.score}) -> ${qa.reportMarkdownPath}`);
  for (const c of qa.checks) {
    console.log(`  [${c.passed ? "PASS" : "FAIL"}] ${c.label}: ${c.detail}`);
  }
  if (!qa.passed) {
    process.exit(1);
  }
}

if (!existsSync(path.join(repoRoot, "dist", "index.html"))) {
  console.log("Building production bundle in repo root first...");
  await runChecked(["bun", "run", "build"], repoRoot, "bun run build");
}

console.log("Starting static preview server on http://localhost:5173 ...");
const previewProc = Bun.spawn(["bun", "--bun", "vite", "preview", "--port", "5173", "--strictPort"], {
  cwd: repoRoot,
  stdout: "pipe",
  stderr: "pipe",
});

try {
  await waitForServer("http://localhost:5173");
  console.log("Preview server is ready.");

  if (mode === "preview") {
    await runChecked(["bunx", "astrake-recorder", "studio", "preview", "."], demoDir, "studio preview");
  } else {
    await renderIndianStudio(mode === "draft");
  }
} finally {
  previewProc.kill();
  await previewProc.exited.catch(() => {});
}
