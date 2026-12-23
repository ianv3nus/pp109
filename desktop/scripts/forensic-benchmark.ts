/**
 * Reproducible forensic benchmark runner for TEAC 144 DSP core (WorkletProcessorCore).
 * Uses Node.js + tsx directly with zero extra dependencies.
 *
 * Usage:
 *   npx tsx desktop/scripts/forensic-benchmark.ts                  # Quick verification + overhead + core scenarios
 *   npx tsx desktop/scripts/forensic-benchmark.ts --blocks=3000    # Custom capture length (48k/128: 375 blocks = 1s)
 *   npx tsx desktop/scripts/forensic-benchmark.ts --full           # 10s warmup + 60s capture per scenario
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { WorkletProcessorCore, type WorkletInboundMessage } from '../../src/engine/WorkletProcessorCore';
import { createInitialSessionForMachine } from '../../src/session/Session';
import {
  computeForensicCorrelation,
  createEmptyCommCounters,
  FORENSIC_REFERENCE_CONSTANTS,
  formatForensicCsv,
  formatForensicSummaryMarkdown,
  type ForensicReport,
} from '../../src/engine/ForensicInstrumentation';

const SR = FORENSIC_REFERENCE_CONSTANTS.sampleRateHz; // 48000
const BLOCK = FORENSIC_REFERENCE_CONSTANTS.bufferFrames; // 128
const BUDGET_US = FORENSIC_REFERENCE_CONSTANTS.budgetUs; // 2666.667 us

function parseArgInt(flag: string, fallback: number): number {
  const prefix = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  if (!hit) return fallback;
  const parsed = Number.parseInt(hit.slice(prefix.length), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const isFull = process.argv.includes('--full');
const shouldExport = process.argv.includes('--export');
const WARMUP_BLOCKS = parseArgInt('--warmup-blocks', isFull ? Math.round((SR * 10) / BLOCK) : 400);
const CAPTURE_BLOCKS = parseArgInt('--blocks', isFull ? Math.round((SR * 60) / BLOCK) : 2000);
const EXPORT_DIR = path.join(process.cwd(), 'forensic-reports');

function buildTeac144Init(
  dolbyBEnabled: boolean,
  recArmedTracks: number[] = [],
  preserveTape = false
): WorkletInboundMessage {
  const sess = createInitialSessionForMachine({
    id: `forensic-teac144-${dolbyBEnabled ? 'db-on' : 'db-off'}`,
    cassetteId: `forensic-cas`,
    machineId: 'teac-144',
    sampleRate: SR,
  });
  const channels = sess.mixer.channels.map((ch, idx) => ({
    ...ch,
    inputSelect: recArmedTracks.includes(idx) ? ('mic-line' as const) : ('tape' as const),
    trimDb: 0,
    fader: 0.78,
    pan: idx % 2 === 0 ? -0.4 : 0.4,
    busLAssign: 1 as const,
    busRAssign: 2 as const,
    recArmed: recArmedTracks.includes(idx),
  }));
  return {
    type: 'initState',
    machineId: 'teac-144',
    sampleRate: SR,
    totalLengthMeters: 85.725,
    channels,
    recordingMode: 'sync',
    monitoringMode: 'remix',
    dbxEnabled: false,
    dolbyBEnabled,
    masterFader: 0.85,
    auxReturnGain: 0,
    auxLoopback: false,
    phonesLevel: 0.65,
    availablePhysicalInputs: 4,
    cassetteProfile: {
      formulationId: 'tdk-sa',
      biasOffset: 0.5,
      coercivityRetention: 1,
      defects: [],
    },
    transportSnapshot: sess.transport,
    universalRouting: sess.universalRouting!,
    preserveTape,
  };
}

function makeInputs(withSineCh0: boolean): Float32Array[] {
  const ins = Array.from({ length: 4 }, () => new Float32Array(BLOCK));
  if (withSineCh0) {
    for (let i = 0; i < BLOCK; i++) {
      ins[0][i] = Math.sin(i * 0.09) * 0.25;
    }
  }
  return ins;
}

function seedRecordedTracks(core: WorkletProcessorCore, trackCount: number, seedBlocks = 250): void {
  if (trackCount <= 0) return;
  const tracks = Array.from({ length: trackCount }, (_, i) => i);
  core.handleMessage(buildTeac144Init(false, tracks));
  const ins = makeInputs(true);
  for (let ch = 1; ch < trackCount; ch++) {
    for (let i = 0; i < BLOCK; i++) {
      ins[ch][i] = Math.sin(i * (0.05 + ch * 0.03)) * 0.2;
    }
  }
  const outL = new Float32Array(BLOCK);
  const outR = new Float32Array(BLOCK);
  core.handleMessage({ type: 'record' });
  for (let b = 0; b < seedBlocks; b++) {
    core.process(ins, outL, outR, BLOCK);
  }
  core.handleMessage({ type: 'stop' });
  core.handleMessage({ type: 'zeroReturn' });
  for (let b = 0; b < 10; b++) {
    core.process(ins, outL, outR, BLOCK);
  }
  core.handleMessage({ type: 'stop' });
}

function verifyBitExactParity(label: string, dolbyB: boolean, recordMode: boolean, pitch: number): void {
  const run = (forensicOn: boolean): { l: Float32Array; r: Float32Array } => {
    const core = new WorkletProcessorCore(SR, () => {}, undefined, 'teac-144', {
      projectSampleRate: SR,
      performanceProfile: 'balanced',
    });
    core.handleMessage(buildTeac144Init(dolbyB, recordMode ? [0] : []));
    if (pitch !== 0) core.handleMessage({ type: 'pitch', value: pitch });
    core.setForensicEnabled(forensicOn);
    core.handleMessage({ type: recordMode ? 'record' : 'play' });
    const ins = makeInputs(recordMode);
    const l = new Float32Array(BLOCK);
    const r = new Float32Array(BLOCK);
    for (let b = 0; b < 64; b++) {
      core.process(ins, l, r, BLOCK);
    }
    core.setForensicEnabled(false);
    core.handleMessage({ type: 'dispose' });
    return { l, r };
  };

  const off = run(false);
  const on = run(true);
  let maxDiff = 0;
  for (let i = 0; i < BLOCK; i++) {
    const dL = Math.abs(off.l[i] - on.l[i]);
    const dR = Math.abs(off.r[i] - on.r[i]);
    if (dL > maxDiff) maxDiff = dL;
    if (dR > maxDiff) maxDiff = dR;
  }
  assert.equal(maxDiff, 0, `[PARITY FAIL] ${label}: maxDiff=${maxDiff}`);
  console.log(`  [OK] Bit-exact parity (${label}): maxDiff = 0`);
}

function measureOverhead(): void {
  const blocks = Math.max(1000, CAPTURE_BLOCKS);
  const core = new WorkletProcessorCore(SR, () => {}, undefined, 'teac-144', {
    projectSampleRate: SR,
    performanceProfile: 'balanced',
  });
  core.handleMessage(buildTeac144Init(true));
  core.handleMessage({ type: 'play' });
  const ins = makeInputs(false);
  const l = new Float32Array(BLOCK);
  const r = new Float32Array(BLOCK);
  // Warm up BOTH OFF and ON paths thoroughly before timing
  for (let b = 0; b < 1000; b++) core.process(ins, l, r, BLOCK);
  core.setForensicEnabled(true);
  for (let b = 0; b < 1000; b++) core.process(ins, l, r, BLOCK);
  core.setForensicEnabled(false);

  let offTotalUs = 0;
  let onTotalUs = 0;
  const rounds = 4;
  let timerCostNs = 0;
  let trackedPerBlockUs = 0;
  for (let rd = 0; rd < rounds; rd++) {
    core.setForensicEnabled(false);
    const t0 = performance.now();
    for (let b = 0; b < blocks; b++) core.process(ins, l, r, BLOCK);
    offTotalUs += (performance.now() - t0) * 1000;

    core.setForensicEnabled(true);
    const t1 = performance.now();
    for (let b = 0; b < blocks; b++) core.process(ins, l, r, BLOCK);
    onTotalUs += (performance.now() - t1) * 1000;
    const snap = core.getForensicSnapshot();
    timerCostNs = snap.overhead.measuredTimerCostNsPerCall;
    trackedPerBlockUs = snap.overhead.avgOverheadPerBlockUs;
  }
  core.setForensicEnabled(false);
  core.handleMessage({ type: 'dispose' });

  const offUs = offTotalUs / (rounds * blocks);
  const onUs = onTotalUs / (rounds * blocks);
  const diffUs = onUs - offUs;
  const pctBudget = (diffUs / BUDGET_US) * 100;
  console.log(
    `  [OVERHEAD] performance.now() cost ≈ ${timerCostNs.toFixed(1)} ns/call | tracked ≈ ${trackedPerBlockUs.toFixed(2)} µs/bloque`
  );
  console.log(
    `  [OVERHEAD] (${rounds} rondas alternadas) OFF = ${offUs.toFixed(2)} µs/bloque | ON = ${onUs.toFixed(2)} µs/bloque | delta = ${diffUs >= 0 ? '+' : ''}${diffUs.toFixed(2)} µs/bloque (${pctBudget.toFixed(2)}% del presupuesto de 2666.7 µs)`
  );
}

interface ScenarioConfig {
  id: string;
  label: string;
  mode: 'PLAY' | 'RECORD' | 'OVERDUB';
  recordedTracks: number;
  dolbyB: boolean;
  pitch: number;
}

function runScenario(sc: ScenarioConfig): ForensicReport {
  const core = new WorkletProcessorCore(SR, () => {}, undefined, 'teac-144', {
    projectSampleRate: SR,
    performanceProfile: 'balanced',
  });
  core.handleMessage(buildTeac144Init(sc.dolbyB));
  if (sc.recordedTracks > 0 && sc.mode === 'PLAY') {
    seedRecordedTracks(core, sc.recordedTracks, Math.min(2600, CAPTURE_BLOCKS + WARMUP_BLOCKS + 100));
    core.handleMessage(buildTeac144Init(sc.dolbyB, [], true));
    core.handleMessage({ type: 'restoreTransport', snapshot: { ...createInitialSessionForMachine({ id: 's', cassetteId: 'c', machineId: 'teac-144', sampleRate: SR }).transport, state: 'STOP', positionMeters: 0.05 } });
  } else if (sc.mode === 'OVERDUB') {
    seedRecordedTracks(core, 1, Math.min(2600, CAPTURE_BLOCKS + WARMUP_BLOCKS + 100));
    core.handleMessage(buildTeac144Init(sc.dolbyB, [1], true));
    core.handleMessage({ type: 'restoreTransport', snapshot: { ...createInitialSessionForMachine({ id: 's', cassetteId: 'c', machineId: 'teac-144', sampleRate: SR }).transport, state: 'STOP', positionMeters: 0.05 } });
  } else if (sc.mode === 'RECORD') {
    core.handleMessage(buildTeac144Init(sc.dolbyB, [0], false));
  }
  if (sc.pitch !== 0) {
    core.handleMessage({ type: 'pitchEnabled', value: true });
    core.handleMessage({ type: 'pitch', value: sc.pitch });
  }

  const ins = makeInputs(sc.mode !== 'PLAY');
  const outL = new Float32Array(BLOCK);
  const outR = new Float32Array(BLOCK);

  core.handleMessage({ type: sc.mode === 'PLAY' ? 'play' : 'record' });
  for (let b = 0; b < WARMUP_BLOCKS; b++) {
    core.process(ins, outL, outR, BLOCK);
  }

  core.setForensicEnabled(true);
  core.resetForensicStats();
  const syncEveryBlocks = Math.round((0.45 * SR) / BLOCK); // 450 ms periodic tapeSync simulation
  for (let b = 0; b < CAPTURE_BLOCKS; b++) {
    if (sc.mode !== 'PLAY') {
      for (let i = 0; i < BLOCK; i++) {
        ins[sc.mode === 'OVERDUB' ? 1 : 0][i] = Math.sin((b * BLOCK + i) * 0.07) * 0.25;
      }
    }
    core.process(ins, outL, outR, BLOCK);
    if (sc.mode !== 'PLAY' && b > 0 && b % syncEveryBlocks === 0) {
      core.handleMessage({ type: 'requestTapeSync', full: false });
    }
  }
  const workletSnap = core.getForensicSnapshot();
  core.setForensicEnabled(false);
  core.handleMessage({ type: 'dispose' });

  const comm = createEmptyCommCounters();
  comm.tapeSyncCount = workletSnap.tapeSyncCount;
  comm.tapeSyncChunks = workletSnap.tapeSyncChunks;
  comm.tapeSyncBytes = workletSnap.tapeSyncBytes;

  const timelineEvents = workletSnap.timelineEvents ?? [];
  const correlation = computeForensicCorrelation(
    timelineEvents,
    workletSnap.droppedTimelineEvents ?? 0,
    'worklet-monotonic'
  );

  return {
    generatedAtIso: new Date().toISOString(),
    scenarioId: sc.id,
    scenarioLabel: sc.label,
    phase: 'complete',
    backend: 'web-audioworklet',
    ecoUiEnabled: true,
    windowMinimized: false,
    budgetUs: BUDGET_US,
    sampleRateHz: SR,
    blockFrames: BLOCK,
    captureDurationMs: workletSnap.elapsedMs,
    metadata: {
      appCommit: 'cli-local',
      electronVersion: null,
      nodeVersion: process.versions.node ?? null,
      osPlatform: process.platform,
      osRelease: '',
      arch: process.arch,
      userAgent: null,
    },
    correlation,
    timelineEvents,
    worker: null,
    workletOnly: workletSnap,
    asioNative: {
      available: false,
      deviceState: 'unavailable-in-cli',
      deviceName: null,
      driverName: null,
      sampleRateHz: SR,
      bufferFrames: BLOCK,
      callbackAvgUs: 0,
      callbackP50Us: null,
      callbackP95Us: 0,
      callbackP99Us: 0,
      callbackMaxUs: 0,
      callbackJitterUs: 0,
      underruns: 0,
      overruns: 0,
      duplexBlocksProcessed: null,
      limitations: ['Ejecutado en harness Node/tsx sin hardware ASIO conectado.'],
    },
    processCpu: {
      mainPercent: null,
      rendererPercent: null,
      gpuPercent: null,
      workerPercent: null,
      totalPercent: null,
      sampleCount: 0,
      limitations: ['CPU por proceso requiere ejecución dentro de Electron (app.getAppMetrics).'],
    },
    commSummary: comm,
    limitations: [
      'Harness DSP headless: mide tiempos reales de WorkletProcessorCore, TapeCoreKernel, DolbyB y flushDirtyChunks sin driver ASIO ni Electron renderer.',
    ],
    findings: [],
  };
}

function main(): void {
  console.log(`\n=== TEAC 144 — FASE 1 INSTRUMENTACIÓN FORENSE (${SR} Hz / ${BLOCK} muestras, presupuesto ${BUDGET_US.toFixed(1)} µs) ===`);
  console.log(`Warmup: ${WARMUP_BLOCKS} bloques | Captura: ${CAPTURE_BLOCKS} bloques\n`);

  console.log('1) Verificación de paridad bit-exacta (ON vs OFF):');
  verifyBitExactParity('PLAY 0 pistas + Dolby B ON', true, false, 0);
  verifyBitExactParity('PLAY 0 pistas + Dolby B OFF', false, false, 0);
  verifyBitExactParity('PLAY 0 pistas + pitch -15', true, false, -15);
  verifyBitExactParity('RECORD pista 1 + Dolby B ON', true, true, 0);

  console.log('\n2) Medición del coste de la instrumentación:');
  measureOverhead();

  const scenarios: ScenarioConfig[] = [
    { id: 's01-play-0-dolby-on', label: 'PLAY 0 pistas, Dolby B ON', mode: 'PLAY', recordedTracks: 0, dolbyB: true, pitch: 0 },
    { id: 's02-play-0-dolby-off', label: 'PLAY 0 pistas, Dolby B OFF', mode: 'PLAY', recordedTracks: 0, dolbyB: false, pitch: 0 },
    { id: 's03-play-1-track', label: 'PLAY 1 pista, Dolby B ON', mode: 'PLAY', recordedTracks: 1, dolbyB: true, pitch: 0 },
    { id: 's04-play-2-tracks', label: 'PLAY 2 pistas, Dolby B ON', mode: 'PLAY', recordedTracks: 2, dolbyB: true, pitch: 0 },
    { id: 's05-play-4-tracks', label: 'PLAY 4 pistas, Dolby B OFF', mode: 'PLAY', recordedTracks: 4, dolbyB: false, pitch: 0 },
    { id: 's06-record-1-track', label: 'RECORD 1 pista + tapeSync 450ms', mode: 'RECORD', recordedTracks: 0, dolbyB: true, pitch: 0 },
    { id: 's07-overdub-pitch-0', label: 'Overdub pista 2, pitch 0 + tapeSync 450ms', mode: 'OVERDUB', recordedTracks: 1, dolbyB: true, pitch: 0 },
    { id: 's08-overdub-pitch-neg15', label: 'Overdub pista 2, pitch -15 + tapeSync 450ms', mode: 'OVERDUB', recordedTracks: 1, dolbyB: true, pitch: -15 },
    { id: 's09-play-4-tape-dolby', label: 'PLAY 4 pistas, cinta + Dolby B ON', mode: 'PLAY', recordedTracks: 4, dolbyB: true, pitch: 0 },
  ];

  console.log('\n3) Resultados por escenario (en vivo en Node/V8):');
  console.log('Escenario | avg µs | p50 µs | p95 µs | p99 µs | max µs | >2667µs | fastPath | fallback | tapeStg(vac) | dolbyB(vac) | dBZero | dBQuiet | dBEnv | dBTan | flushMax µs');
  let lastReport: ForensicReport | null = null;
  let maxEvents = -1;
  for (const sc of scenarios) {
    const rep = runScenario(sc);
    const evCount = rep.correlation?.totalEvents ?? 0;
    if (evCount >= maxEvents) {
      maxEvents = evCount;
      lastReport = rep;
    }
    const w = rep.workletOnly!;
    const p = w.workletProcess;
    const c = w.dspCounters;
    console.log(
      [
        sc.id,
        p.avgUs.toFixed(1),
        p.p50Us.toFixed(1),
        p.p95Us.toFixed(1),
        p.p99Us.toFixed(1),
        p.maxUs.toFixed(1),
        p.overBudgetCount,
        c.blockPlayFastPathEntries,
        c.sampleBySampleFallbacks,
        `${c.tapeStageBlockCalls}(${c.tapeStageZeroTrackBlockCalls})`,
        `${c.dolbyBBlockCalls}(${c.dolbyBZeroTrackBlockCalls})`,
        c.dolbyBSilenceFastPathZeroHits,
        c.dolbyBSilenceFastPathQuietHits,
        c.dolbyBEnvelopeCalcs,
        c.dolbyBCoeffUpdates,
        w.flushDirtyChunks.maxUs.toFixed(1),
        `ev=${evCount}(ov=${rep.correlation?.overlappingFlushDuringSlowBlock ?? 0},f10=${rep.correlation?.precededByFlushWithin10ms ?? 0})`,
      ].join(' | ')
    );
  }

  if (lastReport) {
    const csv = formatForensicCsv(lastReport);
    const md = formatForensicSummaryMarkdown(lastReport);
    assert.ok(csv.includes('category,metric,value,unit,tRelMs,durationUs,valA,valB'), 'CSV header missing');
    assert.ok(md.includes('DSP p50'), 'Markdown summary missing DSP p50');
    assert.ok(md.includes('Correlación temporal monotónica'), 'Markdown missing correlation section');
    if (shouldExport) {
      fs.mkdirSync(EXPORT_DIR, { recursive: true });
      const base = path.join(EXPORT_DIR, `teac144-bench-${Date.now()}`);
      fs.writeFileSync(`${base}.json`, JSON.stringify(lastReport, null, 2), 'utf8');
      fs.writeFileSync(`${base}.csv`, csv, 'utf8');
      fs.writeFileSync(`${base}.md`, md, 'utf8');
      console.log(`\n[OK] Exportado en ${EXPORT_DIR} (.json, .csv, .md).`);
    } else {
      console.log(`\n[OK] Exportadores CSV/Markdown validados (${csv.split('\n').length} filas CSV).`);
    }
  }
}

main();
